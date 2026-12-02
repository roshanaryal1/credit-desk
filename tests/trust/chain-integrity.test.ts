import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runAllBatches } from "@/lib/checks/runner";
import { createMemoryDb, type Db } from "@/lib/db/client";
import * as dbClient from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { loadReplay } from "@/lib/queries/trust";
import { DEV_PARAMS, generate } from "@/lib/seed/generate";
import { writeDataset } from "@/lib/seed/write";
import { sha256 } from "@/lib/trust/canonical";
import { saveDecision, type Analyst } from "@/lib/trust/decide";
import { reviewState } from "@/lib/trust/review";
import {
  SNAPSHOT_SCHEMA_VERSION,
  snapshotDigest,
  verifyChain,
  verifySnapshot,
} from "@/lib/trust/snapshot";

// Issue #233: the snapshot hash must cover the previous hash, so rewriting a
// snapshot and the next snapshot's link is detected.

let db: Db;
let flagged: string[];

const analyst: Analyst = {
  sessionId: "sess-chain",
  displayName: "Chain analyst",
  mode: "SHADOW",
};

beforeEach(async () => {
  db = await createMemoryDb();
  await writeDataset(db, generate(DEV_PARAMS));
  flagged = (await runAllBatches(db))
    .filter((r) => r.findings.length > 0)
    .map((r) => r.invoiceId);
}, 60_000);

afterEach(async () => {
  await db.$client.close();
});

async function decide(invoiceId: string) {
  const res = await saveDecision(
    db,
    {
      invoiceId,
      decision: "HOLD",
      reason: "Waiting for the ledger export",
      reviewVersion: (await reviewState(db, invoiceId)).version,
      idempotencyKey: randomUUID(),
    },
    analyst,
    { codeSha: "test" },
  );
  if (!res.ok) throw new Error(`expected ok, got ${res.reason}`);
  return res.decisionId;
}

async function snapshot(decisionId: string) {
  const [row] = await db
    .select()
    .from(t.decisionSnapshots)
    .where(eq(t.decisionSnapshots.decisionId, decisionId));
  return row!;
}

async function asAdmin(run: () => Promise<unknown>) {
  // Triggers block UPDATE; an attacker with database access can disable them.
  await db.execute(
    sql`alter table decision_snapshots disable trigger decision_snapshots_append_only`,
  );
  try {
    await run();
  } finally {
    await db.execute(
      sql`alter table decision_snapshots enable trigger decision_snapshots_append_only`,
    );
  }
}

