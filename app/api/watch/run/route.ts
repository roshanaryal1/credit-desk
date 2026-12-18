import { timingSafeEqual } from "node:crypto";

import { connection } from "next/server";

import { getDb } from "@/lib/db/client";
import { DEMO_TODAY } from "@/lib/demo";
import { pruneRateLimitEvents } from "@/lib/rate-limit";
import { runWatchForDate } from "@/lib/watch/runner";

// Watch run for DEMO_TODAY (SPEC 7). The demo business date is fixed, so this
// is not scheduled: the first call records detections and later calls are
// idempotent no-ops. Requires Authorization: Bearer $CRON_SECRET; exempt from
// the password gate.

function authorised(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export async function GET(request: Request) {
  await connection();
  if (!authorised(request.headers.get("authorization"))) {
    return Response.json({ error: "unauthorised" }, { status: 401 });
  }
  const db = await getDb();
  const detections = await runWatchForDate(db, DEMO_TODAY);
  const prunedRateLimitEvents = await pruneRateLimitEvents(db);
  console.log(
    JSON.stringify({
      event: "watch_run",
      asOf: DEMO_TODAY,
      detections: detections.length,
      prunedRateLimitEvents,
    }),
  );
  return Response.json({ asOf: DEMO_TODAY, detections: detections.length });
}
