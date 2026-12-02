import { count, eq, inArray, sql } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import * as t from "@/lib/db/schema";

import type { Dataset } from "./generate";

const CHUNK = 500;

type SeedWriter = Pick<Db, "insert">;
type SeedReader = Pick<Db, "select">;

async function insertAll<T extends Record<string, unknown>>(
  db: SeedWriter,
  table: Parameters<Db["insert"]>[0],
  rows: T[],
) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    await db.insert(table).values(rows.slice(i, i + CHUNK));
  }
}

/** Number of decisions made by people in the app (not simulated). */
export async function liveDecisionCount(db: SeedReader): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(t.decisions)
    .where(eq(t.decisions.simulated, false));
  return row?.n ?? 0;
}

/**
 * Inserts a dataset in foreign-key order. The caller is responsible for
 * starting from an empty schema (see scripts/seed.ts).
 */
export async function writeDataset(db: SeedWriter, ds: Dataset): Promise<void> {
  await insertAll(db, t.clients, ds.clients);
  await insertAll(db, t.debtors, ds.debtors);
  await insertAll(db, t.ledgerEntries, ds.ledgerEntries);
  await insertAll(db, t.ledgerStatusEvents, ds.ledgerStatusEvents);
  await insertAll(db, t.creditNotes, ds.creditNotes);
  await insertAll(db, t.bankTransactions, ds.bankTransactions);
  await insertAll(db, t.receiptAllocations, ds.receiptAllocations);
  await insertAll(db, t.debtorPayments, ds.debtorPayments);
  await insertAll(db, t.batches, ds.batches);
  await insertAll(db, t.invoices, ds.invoices);
  await insertAll(db, t.fundings, ds.fundings);
  await insertAll(db, t.fundingAdjustments, ds.fundingAdjustments);
  await insertAll(db, t.labels, ds.labels);
  await insertAll(db, t.watchLabels, ds.watchLabels);
}

/**
 * Replace all demo data as one transaction. A failed insert or aborted seed
 * rolls back the TRUNCATE, keeping the previous dataset intact.
 */
const IDENTITY_TABLES = new Set([
  "users",
  "user_roles",
  "auth_sessions",
  "user_access_requests",
]);

const IDENTITY_AUDIT_ACTIONS = [
  "SIGN_IN",
  "SESSION_REVOKED",
  "USER_PROVISIONED",
  "USER_ACCESS_CHANGED",
  "USER_ACCESS_REQUESTED",
  "USER_ACCESS_REQUEST_SUPERSEDED",
  "USER_SELF_ACCESS_CHANGE",
  "USER_ACCESS_CONFLICT_REMOVED",
  "USER_ENABLED",
  "USER_DISABLED",
];

export async function replaceDataset(
  db: Db,
  ds: Dataset,
  force = false,
): Promise<void> {
  await db.transaction(async (tx) => {
    // The live count needs a fresh snapshot after the catalog read and locks.
    await tx.execute(sql`set transaction isolation level read committed`);
    const tables = await tx.execute<{ tablename: string }>(
      sql`select tablename from pg_tables where schemaname = 'public' and tablename not like '__drizzle%' order by tablename`,
    );
    // Client grants reference clients, so include them in the reset and restore
    // the grants for surviving clients below. Other identity tables stay intact.
    const targets = sql.join(
      tables.rows
        .filter((row) => !IDENTITY_TABLES.has(row.tablename))
        .map((row) => sql`public.${sql.identifier(row.tablename)}`),
      sql`, `,
    );
    // Restoring grants takes foreign-key locks on users. Block row lockers
    // such as sign-in before taking the audit lock they can also need.
    await tx.execute(sql`LOCK TABLE public.users IN EXCLUSIVE MODE NOWAIT`);
    // Acquire the final locks before the live count or any trigger changes.
    // NOWAIT aborts the reset if a submission or another operation owns a lock.
    await tx.execute(
      sql`LOCK TABLE ${targets} IN ACCESS EXCLUSIVE MODE NOWAIT`,
    );

    const live = await liveDecisionCount(tx);
    if (live > 0 && !force) {
      throw new Error(
        `refusing to reset: ${live} live decisions exist. Re-run with --force to discard them.`,
      );
    }

    for (const table of t.APPEND_ONLY_TABLES) {
      await tx.execute(
        sql`ALTER TABLE public.${sql.identifier(table)} DISABLE TRIGGER reject_truncate`,
      );
    }
    const grants = await tx.select().from(t.userClientGrants);
    // Identity audit history belongs to the retained accounts.
    const identityAudit = await tx
      .select()
      .from(t.auditEvents)
      .where(inArray(t.auditEvents.action, IDENTITY_AUDIT_ACTIONS));
    // Restrict the reset to the locked set. Trigger changes, truncation and
    // inserts roll back together on failure.
    await tx.execute(sql`TRUNCATE ${targets} RESTRICT`);
    for (const table of t.APPEND_ONLY_TABLES) {
      await tx.execute(
        sql`ALTER TABLE public.${sql.identifier(table)} ENABLE TRIGGER reject_truncate`,
      );
    }
    await writeDataset(tx, ds);
    const clientIds = new Set(ds.clients.map((c) => c.id));
    const kept = grants.filter((g) => clientIds.has(g.clientId));
    if (kept.length)
      await tx.insert(t.userClientGrants).values(kept).onConflictDoNothing();
    if (identityAudit.length)
      await tx
        .insert(t.auditEvents)
        .values(identityAudit)
        .onConflictDoNothing();
  });
}

/** Counts used by the seed summary and tests. */
export function summarise(ds: Dataset) {
  const perProblem: Record<string, number> = {};
  for (const l of ds.labels) {
    for (const c of l.expectedCheckIds)
      perProblem[c] = (perProblem[c] ?? 0) + 1;
  }
  const labelled = ds.labels.filter(
    (l) => l.expectedCheckIds.length > 0,
  ).length;
  return {
    tables: {
      clients: ds.clients.length,
      debtors: ds.debtors.length,
      ledger_entries: ds.ledgerEntries.length,
      ledger_status_events: ds.ledgerStatusEvents.length,
      credit_notes: ds.creditNotes.length,
      bank_transactions: ds.bankTransactions.length,
      receipt_allocations: ds.receiptAllocations.length,
      debtor_payments: ds.debtorPayments.length,
      batches: ds.batches.length,
      invoices: ds.invoices.length,
      fundings: ds.fundings.length,
      funding_adjustments: ds.fundingAdjustments.length,
      labels: ds.labels.length,
      watch_labels: ds.watchLabels.length,
    },
    labelledInvoices: labelled,
    labelledShare: labelled / ds.invoices.length,
    perProblem,
    cleanCases: ds.cleanCases,
    scriptedEvents: ds.scriptedEvents,
  };
}