describe("snapshot chain (#233)", () => {
  it("hashes the previous hash together with the canonical JSON", async () => {
    const a = await decide(flagged[0]!);
    const b = await decide(flagged[1]!);
    const sa = await snapshot(a);
    const sb = await snapshot(b);
    expect(SNAPSHOT_SCHEMA_VERSION).toBe(5);
    expect(sb.schemaVersion).toBe(5);
    expect(sb.prevSha256).toBe(sa.sha256);
    expect(sb.sha256).toBe(sha256(`v5\n${sa.sha256}\n${sb.canonicalJson}`));
    expect(await verifySnapshot(db, b)).toEqual({
      checksumMatches: true,
      chainMatches: true,
    });
    expect(await verifyChain(db)).toMatchObject({ ok: true });
  });

  it("flags a rewritten snapshot in verification and replay even if its successor is repointed", async () => {
    const n = await decide(flagged[2]!);
    const next = await decide(flagged[3]!);
    const sn = await snapshot(n);
    // Rewrite N with a recomputed digest, then repoint N+1 at the new hash.
    // Under v4 both rows verified; the link is now inside N+1's digest.
    const forged = sn.canonicalJson.replace('"HOLD"', '"APPROVE"');
    expect(forged).not.toBe(sn.canonicalJson);
    const forgedSha = snapshotDigest(sn.prevSha256, forged);
    await asAdmin(() =>
      db.execute(
        sql`update decision_snapshots set canonical_json = ${forged}, sha256 = ${forgedSha} where decision_id = ${n}`,
      ),
    );
    expect(await verifySnapshot(db, n)).toEqual({
      checksumMatches: true,
      chainMatches: false,
    });

    await asAdmin(() =>
      db.execute(
        sql`update decision_snapshots set prev_sha256 = ${forgedSha} where decision_id = ${next}`,
      ),
    );
    const verification = { checksumMatches: true, chainMatches: false };
    expect(await verifySnapshot(db, n)).toEqual(verification);
    const getDb = vi.spyOn(dbClient, "getDb").mockResolvedValue(db);
    try {
      expect(await loadReplay(n)).toMatchObject({ verification });
    } finally {
      getDb.mockRestore();
    }
    expect(await verifySnapshot(db, next)).toEqual({
      checksumMatches: false,
      chainMatches: true,
    });
    const chain = await verifyChain(db);
    expect(chain.ok).toBe(false);
    expect(chain.firstBreak).toMatchObject({
      decisionId: next,
      reason: "CHECKSUM",
    });
  });

  it("reports an older checksum break while the tail and its link still verify", async () => {
    const oldest = await decide(flagged[0]!);
    await decide(flagged[1]!);
    const tail = await decide(flagged[2]!);

    const { canonicalJson } = await snapshot(oldest);
    await asAdmin(() =>
      db
        .update(t.decisionSnapshots)
        .set({ canonicalJson: canonicalJson + "\n" })
        .where(eq(t.decisionSnapshots.decisionId, oldest)),
    );

    expect(await verifySnapshot(db, tail)).toEqual({
      checksumMatches: true,
      chainMatches: true,
    });
    expect(await verifyChain(db)).toEqual({
      ok: false,
      checked: 1,
      firstBreak: { decisionId: oldest, reason: "CHECKSUM" },
    });
  });

  it("refuses a fork: two snapshots may not share a previous hash", async () => {
    const first = await snapshot(await decide(flagged[0]!));
    const second = await snapshot(await decide(flagged[1]!));
    const decision = await db
      .select()
      .from(t.decisions)
      .where(eq(t.decisions.id, second.decisionId));
    const forkId = randomUUID();
    await db
      .insert(t.decisions)
      .values({ ...decision[0]!, id: forkId, idempotencyKey: randomUUID() });
    await expect(
      db.insert(t.decisionSnapshots).values({
        decisionId: forkId,
        canonicalJson: second.canonicalJson,
        sha256: second.sha256,
        prevSha256: first.sha256,
        schemaVersion: SNAPSHOT_SCHEMA_VERSION,
      }),
    ).rejects.toMatchObject({
      cause: { code: "23505", constraint: "decision_snapshots_prev_sha256_uq" },
    });
  });
});

it("pins the v5 genesis and successor digest bytes", () => {
  // These expected digests were computed independently with shasum -a 256.
  const text = '{"decision":{"id":"row-5"},"schemaVersion":5}';
  expect(snapshotDigest(null, text)).toBe(
    "1834c9b09d69e92850d68de6102117fe5f0cb3edacd8d815b78477d1fb5eea9c",
  );
  expect(
    snapshotDigest(
      "801fd4f8fd3d5a986fe046ec1950711a18fc2455c805906950cc84a3343b2a85",
      text,
    ),
  ).toBe("6e06494d2ffab0fae6b5b86b6489b5ae7387742ed3496144bc3ad08b0691f0eb");
});

