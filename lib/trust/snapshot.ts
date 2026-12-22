import { asc, desc, eq, getTableColumns, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { Db } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { PROMPT_VERSION, SYSTEM_PROMPT } from "@/lib/agent/prompts";
import type { ReviewedState } from "./review";
import { evidenceSubset } from "./review-evidence";
import { canonicalJson, sha256 } from "./canonical";

/**
 * v5 (#233): the digest covers the previous snapshot's hash, so rewriting a
 * snapshot also breaks the next one's digest. v1 to v4 hashed the canonical
 * JSON alone and are still verified that way.
 */
export const SNAPSHOT_SCHEMA_VERSION = 5;

/** First schema version whose digest includes the previous hash. */
const LINKED_DIGEST_VERSION = 5;

/**
 * The stored `sha256` for a snapshot. From v5 it is
 * SHA-256("v5\n" + previous hash or "" + "\n" + canonical JSON); the previous
 * hash is 64 hex characters or empty, so the framing is unambiguous.
 */
export function snapshotDigest(
  prevSha256: string | null,
  canonical: string,
  schemaVersion: number = SNAPSHOT_SCHEMA_VERSION,
): string {
  if (prevSha256 !== null && !/^[0-9a-f]{64}$/.test(prevSha256))
    throw new Error("Invalid snapshot predecessor hash");
  switch (schemaVersion) {
    case 1:
    case 2:
    case 3:
    case 4:
      return sha256(canonical);
    case LINKED_DIGEST_VERSION:
      return sha256(`v5\n${prevSha256 ?? ""}\n${canonical}`);
    default:
      throw new Error("Unsupported snapshot schema version");
  }
}

export interface SnapshotInput {
  invoiceId: string;
  decision: typeof t.decisions.$inferSelect;
  codeSha: string;
}

/** Pure freezing: never re-fetch sources after the reviewed version is checked. */
export function buildSnapshot(state: ReviewedState, input: SnapshotInput) {
  const reviewed = state.reviewed;
  if (
    reviewed.panel.invoice.id !== input.invoiceId ||
    input.decision.invoiceId !== input.invoiceId ||
    input.decision.reviewVersion !== state.version ||
    input.decision.explanationIdAtDecision !==
      (state.explanation?.explanation.id ?? null)
  )
    throw Error("Decision does not match reviewed state");
  const explanation = reviewed.explanation
    ? {
        ...reviewed.explanation,
        prompt:
          reviewed.explanation.run.promptVersion === PROMPT_VERSION
            ? SYSTEM_PROMPT
            : null,
      }
    : null;
  const ids = [
    ...new Set([
      ...(explanation?.explanation.citedEvidenceIds ?? []),
      ...(explanation?.explanation.claims.flatMap(
        (claim) => claim.evidenceIds,
      ) ?? []),
    ]),
  ];
  return {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    codeSha: input.codeSha,
    configVersion: reviewed.configVersion,
    config: reviewed.config,
    checkContext: reviewed.context,
    findings: reviewed.findings,
    bankLines: [
      ...new Map(
        reviewed.context.receiptAllocations.map((allocation) => [
          allocation.bankTransaction.id,
          allocation.bankTransaction,
        ]),
      ).values(),
    ].sort((a, b) => a.id.localeCompare(b.id)),
    explanation,
    agentEvidenceManifest: reviewed.agentEvidenceManifest,
    agentEvidenceSource: reviewed.agentEvidenceManifest
      ? "CAPTURED"
      : explanation
        ? "LEGACY_RECONSTRUCTION"
        : null,
    citedRecords: reviewed.agentEvidenceRecords
      ? Object.fromEntries(
          reviewed.agentEvidenceRecords
            .filter((record) => ids.includes(record.id))
            .map((record) => [record.id, record]),
        )
      : evidenceSubset(reviewed.evidence, ids),
    reviewedState: reviewed,
    reviewedStateSha256: state.version,
    decision: input.decision,
    // An explicit marker makes exceptional approvals discoverable in replay.
    highRiskOverride:
      input.decision.decision === "APPROVE" &&
      state.findings.some((finding) => finding.severity === "HIGH"),
  };
}

/** The previous snapshot in the chain, ordered by insertion. */
export async function chainHead(db: Pick<Db, "select">) {
  const [row] = await db
    .select({
      sha256: t.decisionSnapshots.sha256,
      createdAt: sql<string>`${t.decisionSnapshots.createdAt}::text`,
    })
    .from(t.decisionSnapshots)
    .orderBy(
      desc(t.decisionSnapshots.createdAt),
      desc(t.decisionSnapshots.decisionId),
    )
    .limit(1);
  return row;
}

export interface VerifyResult {
  checksumMatches: boolean;
  chainMatches: boolean;
}

// A Date would truncate the microseconds used by the database's ordering.
const snapshots = t.decisionSnapshots;
const verificationColumns = {
  ...getTableColumns(snapshots),
  createdAt: sql<string>`${snapshots.createdAt}::text`,
};
type SnapshotRow = typeof snapshots.$inferSelect;
type ChainRow = Omit<SnapshotRow, "createdAt"> & {
  createdAt: string;
};
const chainOrder = sql`(${snapshots.createdAt}, ${snapshots.decisionId})`;
function position(row: ChainRow) {
  return sql`(${row.createdAt}::timestamptz, ${row.decisionId}::text)`;
}

function checksumMatches(row: Omit<SnapshotRow, "createdAt">): boolean {
  try {
    if (
      snapshotDigest(row.prevSha256, row.canonicalJson, row.schemaVersion) !==
      row.sha256
    )
      return false;
    const frozen = JSON.parse(row.canonicalJson);
    return (
      frozen?.schemaVersion === row.schemaVersion &&
      frozen?.decision?.id === row.decisionId
    );
  } catch {
    // Malformed stored data is an integrity failure.
    return false;
  }
}

function linkMatches(
  row: Pick<SnapshotRow, "prevSha256" | "schemaVersion">,
  previous: Pick<SnapshotRow, "sha256" | "schemaVersion"> | null | undefined,
): boolean {
  return (
    row.prevSha256 === (previous?.sha256 ?? null) &&
    !(
      previous?.schemaVersion === LINKED_DIGEST_VERSION &&
      row.schemaVersion < LINKED_DIGEST_VERSION
    )
  );
}

export function verifySnapshotLinks(
  snap: Omit<SnapshotRow, "createdAt">,
  previous: Pick<SnapshotRow, "sha256" | "schemaVersion"> | null | undefined,
  successor: Omit<SnapshotRow, "createdAt"> | null | undefined,
): VerifyResult {
  return {
    checksumMatches: checksumMatches(snap),
    // A matching pointer alone misses changes to the successor's hashed link.
    chainMatches:
      linkMatches(snap, previous) &&
      (!successor ||
        (linkMatches(successor, snap) && checksumMatches(successor))),
  };
}

/** Checks a stored snapshot's checksum and its links to adjacent snapshots. */
export async function verifySnapshot(
  db: Pick<Db, "select">,
  decisionId: string,
): Promise<VerifyResult | null> {
  return (await readVerifiedSnapshot(db, decisionId))?.verification ?? null;
}

/** Read the replay bytes and their immediate neighbors in one MVCC snapshot. */
export async function readVerifiedSnapshot(
  db: Pick<Db, "select">,
  decisionId: string,
) {
  const candidate = alias(snapshots, "candidate");
  const candidateOrder = sql`(${candidate.createdAt}, ${candidate.decisionId})`;
  const previous = db
    .select({
      sha256: candidate.sha256,
      schemaVersion: candidate.schemaVersion,
    })
    .from(candidate)
    .where(sql`${candidateOrder} < ${chainOrder}`)
    .orderBy(desc(candidate.createdAt), desc(candidate.decisionId))
    .limit(1)
    .as("previous");
  const successor = db
    .select({
      decisionId: candidate.decisionId,
      canonicalJson: candidate.canonicalJson,
      sha256: candidate.sha256,
      prevSha256: candidate.prevSha256,
      schemaVersion: candidate.schemaVersion,
    })
    .from(candidate)
    .where(sql`${candidateOrder} > ${chainOrder}`)
    .orderBy(asc(candidate.createdAt), asc(candidate.decisionId))
    .limit(1)
    .as("successor");
  const [row] = await db
    .select({
      snap: snapshots,
      previous: {
        sha256: previous.sha256,
        schemaVersion: previous.schemaVersion,
      },
      successor: {
        decisionId: successor.decisionId,
        canonicalJson: successor.canonicalJson,
        sha256: successor.sha256,
        prevSha256: successor.prevSha256,
        schemaVersion: successor.schemaVersion,
      },
    })
    .from(snapshots)
    .leftJoinLateral(previous, sql`true`)
    .leftJoinLateral(successor, sql`true`)
    .where(eq(snapshots.decisionId, decisionId));
  if (!row) return null;
  return {
    snap: row.snap,
    verification: verifySnapshotLinks(row.snap, row.previous, row.successor),
  };
}

/** Canonical JSON of a new snapshot and its v5 digest, linked to `prevSha256`. */
export function hashSnapshot(snapshot: unknown, prevSha256: string | null) {
  const text = canonicalJson(snapshot);
  return { text, sha256: snapshotDigest(prevSha256, text) };
}

export interface ChainBreak {
  decisionId: string;
  /** CHECKSUM: the row's digest does not match; LINK: it does not name the row before it. */
  reason: "CHECKSUM" | "LINK";
}

export interface ChainResult {
  ok: boolean;
  checked: number;
  firstBreak: ChainBreak | null;
}

const CHAIN_PAGE = 500;

/**
 * Walks every snapshot in insertion order and checks each digest and each link.
 * Pages by (created_at, decision_id) so memory stays bounded as history grows.
 */
export async function verifyChain(
  db: Pick<Db, "transaction">,
): Promise<ChainResult> {
  return db.transaction(walkChain, {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}

async function walkChain(db: Pick<Db, "select">): Promise<ChainResult> {
  let previous: ChainRow | undefined;
  let checked = 0;
  for (;;) {
    const page: ChainRow[] = await db
      .select(verificationColumns)
      .from(snapshots)
      .where(previous ? sql`${chainOrder} > ${position(previous)}` : undefined)
      .orderBy(asc(snapshots.createdAt), asc(snapshots.decisionId))
      .limit(CHAIN_PAGE);
    for (const row of page) {
      checked++;
      if (!linkMatches(row, previous))
        return {
          ok: false,
          checked,
          firstBreak: { decisionId: row.decisionId, reason: "LINK" },
        };
      if (!checksumMatches(row))
        return {
          ok: false,
          checked,
          firstBreak: { decisionId: row.decisionId, reason: "CHECKSUM" },
        };
      previous = row;
    }
    if (page.length < CHAIN_PAGE)
      return { ok: true, checked, firstBreak: null };
  }
}
