/**
 * The invoice an analyst should look at next: the first undecided one that a
 * check flagged, then any undecided one. Expects riskiest-first order.
 */
export function defaultInvoice<
  T extends { status: string; decision: string | null },
>(invoices: T[]): T | null {
  const undecided = invoices.filter((invoice) => invoice.decision === null);
  return (
    undecided.find((invoice) => invoice.status !== "CLEAR") ??
    undecided[0] ??
    null
  );
}