it("checks exact timestamps and tied decision IDs across page 500 in one read snapshot", async () => {
  const first = await snapshot(await decide(flagged[0]!));
  const [template] = await db
    .select()
    .from(t.decisions)
    .where(eq(t.decisions.id, first.decisionId));
  let previous = first.sha256;
  const rows = Array.from({ length: 500 }, (_, i) => {
    const decisionId = `page-${String(i).padStart(3, "0")}`;
    const canonicalJson = JSON.stringify({
      decision: { id: decisionId },
      schemaVersion: 5,
    });
    const digest = snapshotDigest(previous, canonicalJson);
    const row = {
      decisionId,
      canonicalJson,
      sha256: digest,
      prevSha256: previous,
      schemaVersion: 5,
      createdAt: sql`'2099-01-01 00:00:00.123456+00'::timestamptz`,
    };
    previous = digest;
    return row;
  });
  await db.insert(t.decisions).values(
    rows.map(({ decisionId }) => ({
      ...template!,
      id: decisionId,
      idempotencyKey: decisionId,
    })),
  );
  await db.insert(t.decisionSnapshots).values(rows);
  const transaction = vi.spyOn(db, "transaction");
  expect(await verifyChain(db)).toEqual({
    ok: true,
    checked: 501,
    firstBreak: null,
  });
  expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
  expect(await verifySnapshot(db, "page-499")).toEqual({
    checksumMatches: true,
    chainMatches: true,
  });
});

it("rejects malformed or mismatched frozen metadata even when the bytes match the digest", async () => {
  const id = await decide(flagged[0]!);
  for (const [version, text] of [
    [6, JSON.stringify({ schemaVersion: 6, decision: { id } })],
    [0, JSON.stringify({ schemaVersion: 0, decision: { id } })],
    [-1, JSON.stringify({ schemaVersion: -1, decision: { id } })],
    [5, JSON.stringify({ schemaVersion: 4, decision: { id } })],
    [5, JSON.stringify({ schemaVersion: 5, decision: { id: "different" } })],
    [5, "{"],
    [5, "null"],
  ] as const) {
    const digest = sha256(version < 5 ? text : `v5\n\n${text}`);
    await asAdmin(() =>
      db
        .update(t.decisionSnapshots)
        .set({
          schemaVersion: version,
          canonicalJson: text,
          sha256: digest,
        })
        .where(eq(t.decisionSnapshots.decisionId, id)),
    );
    expect((await verifySnapshot(db, id))?.checksumMatches).toBe(false);
    expect(await verifyChain(db)).toEqual({
      ok: false,
      checked: 1,
      firstBreak: { decisionId: id, reason: "CHECKSUM" },
    });
  }
});

it("uses the verified row for replay and withholds unreadable evidence", async () => {
  const id = await decide(flagged[0]!);
  const getDb = vi.spyOn(dbClient, "getDb").mockResolvedValue(db);
  const query = vi.spyOn(db.$client, "query");
  try {
    expect(await loadReplay(id)).toMatchObject({
      verification: { checksumMatches: true, chainMatches: true },
      frozen: { decision: { id } },
    });
    expect(query).toHaveBeenCalledTimes(1);
    const canonicalJson = "{";
    await asAdmin(() =>
      db
        .update(t.decisionSnapshots)
        .set({ canonicalJson, sha256: snapshotDigest(null, canonicalJson) })
        .where(eq(t.decisionSnapshots.decisionId, id)),
    );
    expect(await loadReplay(id)).toMatchObject({
      verification: { checksumMatches: false, chainMatches: true },
      frozen: null,
    });
  } finally {
    query.mockRestore();
    getDb.mockRestore();
  }
});

it("rejects malformed predecessor bytes on write and verification", async () => {
  const first = await snapshot(await decide(flagged[0]!));
  const next = await snapshot(await decide(flagged[1]!));
  for (const malformed of ["", "a".repeat(63) + "\n", "a".repeat(64) + "\n"]) {
    expect(() => snapshotDigest(malformed, next.canonicalJson)).toThrow();
    const digest = sha256(`v5\n${malformed}\n${next.canonicalJson}`);
    await asAdmin(() =>
      db
        .update(t.decisionSnapshots)
        .set({ prevSha256: malformed, sha256: digest })
        .where(eq(t.decisionSnapshots.decisionId, next.decisionId)),
    );
    expect((await verifySnapshot(db, next.decisionId))?.checksumMatches).toBe(
      false,
    );
    expect((await verifyChain(db)).ok).toBe(false);
  }
  await asAdmin(() =>
    db
      .update(t.decisionSnapshots)
      .set({ prevSha256: first.sha256, sha256: "" })
      .where(eq(t.decisionSnapshots.decisionId, next.decisionId)),
  );
  await expect(decide(flagged[2]!)).rejects.toThrow();
  expect(await db.select().from(t.decisions)).toHaveLength(2);
});

