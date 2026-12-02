"use server";

import { refresh, revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { cookies } from "next/headers";

import { and, desc, eq, lt, sql } from "drizzle-orm";
import { z } from "zod";

import { providerFromEnv } from "@/lib/agent/config";
import { OpenAiCompatibleClient } from "@/lib/agent/llm";
import { runAgentForInvoice } from "@/lib/agent/runner";
import { getDb } from "@/lib/db/client";
import {
  insertSandboxAudit,
  insertSandboxEvent,
  isSandboxExpired,
  lockSandbox,
  SANDBOX_EXPIRED_MESSAGE,
  sandboxIncidentHistory,
} from "@/lib/db/public-sandbox";
import { DEMO_TODAY } from "@/lib/demo";
import { takeAll } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import * as t from "@/lib/db/schema";
import { MODE_COOKIE, writingAnalyst } from "@/lib/session";
import { canPerformDemoWrite } from "@/lib/demo-session";
import { analystMayWriteForClient } from "@/lib/identity/current";
import {
  decisionForKey,
  DecisionInputSchema,
  saveDecision,
  type Analyst,
} from "@/lib/trust/decide";
import { nzBusinessDayEndUtc } from "@/lib/queries/client-source-reconciliation";

export interface DecideState {
  status: "idle" | "saved" | "error";
  message?: string;
  fieldErrors?: Record<string, string>;
}

const CODE_SHA = process.env.VERCEL_GIT_COMMIT_SHA ?? "local";

/** Client grants scope every write in OIDC mode (#109). */
async function invoiceWritable(invoiceId: string): Promise<boolean> {
  const [invoice] = await (
    await getDb()
  )
    .select({ clientId: t.invoices.clientId })
    .from(t.invoices)
    .where(eq(t.invoices.id, invoiceId));
  return !!invoice && (await analystMayWriteForClient(invoice.clientId));
}

const HOUR = 60 * 60 * 1000;

/**
 * Persistent write budget for synthetic decisions and incident notes (#217):
 * public analyst sessions can write, so each write is counted per session,
 * per address and across the app before anything is saved.
 */
async function takeWriteBudget(sessionId: string): Promise<boolean> {
  const ip = clientIp(await headers());
  return takeAll(await getDb(), [
    { key: `write:session:${sessionId}`, max: 60, windowMs: HOUR },
    { key: `write:ip:${ip}`, max: 120, windowMs: HOUR },
    { key: "write:global", max: 2000, windowMs: 24 * HOUR },
  ]);
}
const WRITE_LIMITED =
  "Write limit reached for this demo session. Try again later.";

function refreshAfterWrite(analyst: Analyst) {
  if (analyst.sandbox) refresh();
  else revalidatePath("/", "layout");
}

export async function decideAction(
  _prev: DecideState,
  form: FormData,
): Promise<DecideState> {
  const analyst = await writingAnalyst();
  if (!analyst) {
    return {
      status: "error",
      message: "Only the credit analyst demo can record synthetic decisions.",
    };
  }
  const parsed = DecisionInputSchema.safeParse({
    invoiceId: form.get("invoiceId"),
    decision: form.get("decision"),
    reason: form.get("reason") ?? "",
    reviewVersion: form.get("reviewVersion"),
    idempotencyKey: form.get("idempotencyKey"),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues)
      fieldErrors[String(issue.path[0] ?? "form")] = issue.message;
    return {
      status: "error",
      message: "Check the highlighted fields.",
      fieldErrors,
    };
  }
  if (!(await invoiceWritable(parsed.data.invoiceId)))
    return { status: "error", message: "Invoice not found." };
  // An exact retry of this session's earlier submission writes nothing new,
  // so it must still reach saveDecision to report the original success.
  const db = await getDb();
  const retry = await decisionForKey(
    db,
    parsed.data.idempotencyKey,
    analyst.sandbox,
  );
  if (
    retry?.analystSessionId !== analyst.sessionId &&
    !(await takeWriteBudget(analyst.sessionId))
  )
    return { status: "error", message: WRITE_LIMITED };
  const result = await saveDecision(db, parsed.data, analyst, {
    codeSha: CODE_SHA,
  });
  if (!result.ok)
    return {
      status: "error",
      message: result.message,
      ...(result.reason === "REASON_REQUIRED"
        ? { fieldErrors: { reason: result.message } }
        : {}),
    };
  refreshAfterWrite(analyst);
  return {
    status: "saved",
    message: result.duplicate ? "Already saved." : "Decision saved.",
  };
}

export async function setModeAction(mode: "SHADOW" | "ASSIST") {
  if (!(await canPerformDemoWrite())) return;
  const jar = await cookies();
  jar.set(MODE_COOKIE, mode === "ASSIST" ? "ASSIST" : "SHADOW", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
}

const IncidentActionSchema = z.object({
  incidentId: z.string().min(1).max(200),
  action: z.enum(["ACKNOWLEDGED", "RESOLVED"]),
  note: z.string().trim().max(1000),
});

export interface IncidentState {
  status: "idle" | "saved" | "error";
  message?: string;
}

/** Acknowledge or resolve an incident with a note; audited in one transaction. */
export async function incidentAction(
  _prev: IncidentState,
  form: FormData,
): Promise<IncidentState> {
  const analyst = await writingAnalyst();
  if (!analyst) {
    return { status: "error", message: "This demo perspective is read-only." };
  }
  const parsed = IncidentActionSchema.safeParse({
    incidentId: form.get("incidentId"),
    action: form.get("action"),
    note: form.get("note") ?? "",
  });
  if (!parsed.success)
    return { status: "error", message: "That action is not valid." };
  if (parsed.data.action === "RESOLVED" && parsed.data.note.length < 5) {
    return {
      status: "error",
      message: "Add a note of at least 5 characters to resolve.",
    };
  }
  if (!(await takeWriteBudget(analyst.sessionId)))
    return { status: "error", message: WRITE_LIMITED };
  const db = await getDb();
  // Authorise before the transaction: the session lookup uses the shared
  // connection, which a single-connection database cannot serve mid-transaction.
  const [scope] = await db
    .select({ clientId: t.incidents.clientId })
    .from(t.incidents)
    .where(eq(t.incidents.id, parsed.data.incidentId));
  if (!scope || !(await analystMayWriteForClient(scope.clientId)))
    return { status: "error", message: "Incident not found." };
  const sandbox = analyst.sandbox;
  const ok = await db
    .transaction(async (tx) => {
      if (sandbox) await lockSandbox(tx, sandbox);
      else {
        // Serialise competing reviewer transitions on the same incident.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${parsed.data.incidentId}))`,
        );
      }
      const [incident] = await tx
        .select()
        .from(t.incidents)
        .where(eq(t.incidents.id, parsed.data.incidentId));
      if (!incident || incident.clientId !== scope.clientId) return false;
      const [shared] = await tx
        .select({ status: t.incidentEvents.status })
        .from(t.incidentEvents)
        .where(
          and(
            eq(t.incidentEvents.incidentId, incident.id),
            sandbox
              ? lt(
                  t.incidentEvents.occurredAt,
                  new Date(nzBusinessDayEndUtc(DEMO_TODAY).getTime() + 1),
                )
              : undefined,
          ),
        )
        .orderBy(desc(t.incidentEvents.occurredAt), desc(t.incidentEvents.id))
        .limit(1);
      const ownHistory = await sandboxIncidentHistory(tx, sandbox, incident.id);
      const latest = ownHistory.at(-1) ?? shared;
      // Resolved incidents only reopen through a new detection; an analyst
      // action on a stale screen must not undo a resolution.
      if (latest?.status === "RESOLVED") return "resolved" as const;
      if (latest?.status === parsed.data.action) return true;
      const actor = `${analyst.displayName} (${analyst.sessionId.slice(0, 8)})`;
      const id = sandbox
        ? `iev_sandbox_${crypto.randomUUID()}`
        : `iev_${incident.id}_${crypto.randomUUID().slice(0, 8)}`;
      const occurredAt = new Date(
        Math.max(
          Date.now(),
          (ownHistory.at(-1)?.occurredAt.getTime() ?? 0) + 1,
        ),
      );
      const event = {
        id,
        incidentId: incident.id,
        status: parsed.data.action,
        note: parsed.data.note || null,
        actor,
        occurredAt,
      };
      const audit = {
        id: `aud_${id}`,
        actor,
        action: `INCIDENT_${parsed.data.action}`,
        entityType: "incident",
        entityId: incident.id,
        payload: {
          ruleId: incident.ruleId,
          note: parsed.data.note,
          reason: parsed.data.note || undefined,
        },
      };
      if (sandbox) {
        await insertSandboxEvent(tx, sandbox, "incident", {
          id,
          subjectId: incident.id,
          createdAt: occurredAt,
          data: { ...event, occurredAt: occurredAt.toISOString() },
        });
        await insertSandboxAudit(tx, sandbox, {
          ...audit,
          createdAt: occurredAt,
        });
      } else {
        await tx.insert(t.incidentEvents).values(event);
        await tx.insert(t.auditEvents).values(audit);
      }
      return true;
    })
    .catch((error: unknown) => {
      if (isSandboxExpired(error)) return "expired" as const;
      throw error;
    });
  if (ok === "expired")
    return { status: "error", message: SANDBOX_EXPIRED_MESSAGE };
  if (ok === "resolved")
    return {
      status: "error",
      message:
        "Someone already resolved this incident. Reload to see the latest history.",
    };
  if (!ok) return { status: "error", message: "Incident not found." };
  refreshAfterWrite(analyst);
  return {
    status: "saved",
    message: parsed.data.action === "RESOLVED" ? "Resolved." : "Acknowledged.",
  };
}

/**
 * Re-runs the agent for one invoice (SPEC 11): 10 per hour per session, 10
 * per hour per IP, and 200 per day across the app, counted in Postgres.
 */
export async function rerunAgentAction(
  invoiceId: string,
): Promise<{ ok: boolean; message: string }> {
  const analyst = await writingAnalyst();
  if (!analyst) {
    return { ok: false, message: "This demo perspective cannot run agents." };
  }
  if (
    typeof invoiceId !== "string" ||
    !/^inv_[a-z0-9_]{1,40}$/i.test(invoiceId)
  ) {
    return { ok: false, message: "That invoice id is not valid." };
  }
  if (!(await invoiceWritable(invoiceId)))
    return { ok: false, message: "That invoice id is not valid." };
  const ip = clientIp(await headers());
  const db = await getDb();
  const allowed = await takeAll(db, [
    { key: `rerun:session:${analyst.sessionId}`, max: 10, windowMs: HOUR },
    { key: `rerun:ip:${ip}`, max: 10, windowMs: HOUR },
    { key: "rerun:global", max: 200, windowMs: 24 * HOUR },
  ]);
  if (!allowed)
    return {
      ok: false,
      message:
        "Re-run limit reached. The stored explanation is still shown; try again later.",
    };
  let llm: OpenAiCompatibleClient;
  try {
    llm = new OpenAiCompatibleClient(providerFromEnv());
  } catch {
    return {
      ok: false,
      message: "The agent is not configured on this deployment.",
    };
  }
  const out = await runAgentForInvoice(db, llm, invoiceId, {
    codeSha: CODE_SHA,
    sandbox: analyst.sandbox,
  }).catch((error: unknown) => {
    if (isSandboxExpired(error)) return null;
    throw error;
  });
  if (!out) return { ok: false, message: SANDBOX_EXPIRED_MESSAGE };
  refreshAfterWrite(analyst);
  const messages: Record<string, string> = {
    PASSED: "New explanation passed validation.",
    FAILED:
      "The new explanation failed validation twice and is not shown. The raw findings are unchanged.",
    ERROR:
      "The agent could not finish within its time budget. Try again shortly.",
    SKIPPED: "This invoice has no findings, so the agent does not run on it.",
  };
  return {
    ok: out.status === "PASSED",
    message: messages[out.status] ?? out.status,
  };
}
