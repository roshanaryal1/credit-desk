import "server-only";

import { createHash, randomUUID } from "node:crypto";

import type { Db } from "@/lib/db/client";
import { insertSandboxAudit } from "@/lib/db/public-sandbox";
import * as t from "@/lib/db/schema";
import type { Analyst } from "@/lib/trust/decide";

// Exports are the main way data leaves the workbench, so each one is
// attributable: who exported what scope, and a digest of the exact content.

export type ExportScope =
  | { kind: "portfolio"; asOf: string; clientId: string | null }
  | { kind: "credit_memo"; asOf: string; clientId: string };

/**
 * Next router and prefetch requests carry these headers; a real download (a
 * plain anchor or a typed URL) never does. Export routes answer them with
 * 204 and no audit event, so no link style can record an export by prefetch.
 */
const ROUTER_HEADERS = [
  "rsc",
  "next-router-prefetch",
  "next-router-state-tree",
];

export function isRouterRequest(request: Request): boolean {
  return ROUTER_HEADERS.some((name) => request.headers.has(name));
}

export function routerRequestResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export function contentDigest(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

export function exportActor(analyst: Analyst): string {
  return `${analyst.displayName} (${analyst.sessionId.slice(0, 8)})`;
}

/**
 * Writes one EXPORT audit event. Callers must not serve the export if this throws.
 * One-click visitors record into their own practice log, never the shared one.
 */
export async function recordExport(
  db: Db,
  analyst: Analyst,
  scope: ExportScope,
  digest: string,
): Promise<void> {
  const event = {
    id: `aud_export_${randomUUID().slice(0, 16)}`,
    actor: exportActor(analyst),
    action: "EXPORT",
    entityType: scope.kind,
    entityId: scope.clientId ?? "portfolio",
    payload: { asOf: scope.asOf, clientId: scope.clientId, digest },
    createdAt: new Date(),
  };
  if (analyst.sandbox) await insertSandboxAudit(db, analyst.sandbox, event);
  else await db.insert(t.auditEvents).values(event);
}