it("refuses new legacy inserts and detects a downgrade in stored history", async () => {
  const first = await snapshot(await decide(flagged[0]!));
  const [template] = await db
    .select()
    .from(t.decisions)
    .where(eq(t.decisions.id, first.decisionId));
  const id = "legacy-successor";
  await db.insert(t.decisions).values({ ...template!, id, idempotencyKey: id });
  const text = JSON.stringify({ decision: { id }, schemaVersion: 4 });
  const legacy = {
    decisionId: id,
    canonicalJson: text,
    sha256: sha256(text),
    schemaVersion: 4,
    prevSha256: first.sha256,
    createdAt: new Date("2099-01-01"),
  };
  await expect(
    db.insert(t.decisionSnapshots).values(legacy),
  ).rejects.toMatchObject({ cause: { code: "23514" } });
  await db.transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.insert(t.decisionSnapshots).values(legacy);
  });
  expect((await verifySnapshot(db, id))?.chainMatches).toBe(false);
  expect(await verifyChain(db)).toEqual({
    ok: false,
    checked: 2,
    firstBreak: { decisionId: id, reason: "LINK" },
  });
});

it("verifies stored v1 through v4 rows and appends a linked v5 decision", async () => {
  const digests = [
    "25735ba19e6a7e78f77bb09baeef11e63ea9a624f1ba6eea35937b5e400d3294",
    "8b2f4233f546bb618fa73c520a1bcf430841abaac652b49b1b95184763755469",
    "ecf930fbfe6b1e032800f85b98522c164d3d6feda1519bb2fb117db43b9ec59e",
    "801fd4f8fd3d5a986fe046ec1950711a18fc2455c805906950cc84a3343b2a85",
  ];
  await db.transaction(async (tx) => {
    // Restore historical rows into the isolated database before current writes.
    await tx.execute(sql`set local session_replication_role = replica`);
    for (const [index, digest] of digests.entries()) {
      const version = index + 1;
      const id = `row-${version}`;
      await tx.insert(t.decisions).values({
        id,
        invoiceId: flagged[0]!,
        decision: "HOLD",
        reason: "Legacy review",
        analystSessionId: analyst.sessionId,
        analystDisplayName: analyst.displayName,
        mode: analyst.mode,
        aiContentExposedBeforeDecision: false,
        reviewVersion: "historic",
        idempotencyKey: id,
        simulated: false,
        decidedAt: new Date(version),
      });
      await tx.insert(t.decisionSnapshots).values({
        decisionId: id,
        schemaVersion: version,
        sha256: digest,
        prevSha256: digests[index - 1] ?? null,
        createdAt: new Date(version),
        canonicalJson: JSON.stringify({
          decision: { id },
          schemaVersion: version,
        }),
      });
    }
  });
  const id = await decide(flagged[1]!);
  expect((await snapshot(id)).prevSha256).toBe(digests[3]);
  for (const key of ["row-1", "row-2", "row-3", "row-4", id]) {
    expect(await verifySnapshot(db, key)).toEqual({
      checksumMatches: true,
      chainMatches: true,
    });
  }
  expect(await verifyChain(db)).toEqual({
    ok: true,
    checked: 5,
    firstBreak: null,
  });
});

it("orders normal saves after a head ahead of the database clock", async () => {
  const id = await decide(flagged[0]!);
  await asAdmin(() =>
    db.execute(
      sql`update decision_snapshots set created_at = '2099-01-01 00:00:00.123456+00' where decision_id = ${id}`,
    ),
  );
  await decide(flagged[1]!);
  await decide(flagged[2]!);
  expect(await verifyChain(db)).toEqual({
    ok: true,
    checked: 3,
    firstBreak: null,
  });
});
