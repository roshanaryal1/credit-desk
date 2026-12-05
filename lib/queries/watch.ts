import "server-only";

import { and, asc, desc, eq, lte } from "drizzle-orm";

import { getDb, type Db } from "@/lib/db/client";
import { sandboxIncidentHistory } from "@/lib/db/public-sandbox";
import * as t from "@/lib/db/schema";
import { DEMO_TODAY } from "@/lib/demo";
import { currentPublicDemoScope } from "@/lib/demo-session";
import { incidentEventsAsOf } from "@/lib/watch/as-of-events";
import { readCapturedRunEvidence } from "@/lib/agent/manifest";
import { resolveCapturedEvidence } from "./evidence";
import { storedExplanationUsable } from "@/lib/agent/stored-validation";

/** Practice actions appear on the current demo screen, whose calendar is frozen. */
export async function currentPracticeIncidentHistory(
  db: Db,
  asOf: string,
  incidentId?: string,
) {
  if (asOf !== DEMO_TODAY) return [];
  return sandboxIncidentHistory(db, await currentPublicDemoScope(), incidentId);
}

/** Incidents first detected on or before the as-of date, with current status. */
export async function incidentsAsOf(asOf: string, providedDb?: Db) {
  const db = providedDb ?? (await getDb());
  const rows = await db
    .select({
      incident: t.incidents,
      clientName: t.clients.name,
      debtorName: t.debtors.name,
    })
    .from(t.incidents)
    .innerJoin(t.clients, eq(t.incidents.clientId, t.clients.id))
    .leftJoin(t.debtors, eq(t.incidents.debtorId, t.debtors.id))
    .where(lte(t.incidents.firstDetectedDate, asOf))
    .orderBy(desc(t.incidents.firstDetectedDate), asc(t.incidents.id));
  const events = await db
    .select()
    .from(t.incidentEvents)
    .orderBy(asc(t.incidentEvents.occurredAt));
  const latest = new Map<string, (typeof events)[number]>();
  for (const e of [
    ...incidentEventsAsOf(events, asOf),
    ...(await currentPracticeIncidentHistory(db, asOf)),
  ])
    latest.set(e.incidentId, e);
  return rows.map((r) => ({
    ...r.incident,
    clientName: r.clientName,
    debtorName: r.debtorName,
    status: latest.get(r.incident.id)?.status ?? "OPEN",
    statusAt: latest.get(r.incident.id)?.occurredAt ?? null,
  }));
}

export async function incidentDetail(incidentId: string, asOf: string) {
  const db = await getDb();
  const [incident] = await db
    .select()
    .from(t.incidents)
    .where(eq(t.incidents.id, incidentId));
  if (!incident) return null;
  const detections = await db
    .select()
    .from(t.watchDetections)
    .where(eq(t.watchDetections.incidentKey, incident.incidentKey))
    .orderBy(desc(t.watchDetections.asOfDate));
  const visible = detections.filter((d) => d.asOfDate <= asOf);
  const events = await db
    .select()
    .from(t.incidentEvents)
    .where(eq(t.incidentEvents.incidentId, incidentId))
    .orderBy(asc(t.incidentEvents.occurredAt));
  const [explained] = await db
    .select({ explanation: t.explanations, run: t.agentRuns })
    .from(t.explanations)
    .innerJoin(t.agentRuns, eq(t.explanations.agentRunId, t.agentRuns.id))
    .where(
      and(
        eq(t.agentRuns.subjectType, "INCIDENT"),
        eq(t.agentRuns.subjectId, incidentId),
      ),
    )
    .orderBy(desc(t.agentRuns.createdAt))
    .limit(1);
  const usable =
    explained && (await storedExplanationUsable(db, explained, asOf))
      ? explained
      : null;
  const capture = usable ? await readCapturedRunEvidence(db, usable) : null;
  return {
    incident,
    agentEvidence: resolveCapturedEvidence(
      capture?.status === "PASSED" ? capture.body.records : [],
    ),
    agentEvidenceSource:
      capture?.status === "PASSED" ? "CAPTURED" : "LEGACY_RECONSTRUCTION",
    latestDetection: visible[0] ?? null,
    detectionCount: visible.length,
    events: [
      ...incidentEventsAsOf(events, asOf),
      ...(await currentPracticeIncidentHistory(db, asOf, incidentId)),
    ],
    explained: capture?.status === "FAILED" ? null : usable,
  };
}
