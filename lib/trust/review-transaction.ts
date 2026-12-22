import type { Db } from "@/lib/db/client";

export class ReviewTransactionConflict extends Error {}

/** Drizzle wraps driver failures in cause; only recognised transaction conflicts retry. */
function retryable(error: unknown): boolean {
  const seen = new Set<unknown>();
  while (error && typeof error === "object" && !seen.has(error)) {
    seen.add(error);
    const failure = error as {
      code?: string;
      constraint?: string;
      cause?: unknown;
    };
    if (failure.code === "40001" || failure.code === "40P01") return true;
    // A lock waiter can see a stale head or miss a competing submission's key.
    // Restart the whole transaction to read the committed winner.
    if (
      failure.code === "23505" &&
      [
        "decision_snapshots_prev_sha256_uq",
        "decisions_pkey",
        "decisions_idempotency_uq",
        "exposures_session_invoice_uq",
        "exposures_pkey",
        "public_demo_events_session_id_kind_id_pk",
      ].includes(failure.constraint ?? "")
    )
      return true;
    error = failure.cause;
  }
  return false;
}

/** Stable read/write snapshots; an aborted attempt publishes no partial history. */
export async function withSerializableRetry<T>(
  db: Db,
  work: (tx: Parameters<Parameters<Db["transaction"]>[0]>[0]) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.transaction(work, { isolationLevel: "serializable" });
    } catch (error) {
      if (!retryable(error)) throw error;
      if (attempt >= 2)
        throw new ReviewTransactionConflict(
          "Review changed concurrently; reload before submitting",
        );
    }
  }
}
