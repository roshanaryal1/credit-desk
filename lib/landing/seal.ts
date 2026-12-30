/** A short decision record for the public page's tamper demonstration. */
export interface SealedRecord {
  decision: string;
  invoice: string;
  reason: string;
}

/**
 * The text a record's checksum covers: the previous checksum, then the record
 * as canonical JSON. This is the same framing as snapshotDigest in
 * lib/trust/snapshot.ts, without its server-only hashing import; a test keeps
 * the two equal.
 */
export function sealText(previous: string, record: SealedRecord): string {
  const { decision, invoice, reason } = record;
  return `v5\n${previous}\n${JSON.stringify({ decision, invoice, reason })}`;
}

/** Checksums for a chain of records, in the browser or on the server. */
export async function sealChain(records: SealedRecord[]): Promise<string[]> {
  const out: string[] = [];
  for (const record of records) {
    const bytes = new TextEncoder().encode(sealText(out.at(-1) ?? "", record));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    out.push(
      Array.from(new Uint8Array(digest), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join(""),
    );
  }
  return out;
}

export const EXAMPLE_RECORDS: SealedRecord[] = [
  {
    invoice: "INV-40223",
    decision: "Hold",
    reason: "Ledger shows $3,253.55. Asked client.",
  },
  {
    invoice: "INV-40229",
    decision: "Hold",
    reason: "Ledger shows $4,877.02. Asked client.",
  },
  {
    invoice: "INV-40219",
    decision: "Approve",
    reason: "No checks fired.",
  },
];
