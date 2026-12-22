import "server-only";

import { and, count, eq, gte, lt, notExists, sql } from "drizzle-orm";
import { after } from "next/server";

import type { Db } from "@/lib/db/client";
import * as t from "@/lib/db/schema";

// Persistent rate limits in Postgres, so they hold across serverless
// instances and cannot be reset by clearing a cookie (SPEC 11, C12).

export async function hitsSince(
  db: Db,
  key: string,
  windowMs: number,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(t.rateLimitEvents)
    .where(
      and(
        eq(t.rateLimitEvents.key, key),
        gte(t.rateLimitEvents.createdAt, new Date(Date.now() - windowMs)),
      ),
    );
  return row?.n ?? 0;
}

export async function recordHit(db: Db, key: string): Promise<void> {
  await db.insert(t.rateLimitEvents).values({ key });
}

const QUARTER_HOUR = 15 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// Rows older than the longest window can never affect a limit or a usage
// warning, so they are deleted. takeAll refuses a window longer than this,
// which keeps pruning from changing any admission decision.
export const RATE_LIMIT_RETENTION_MS = DAY;
// Opportunistic pruning after an admission runs at most once per hour.
const PRUNE_INTERVAL_MS = HOUR;
const PRUNE_MARKER_KEY = "rate-prune";

/** Deletes rate-limit rows older than the retention window. */
export async function pruneRateLimitEvents(
  db: Db,
  now: Date = new Date(),
): Promise<number> {
  const deleted = await db
    .delete(t.rateLimitEvents)
    .where(
      lt(
        t.rateLimitEvents.createdAt,
        new Date(now.getTime() - RATE_LIMIT_RETENTION_MS),
      ),
    )
    .returning({ key: t.rateLimitEvents.key });
  return deleted.length;
}

/**
 * Prunes unless another caller pruned within the last hour. The marker row
 * lives in the same table and ages out with everything else.
 */
export async function pruneRateLimitEventsIfDue(
  db: Db,
  now: Date = new Date(),
): Promise<number | null> {
  return db.transaction(async (tx) => {
    const { rows } = await tx.execute<{ locked: boolean }>(
      sql`select pg_try_advisory_xact_lock(hashtext(${PRUNE_MARKER_KEY}), 0) as locked`,
    );
    if (!rows[0]?.locked) return null;
    const [recent] = await tx
      .select({ key: t.rateLimitEvents.key })
      .from(t.rateLimitEvents)
      .where(
        and(
          eq(t.rateLimitEvents.key, PRUNE_MARKER_KEY),
          gte(
            t.rateLimitEvents.createdAt,
            new Date(now.getTime() - PRUNE_INTERVAL_MS),
          ),
        ),
      )
      .limit(1);
    if (recent) return null;
    await tx
      .insert(t.rateLimitEvents)
      .values({ key: PRUNE_MARKER_KEY, createdAt: now });
    return pruneRateLimitEvents(tx as unknown as Db, now);
  });
}
const USAGE_THRESHOLDS = {
  login: { threshold: 200, windowMs: QUARTER_HOUR },
  "quick-demo": { threshold: 1500, windowMs: QUARTER_HOUR },
  "oidc-start": { threshold: 2000, windowMs: QUARTER_HOUR },
  write: { threshold: 2000, windowMs: DAY },
};

async function warnOnAggregateUsage(
  db: Db,
  operation: keyof typeof USAGE_THRESHOLDS,
  admittedAt: Date,
): Promise<void> {
  const { threshold, windowMs } = USAGE_THRESHOLDS[operation];
  const usageKey = `rate-usage:${operation}`;
  const warningKey = `rate-warning:${operation}`;
  await db
    .insert(t.rateLimitEvents)
    .values({ key: usageKey, createdAt: admittedAt });
  const since = new Date(Date.now() - windowMs);
  const recentWarning = and(
    eq(t.rateLimitEvents.key, warningKey),
    gte(t.rateLimitEvents.createdAt, since),
  );
  const [atThreshold] = await db
    .select({ key: t.rateLimitEvents.key })
    .from(t.rateLimitEvents)
    .where(
      and(
        eq(t.rateLimitEvents.key, usageKey),
        gte(t.rateLimitEvents.createdAt, since),
        notExists(db.select().from(t.rateLimitEvents).where(recentWarning)),
      ),
    )
    .offset(threshold - 1)
    .limit(1);
  if (!atThreshold) return;

  const shouldWarn = await db.transaction(async (tx) => {
    // Use the two-integer lock space so warnings cannot hold an admission lock.
    const { rows } = await tx.execute<{ locked: boolean }>(
      sql`select pg_try_advisory_xact_lock(hashtext(${warningKey}), 0) as locked`,
    );
    if (!rows[0]?.locked) return false;
    const [logged] = await tx
      .select({ key: t.rateLimitEvents.key })
      .from(t.rateLimitEvents)
      .where(recentWarning)
      .limit(1);
    if (logged) return false;
    await tx.insert(t.rateLimitEvents).values({ key: warningKey });
    return true;
  });
  if (shouldWarn) {
    console.warn(
      JSON.stringify({
        event: "rate_limit_usage_threshold",
        operation,
        threshold,
        windowMs,
      }),
    );
  }
}

/**
 * Records one hit per key if every key is under its limit; otherwise records
 * nothing. Check and record happen in one transaction holding an advisory
 * lock per key, so concurrent callers cannot all slip under the limit.
 * Optional aggregate usage warnings run after the response, outside admission.
 */
export async function takeAll(
  db: Db,
  limits: { key: string; max: number; windowMs: number }[],
  operation?: keyof typeof USAGE_THRESHOLDS,
): Promise<boolean> {
  for (const l of limits) {
    if (l.windowMs > RATE_LIMIT_RETENTION_MS) {
      throw new Error(
        `rate limit window for ${l.key} exceeds the retention window`,
      );
    }
  }
  const sorted = [...limits].sort((a, b) => (a.key < b.key ? -1 : 1));
  const allowed = await db.transaction(async (tx) => {
    for (const l of sorted) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${l.key}))`);
    }
    for (const l of sorted) {
      const [row] = await tx
        .select({ n: count() })
        .from(t.rateLimitEvents)
        .where(
          and(
            eq(t.rateLimitEvents.key, l.key),
            gte(t.rateLimitEvents.createdAt, new Date(Date.now() - l.windowMs)),
          ),
        );
      if ((row?.n ?? 0) >= l.max) return false;
    }
    for (const l of sorted)
      await tx.insert(t.rateLimitEvents).values({ key: l.key });
    return true;
  });
  if (allowed && operation) {
    const admittedAt = new Date();
    const reportFailure = () => {
      console.warn(
        JSON.stringify({ event: "rate_limit_usage_monitor_failed", operation }),
      );
    };
    try {
      after(() =>
        Promise.all([
          warnOnAggregateUsage(db, operation, admittedAt).catch(reportFailure),
          pruneRateLimitEventsIfDue(db).catch(() => {
            console.warn(JSON.stringify({ event: "rate_limit_prune_failed" }));
          }),
        ]).then(() => undefined),
      );
    } catch {
      reportFailure();
    }
  }
  return allowed;
}
