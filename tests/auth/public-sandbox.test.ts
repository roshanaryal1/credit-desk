import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vitest";
import { eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { readFile } from "node:fs/promises";

import { decideAction, incidentAction, rerunAgentAction } from "@/app/actions";
import { loginAction, quickDemoAction } from "@/app/login/actions";
import { AUTH_COOKIE, signSession, verifySession } from "@/lib/auth";
import { CONFIG_VERSION } from "@/lib/checks/config";
import { createMemoryDb, type Db } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { DEMO_TODAY } from "@/lib/demo";
import { addDays } from "@/lib/dates";
import { listAuditEvents } from "@/lib/queries/audit";
import { getBatch } from "@/lib/queries/book";
import { getClientActivity } from "@/lib/queries/client-activity";
import { getInvoiceReview } from "@/lib/queries/invoice";
import {
  decisionRecords,
  loadReplay,
  replayRecords,
} from "@/lib/queries/trust";
import { incidentDetail, incidentsAsOf } from "@/lib/queries/watch";
import { currentAnalyst } from "@/lib/session";
import { HIGH_RISK_REASON_MESSAGE } from "@/lib/trust/reason";

const invoiceId = "inv_sandbox";
const batchId = "batch_sandbox";
const incidentId = "incident_sandbox";
const approvalReason = "Visitor decision reason";
const incidentNote = "Visitor investigation note";
const agentSummary = "Review this fictional invoice.";
const browser = vi.hoisted(() => ({
  cookies: new Map<string, string>(),
  expiredAuthCookie: undefined as string | undefined,
}));
const llm = vi.hoisted(() => ({ complete: vi.fn() }));
let db: Db;

vi.mock("@/lib/db/client", async (original) => ({
  ...(await original<typeof import("@/lib/db/client")>()),
  getDb: () => Promise.resolve(db),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = browser.cookies.get(name);
      if (name === "cd_auth" && browser.expiredAuthCookie) {
        browser.cookies.set(name, browser.expiredAuthCookie);
        browser.expiredAuthCookie = undefined;
      }
      return value ? { value } : undefined;
    },
    set: (name: string, value: string) => browser.cookies.set(name, value),
    delete: (name: string) => browser.cookies.delete(name),
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect to ${path}`);
  },
}));
vi.mock("@/lib/agent/llm", async (original) => ({
  ...(await original<typeof import("@/lib/agent/llm")>()),
  OpenAiCompatibleClient: class {
    provider = "test";
    model = "scripted";
    complete = llm.complete;
  },
}));

function form(values: Record<string, string>) {
  const fields = new FormData();
  for (const [key, value] of Object.entries(values)) fields.set(key, value);
  return fields;
}

async function newVisitor() {
  browser.cookies = new Map();
  await expect(
    quickDemoAction({}, form({ persona: "ANALYST" })),
  ).rejects.toThrow("redirect to /queue");
  return browser.cookies;
}

async function invoiceReview(readOnly = false) {
  const analyst = await currentAnalyst();
  if (!analyst) throw new Error("missing fixture analyst");
  const review = await getInvoiceReview(invoiceId, analyst, batchId, readOnly);
  if (!review) throw new Error("missing fixture invoice");
  return review;
}

beforeAll(async () => {
  db = await createMemoryDb();
  await db.insert(t.clients).values({
    id: "client_sandbox",
    name: "Fictional client",
    industry: "services",
    facilityLimitCents: 1_000_000,
    paymentTermsDays: 30,
  });
  await db.insert(t.debtors).values({
    id: "debtor_sandbox",
    clientId: "client_sandbox",
    name: "Fictional debtor",
    nzbn: "9429000000001",
    firstSeenDate: "2026-01-01",
    creditBand: "A",
  });
  await db.insert(t.batches).values({
    id: batchId,
    clientId: "client_sandbox",
    submittedDate: DEMO_TODAY,
    status: "PENDING",
  });
  await db.insert(t.invoices).values({
    id: invoiceId,
    batchId,
    clientId: "client_sandbox",
    debtorId: "debtor_sandbox",
    invoiceNumber: "SANDBOX-1",
    issueDate: "2026-10-01",
    dueDate: "2026-10-31",
    amountCents: 100_000,
    description: "Fictional invoice for review",
  });
  await db.insert(t.findings).values({
    id: "finding_sandbox",
    invoiceId,
    checkId: "sandbox_check",
    configVersion: CONFIG_VERSION,
    severity: "HIGH",
    details: {},
  });
  await db.insert(t.incidents).values({
    id: incidentId,
    incidentKey: incidentId,
    ruleId: "sandbox_rule",
    clientId: "client_sandbox",
    severity: "HIGH",
    firstDetectedDate: DEMO_TODAY,
    lastDetectedDate: DEMO_TODAY,
  });
  await db.execute(sql`CREATE ROLE credit_desk_app LOGIN`);
  await db.$client.exec(
    await readFile("scripts/db/runtime-grants.sql", "utf8"),
  );
  await db.execute(sql`SET ROLE credit_desk_app`);
});

beforeEach(() => {
  vi.stubEnv("AUTH_MODE", "demo");
  vi.stubEnv("DEMO_PASSWORD", "synthetic-test");
  vi.stubEnv("SESSION_SECRET", "s".repeat(48));
  vi.stubEnv("PUBLIC_DEMO_ENABLED", "1");
  vi.stubEnv("CREDIT_DESK_DATA_CLASSIFICATION", "SYNTHETIC");
  browser.cookies = new Map();
  browser.expiredAuthCookie = undefined;
});

afterEach(() => vi.unstubAllEnvs());
afterAll(async () => db.$client.close());

it("rejects one-click sessions and cleanup in OIDC mode even with demo settings present", async () => {
  vi.stubEnv("AUTH_MODE", "oidc");
  const prior = await db.select().from(t.rateLimitEvents);
  await expect(
    quickDemoAction({}, form({ persona: "ANALYST" })),
  ).resolves.toEqual({ message: "One-click demo access is not enabled here." });
  expect(browser.cookies.has(AUTH_COOKIE)).toBe(false);
  expect(await db.select().from(t.rateLimitEvents)).toEqual(prior);
});

it("does not fall back to shared writes when a public session expires during authorization", async () => {
  const cookies = await newVisitor();
  const original = await invoiceReview();
  const secret = "s".repeat(48);
  const session = await verifySession(cookies.get(AUTH_COOKIE), secret);
  if (!session) throw new Error("missing fixture session");
  browser.expiredAuthCookie = await signSession({ ...session, exp: 0 }, secret);
  const result = await decideAction(
    { status: "idle" },
    form({
      invoiceId,
      decision: "HOLD",
      reason: approvalReason,
      reviewVersion: original.reviewVersion,
      idempotencyKey: crypto.randomUUID(),
    }),
  );
  expect(await db.select().from(t.decisions)).toEqual([]);
  expect(await db.select().from(t.auditEvents)).toEqual([]);
  expect(result.status).toBe("saved");
  expect(await currentAnalyst()).toBeNull();
});

it("keeps each visitor's decisions, audit reasons and replay out of shared history and metrics", async () => {
  const first = await newVisitor();
  const second = await newVisitor();
  const original = await invoiceReview();
  const baseline = await decisionRecords();
  const decision = form({
    invoiceId,
    decision: "APPROVE",
    reason: approvalReason,
    reviewVersion: original.reviewVersion,
    idempotencyKey: crypto.randomUUID(),
  });

  browser.cookies = first;
  decision.set("reason", "\u2800".repeat(5));
  expect(await decideAction({ status: "idle" }, decision)).toMatchObject({
    status: "error",
    fieldErrors: { reason: HIGH_RISK_REASON_MESSAGE },
  });
  const actor = await currentAnalyst();
  expect(
    await db
      .select()
      .from(t.publicDemoEvents)
      .where(eq(t.publicDemoEvents.sessionId, actor!.sessionId)),
  ).toEqual([]);
  decision.set("reason", approvalReason);
  expect(await decideAction({ status: "idle" }, decision)).toMatchObject({
    status: "saved",
  });
  expect(await decideAction({ status: "idle" }, decision)).toMatchObject({
    message: "Already saved.",
  });
  const saved = (await invoiceReview()).decisions[0]!;
  expect(saved.reason).toBe(approvalReason);
  expect((await getBatch(batchId))?.summary.decidedCount).toBe(1);
  expect((await listAuditEvents(null)).events).toContainEqual(
    expect.objectContaining({
      payload: expect.objectContaining({ reason: approvalReason }),
    }),
  );
  expect(await loadReplay(saved.id)).toMatchObject({
    frozen: { decision: { reason: approvalReason }, highRiskOverride: true },
    verification: { checksumMatches: true, chainMatches: true },
  });
  expect((await replayRecords())[0]).toMatchObject({
    decisionId: saved.id,
    practice: true,
  });
  expect(
    (await getClientActivity(db, "client_sandbox", DEMO_TODAY))?.items,
  ).toContainEqual(expect.objectContaining({ sourceId: saved.id }));
  expect(await decisionRecords()).toEqual(baseline);
  const stale = new FormData();
  for (const [key, value] of decision.entries()) stale.set(key, value);
  stale.set("idempotencyKey", crypto.randomUUID());
  expect(await decideAction({ status: "idle" }, stale)).toMatchObject({
    status: "error",
    message: expect.stringContaining("invoice changed"),
  });

  browser.cookies = second;
  expect((await invoiceReview()).reviewVersion).toBe(original.reviewVersion);
  expect((await getBatch(batchId))?.summary.decidedCount).toBe(0);
  expect(await loadReplay(saved.id)).toBeNull();
  expect(await replayRecords()).toEqual([]);
  expect((await listAuditEvents(null)).events).toEqual([]);
  expect(await decideAction({ status: "idle" }, decision)).toMatchObject({
    status: "saved",
  });
  expect((await invoiceReview()).decisions[0]?.id).not.toBe(saved.id);

  expect(await db.select().from(t.decisions)).toEqual([]);
  expect(await db.select().from(t.decisionSnapshots)).toEqual([]);
  expect(await db.select().from(t.auditEvents)).toEqual([]);
});

it("shows a visitor's incident transition on the current demo date without altering another session", async () => {
  const first = await newVisitor();
  const second = await newVisitor();
  const resolution = form({
    incidentId,
    action: "RESOLVED",
    note: incidentNote,
  });
  browser.cookies = first;
  expect(await incidentAction({ status: "idle" }, resolution)).toMatchObject({
    status: "saved",
  });
  expect((await incidentsAsOf(DEMO_TODAY))[0]?.status).toBe("RESOLVED");
  expect((await incidentDetail(incidentId, DEMO_TODAY))?.events[0]?.note).toBe(
    incidentNote,
  );
  expect(
    (await incidentDetail(incidentId, addDays(DEMO_TODAY, -1)))?.events,
  ).toEqual([]);
  expect((await listAuditEvents(null)).events).toContainEqual(
    expect.objectContaining({
      payload: expect.objectContaining({ reason: incidentNote }),
    }),
  );

  browser.cookies = second;
  expect((await incidentsAsOf(DEMO_TODAY))[0]?.status).toBe("OPEN");
  expect((await incidentDetail(incidentId, DEMO_TODAY))?.events).toEqual([]);
  expect(await incidentAction({ status: "idle" }, resolution)).toMatchObject({
    status: "saved",
  });
  expect(await db.select().from(t.incidentEvents)).toEqual([]);
  expect(await db.select().from(t.auditEvents)).toEqual([]);
});

it("keeps refreshed explanations, original evidence and exposure in the requesting session", async () => {
  vi.stubEnv("LLM_BASE_URL", "https://example.invalid");
  vi.stubEnv("LLM_API_KEY", "test");
  vi.stubEnv("LLM_MODEL", "scripted");
  llm.complete
    .mockReset()
    .mockResolvedValueOnce({
      message: {
        tool_calls: [
          {
            id: "get",
            type: "function",
            function: {
              name: "get_invoice",
              arguments: JSON.stringify({ invoice_id: invoiceId }),
            },
          },
        ],
      },
      tokensIn: 10,
      tokensOut: 10,
    })
    .mockResolvedValueOnce({
      message: {
        content: JSON.stringify({
          summary: agentSummary,
          risk_level: "medium",
          recommendation: "HOLD",
          questions_for_client: [],
          claims: [{ text: "Face value {face}.", evidence_ids: [invoiceId] }],
          cited_evidence_ids: [invoiceId],
          facts: [{ ref: "face", evidence_id: invoiceId, field: "amount" }],
        }),
      },
      tokensIn: 10,
      tokensOut: 10,
    });
  const first = await newVisitor();
  const second = await newVisitor();
  browser.cookies = first;
  expect(await rerunAgentAction(invoiceId)).toMatchObject({ ok: true });
  expect((await invoiceReview(true)).explanation?.explanation.summary).toBe(
    agentSummary,
  );

  browser.cookies = second;
  expect((await invoiceReview()).hasExplanation).toBe(false);
  expect(await db.select().from(t.agentRuns)).toEqual([]);
  expect(await db.select().from(t.agentEvidenceManifests)).toEqual([]);
  expect(await db.select().from(t.explanations)).toEqual([]);
  expect(await db.select().from(t.exposures)).toEqual([]);
});

it("scopes audit cursors, expires practice rows and keeps reviewer history available", async () => {
  const visitor = await newVisitor();
  const original = await invoiceReview();
  const decision = form({
    invoiceId,
    decision: "HOLD",
    reason: approvalReason,
    reviewVersion: original.reviewVersion,
    idempotencyKey: crypto.randomUUID(),
  });
  expect(await decideAction({ status: "idle" }, decision)).toMatchObject({
    status: "saved",
  });
  const privateDecision = (await invoiceReview()).decisions[0]!;
  const privateAuditId = "aud_" + privateDecision.id;

  browser.cookies = new Map();
  await expect(
    loginAction(
      {},
      form({
        password: "synthetic-test",
        name: "Test reviewer",
        persona: "ANALYST",
      }),
    ),
  ).rejects.toThrow("redirect to /");
  expect((await invoiceReview()).decisions).toEqual([]);
  expect((await listAuditEvents(null)).events).toEqual([]);
  expect(await loadReplay(privateDecision.id)).toBeNull();

  await db.insert(t.auditEvents).values({
    id: "aud_seed",
    actor: "fixture",
    action: "SEED",
    entityType: "invoice",
    entityId: invoiceId,
    payload: {},
    createdAt: new Date("2026-10-20T00:00:00Z"),
  });
  expect((await listAuditEvents(privateAuditId)).events).toEqual([]);

  browser.cookies = visitor;
  expect(
    (await listAuditEvents(null)).events.map((e) => [e.id, e.entityId]),
  ).toEqual([
    [privateAuditId, invoiceId],
    ["aud_seed", invoiceId],
  ]);
  expect(
    (await listAuditEvents(privateAuditId)).events.map((e) => e.id),
  ).toEqual(["aud_seed"]);

  await db.execute(sql`RESET ROLE`);
  try {
    await db
      .update(t.publicDemoEvents)
      .set({ expiresAt: new Date(0) })
      .where(
        eq(t.publicDemoEvents.sessionId, privateDecision.analystSessionId),
      );
  } finally {
    await db.execute(sql`SET ROLE credit_desk_app`);
  }
  expect(await loadReplay(privateDecision.id)).toBeNull();
  expect((await invoiceReview()).decisions).toEqual([]);
  await newVisitor();
  expect(
    await db
      .select()
      .from(t.publicDemoEvents)
      .where(
        eq(t.publicDemoEvents.sessionId, privateDecision.analystSessionId),
      ),
  ).toEqual([]);
});
