import { describe, expect, it } from "vitest";

import { defaultInvoice } from "@/lib/queue/default-invoice";

const inv = (id: string, status: string, decision: string | null = null) => ({
  id,
  status,
  decision,
});

describe("next invoice to review", () => {
  it("skips decided invoices and prefers flagged ones", () => {
    expect(
      defaultInvoice([
        inv("a", "HIGH_RISK", "HOLD"),
        inv("b", "CLEAR"),
        inv("c", "FLAGGED"),
      ])?.id,
    ).toBe("c");
  });

  it("falls back to an undecided clear invoice", () => {
    expect(
      defaultInvoice([inv("a", "FLAGGED", "HOLD"), inv("b", "CLEAR")])?.id,
    ).toBe("b");
  });

  it("suggests nothing once every invoice is decided", () => {
    expect(defaultInvoice([inv("a", "CLEAR", "APPROVE")])).toBeNull();
    expect(defaultInvoice([])).toBeNull();
  });
});
