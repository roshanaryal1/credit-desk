import { and, asc, eq, gt, lte, sql } from "drizzle-orm";

import type { PublicDemoScope } from "@/lib/public-demo";
import type { Db } from "./client";
import * as t from "./schema";

type WithIsoDate<T, K extends keyof T> = Omit<T, K> & Record<K, string>;

type Decision = typeof t.decisions.$inferSelect;
type Snapshot = typeof t.decisionSnapshots.$inferSelect;
type IncidentEvent = typeof t.incidentEvents.$inferSelect;
type AuditEvent = typeof t.auditEvents.$inferSelect;

export interface SandboxRun {
  run: WithIsoDate<typeof t.agentRuns.$inferSelect, "createdAt">;
  explanation: typeof t.explanations.$inferSelect | null;
  manifest: WithIsoDate<
    typeof t.agentEvidenceManifests.$inferSelect,
    "createdAt"
  >;
}

type SandboxData = {
  decision: {
    decision: WithIsoDate<Decision, "decidedAt">;
    snapshot: WithIsoDate<Snapshot, "createdAt">;
  };
  incident: WithIsoDate<IncidentEvent, "occurredAt">;
  audit: Pick<AuditEvent, "actor" | "action" | "entityType" | "payload">;
  exposure: Record<string, never>;
  run: SandboxRun;
};

const events = t.publicDemoEvents;
type SandboxKind = keyof SandboxData;

export const SANDBOX_EXPIRED_MESSAGE =
  "Your public demo session has expired. Start a new one-click session.";

export function isSandboxExpired(error: unknown): boolean {
  // Drizzle wraps the SQLSTATE raised by the insert trigger.
  const cause = error instanceof Error ? error.cause : undefined;
  return (
    !!cause &&
    typeof cause === "object" &&
    "code" in cause &&
    cause.code === "P0225"
  );
}

export function sandboxEventScope(
  scope: PublicDemoScope,
  kind: SandboxKind,
  filter: { subjectId?: string; id?: string } = {},
) {
  return and(
    eq(events.sessionId, scope.sessionId),
    eq(events.kind, kind),
    gt(events.expiresAt, sql`statement_timestamp()`),
    filter.subjectId === undefined
      ? undefined
      : eq(events.subjectId, filter.subjectId),
    filter.id === undefined ? undefined : eq(events.id, filter.id),
  );
}

export function sandboxEvents<K extends SandboxKind>(
  db: Pick<Db, "select">,
  scope: PublicDemoScope,
  kind: K,
  filter?: Parameters<typeof sandboxEventScope>[2],
) {
  return db
    .select({ id: events.id, data: sql<SandboxData[K]>`${events.data}` })
    .from(events)
    .where(sandboxEventScope(scope, kind, filter));
}

export function insertSandboxEvent<K extends SandboxKind>(
  db: Pick<Db, "insert">,
  scope: PublicDemoScope,
  kind: K,
  event: {
    id: string;
    subjectId: string;
    data: SandboxData[K];
    createdAt?: Date;
  },
) {
  return db.insert(events).values({
    ...event,
    kind,
    sessionId: scope.sessionId,
    expiresAt: scope.expiresAt,
  });
}

export async function sandboxDecisions(
  db: Pick<Db, "select">,
  scope?: PublicDemoScope,
  invoiceId?: string,
): Promise<Decision[]> {
  if (!scope) return [];
  const rows = await db
    .select({
      decision: sql<
        SandboxData["decision"]["decision"]
      >`${events.data}->'decision'`,
    })
    .from(events)
    .where(sandboxEventScope(scope, "decision", { subjectId: invoiceId }))
    .orderBy(asc(events.createdAt), asc(events.id));
  return rows.map(({ decision }) => ({
    ...decision,
    decidedAt: new Date(decision.decidedAt),
  }));
}

export async function sandboxIncidentHistory(
  db: Pick<Db, "select">,
  scope?: PublicDemoScope,
  incidentId?: string,
): Promise<IncidentEvent[]> {
  if (!scope) return [];
  const rows = await sandboxEvents(db, scope, "incident", {
    subjectId: incidentId,
  }).orderBy(asc(events.createdAt), asc(events.id));
  return rows.map(({ data }) => ({
    ...data,
    occurredAt: new Date(data.occurredAt),
  }));
}

export function insertSandboxAudit(
  db: Pick<Db, "insert">,
  scope: PublicDemoScope,
  { id, entityId, createdAt, ...data }: AuditEvent,
) {
  return insertSandboxEvent(db, scope, "audit", {
    id,
    subjectId: entityId,
    createdAt,
    data,
  });
}

/** Serialises one visitor's appends without acquiring a shared ledger lock. */
export function lockSandbox(db: Pick<Db, "execute">, scope: PublicDemoScope) {
  return db.execute(
    sql`select pg_advisory_xact_lock(225, hashtext(${scope.sessionId}))`,
  );
}

export async function purgeExpiredSandbox(db: Db) {
  await db
    .delete(events)
    .where(lte(events.expiresAt, sql`statement_timestamp()`));
}
