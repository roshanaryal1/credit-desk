import { beforeEach, expect, it, vi } from "vitest";

import { createMemoryDb, type Db } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import {
  hitsSince,
  pruneRateLimitEvents,
  pruneRateLimitEventsIfDue,
  RATE_LIMIT_RETENTION_MS,
  takeAll,
} from "@/lib/rate-limit";

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: () => {},
}));

const NOW = new Date("2026-12-16T00:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
let db: Db;

beforeEach(async () => {
  db = await createMemoryDb();
});

async function keys(): Promise<string[]> {
  const rows = await db
    .select({ key: t.rateLimitEvents.key })
    .from(t.rateLimitEvents);
  return rows.map((r) => r.key).sort();
}

it("deletes rows older than the retention window and keeps newer ones", async () => {
  await db.insert(t.rateLimitEvents).values([
    { key: "old", createdAt: ago(RATE_LIMIT_RETENTION_MS + 1) },
    { key: "edge", createdAt: ago(RATE_LIMIT_RETENTION_MS) },
    { key: "new", createdAt: ago(60_000) },
  ]);
  expect(await pruneRateLimitEvents(db, NOW)).toBe(1);
  expect(await keys()).toEqual(["edge", "new"]);
});

it("prunes at most once per hour", async () => {
  await db
    .insert(t.rateLimitEvents)
    .values({ key: "old", createdAt: ago(RATE_LIMIT_RETENTION_MS + 1) });
  expect(await pruneRateLimitEventsIfDue(db, NOW)).toBe(1);

  await db
    .insert(t.rateLimitEvents)
    .values({ key: "old", createdAt: ago(RATE_LIMIT_RETENTION_MS + 1) });
  const later = new Date(NOW.getTime() + 30 * 60_000);
  expect(await pruneRateLimitEventsIfDue(db, later)).toBeNull();

  const muchLater = new Date(NOW.getTime() + 61 * 60_000);
  expect(await pruneRateLimitEventsIfDue(db, muchLater)).toBe(1);
});

it("does not change an admission decision inside the longest window", async () => {
  const limit = {
    key: "write:ip:test",
    max: 2,
    windowMs: RATE_LIMIT_RETENTION_MS,
  };
  expect(await takeAll(db, [limit])).toBe(true);
  expect(await takeAll(db, [limit])).toBe(true);
  await pruneRateLimitEvents(db);
  expect(await hitsSince(db, limit.key, limit.windowMs)).toBe(2);
  expect(await takeAll(db, [limit])).toBe(false);
});

it("refuses a window longer than the retention window", async () => {
  await expect(
    takeAll(db, [
      { key: "too-long", max: 1, windowMs: RATE_LIMIT_RETENTION_MS + 1 },
    ]),
  ).rejects.toThrow(/exceeds the retention window/);
});
