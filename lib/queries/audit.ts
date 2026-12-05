import "server-only";

import { desc, sql } from "drizzle-orm";

import { getDb } from "@/lib/db/client";
import { sandboxEventScope } from "@/lib/db/public-sandbox";
import * as t from "@/lib/db/schema";
import { currentPublicDemoScope } from "@/lib/demo-session";

export const AUDIT_PAGE_SIZE = 100;

/**
 * Pages are keyed by the id of the last event shown. The boundary timestamp is
 * looked up in the database, so it keeps Postgres's microsecond precision (a
 * JavaScript Date would truncate it and could skip events).
 */
export function decodeCursor(value: unknown): string | null {
  return typeof value === "string" && /^aud_[A-Za-z0-9_:.-]{1,200}$/.test(value)
    ? value
    : null;
}

/** Rows strictly older than the cursor event, by (created_at, id). */
export const olderThan = (cursorId: string) =>
  sql`(${t.auditEvents.createdAt}, ${t.auditEvents.id}) < (select created_at, id from audit_events where id = ${cursorId})`;

/** One page of audit events, newest first, with a cursor for the next page. */
export async function listAuditEvents(before: string | null) {
  const db = await getDb();
  const scope = await currentPublicDemoScope();
  const shared = db.select().from(t.auditEvents);
  const events = t.publicDemoEvents;
  const rows = scope
    ? await (async () => {
        const sandbox = db
          .select({
            id: events.id,
            actor: sql<string>`${events.data}->>'actor'`.as("actor"),
            action: sql<string>`${events.data}->>'action'`.as("action"),
            entityType: sql<string>`${events.data}->>'entityType'`.as(
              "entity_type",
            ),
            entityId: events.subjectId,
            payload: sql<unknown>`${events.data}->'payload'`.as("payload_json"),
            createdAt: events.createdAt,
          })
          .from(events)
          .where(sandboxEventScope(scope, "audit"));
        const visible = db.$with("visible_audit").as(shared.unionAll(sandbox));
        return db
          .with(visible)
          .select()
          .from(visible)
          .where(
            before
              ? sql`(${visible.createdAt}, ${visible.id}) < (select created_at, id from ${visible} where id = ${before})`
              : undefined,
          )
          .orderBy(desc(visible.createdAt), desc(visible.id))
          .limit(AUDIT_PAGE_SIZE + 1);
      })()
    : await shared
        .where(before ? olderThan(before) : undefined)
        .orderBy(desc(t.auditEvents.createdAt), desc(t.auditEvents.id))
        .limit(AUDIT_PAGE_SIZE + 1);
  const page = rows.slice(0, AUDIT_PAGE_SIZE);
  return {
    events: page,
    next: rows.length > AUDIT_PAGE_SIZE ? (page.at(-1)?.id ?? null) : null,
  };
}
