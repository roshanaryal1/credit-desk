import type { CheckId } from "@/lib/checks/types";
import type { WatchRuleId } from "@/lib/watch/config";

/**
 * The real records the public page is built from: one invoice, the batch it
 * arrived in, and the incidents found on the funded book. They are copied here
 * so the page stays static. tests/landing/story.test.ts regenerates the book
 * and fails if any figure on the page stops matching it.
 */
export const STORY = {
  invoiceId: "inv_0223",
  batchId: "bat_0008",
  invoiceNumber: "INV-40223",
  client: "Northgate Workforce Partners Ltd",
  debtor: "Bellbird Hospitality Ltd",
  description: "Project milestone",
  issueDate: "2026-10-16",
  dueDate: "2026-10-30",
  submittedDate: "2026-10-19",
  amountCents: 422_961,
  advanceRateBps: 8_000,
  ledgerId: "led_0705",
  ledgerCents: 325_355,
  creditNoteId: "cn_0001",
  creditNoteCents: 25_378,
  creditNoteDate: "2026-10-18",
} as const;

export const overstatedCents = STORY.amountCents - STORY.ledgerCents;
export const advanceCents = Math.floor(
  (STORY.amountCents * STORY.advanceRateBps) / 10_000,
);

/**
 * Where the demo opens. The page shows the AI's answer for the story invoice,
 * so a decision on that one would not be independent. The demo opens on another
 * undecided invoice, whose stored answer still passes the validator and is not
 * shown on the page.
 */
export const DEMO_INVOICE = {
  id: "inv_0196",
  batchId: "bat_0007",
  number: "INV-30196",
  debtorDaysKnown: 23,
} as const;
export const DEMO_PATH = `/batches/${DEMO_INVOICE.batchId}?invoice=${DEMO_INVOICE.id}`;

/** Stored agent runs for the invoice (eval/agent-runs.json). */
export const AGENT_RUNS = {
  rejected: {
    explanationId: "exp_run_inv_0223_3",
    claim:
      "The ledger records a $3,253.55 amount for inv_0223, whereas the submitted amount is $4,229.61, indicating a ledger mismatch.",
    error: "cited id led_0705 was not returned by a tool in this run",
  },
  passed: {
    explanationId: "exp_run_inv_0223_4",
    summary:
      "Invoice amount $4,229.61 exceeds ledger $3,253.55, and credit note of $253.78 does not reconcile the discrepancy.",
    cites: ["inv_0223", "led_0705", "cn_0001"],
  },
} as const;

export const BATCH_SIZE = 32;
export const FIRST_INVOICE_NUMBER = 40_219;

/** Every check that fired in the batch, by invoice position. */
export const BATCH_FINDINGS: {
  check: CheckId;
  position: number;
  severity: "HIGH" | "MEDIUM";
}[] = [
  { check: "SLOW_PAYER", position: 3, severity: "MEDIUM" },
  { check: "LEDGER_MISMATCH", position: 4, severity: "HIGH" },
  { check: "CREDIT_NOTE", position: 4, severity: "MEDIUM" },
  { check: "LEDGER_MISMATCH", position: 10, severity: "HIGH" },
  { check: "SLOW_PAYER", position: 18, severity: "MEDIUM" },
];

export const WATCH_START = "2026-07-22";
export const WATCH_END = "2026-10-20";

export const WATCH_CLIENTS = [
  "Tidewater Linehaul Ltd",
  "Brackenridge Trade Supplies Ltd",
  "Copperleaf Fabrication Ltd",
  "Northgate Workforce Partners Ltd",
] as const;

export interface StoryIncident {
  date: string;
  /** Index into WATCH_CLIENTS. */
  client: number;
  rule: WatchRuleId;
  severity: "HIGH" | "MEDIUM";
  debtor: string;
}

const incident = (
  date: string,
  client: number,
  rule: WatchRuleId,
  severity: "HIGH" | "MEDIUM",
  debtor: string,
): StoryIncident => ({ date, client, rule, severity, debtor });

/** Oldest first. */
export const WATCH_INCIDENTS: StoryIncident[] = [
  incident(
    "2026-07-23",
    0,
    "PAYMENT_DRIFT",
    "MEDIUM",
    "Cobaltine Logistics Ltd",
  ),
  incident(
    "2026-08-12",
    0,
    "CONCENTRATION_CREEP",
    "MEDIUM",
    "Driftwood Motors Ltd",
  ),
  incident(
    "2026-08-22",
    1,
    "CONCENTRATION_CREEP",
    "MEDIUM",
    "Ironsand Engineering Ltd",
  ),
  incident(
    "2026-08-23",
    0,
    "CONCENTRATION_CREEP",
    "MEDIUM",
    "Bellbird Hospitality Ltd",
  ),
  incident(
    "2026-08-23",
    1,
    "CONCENTRATION_CREEP",
    "MEDIUM",
    "Nettlebank Motors Ltd",
  ),
  incident(
    "2026-08-27",
    3,
    "CONCENTRATION_CREEP",
    "MEDIUM",
    "Quarryside Agritech Ltd",
  ),
  incident(
    "2026-08-29",
    0,
    "OVERDUE_FUNDED",
    "HIGH",
    "Bellbird Hospitality Ltd",
  ),
  incident(
    "2026-09-03",
    1,
    "PAYMENT_DRIFT",
    "MEDIUM",
    "Moonraker Logistics Ltd",
  ),
  incident("2026-09-04", 1, "PAYMENT_DRIFT", "MEDIUM", "Juniper Interiors Ltd"),
  incident(
    "2026-09-04",
    2,
    "CONCENTRATION_CREEP",
    "MEDIUM",
    "Nettlebank Motors Ltd",
  ),
  incident(
    "2026-09-07",
    2,
    "CONCENTRATION_CREEP",
    "MEDIUM",
    "Kestrel Retail Ltd",
  ),
  incident(
    "2026-09-11",
    2,
    "CONCENTRATION_CREEP",
    "MEDIUM",
    "Quarryside Agritech Ltd",
  ),
  incident(
    "2026-09-15",
    3,
    "CONCENTRATION_CREEP",
    "MEDIUM",
    "Bellbird Hospitality Ltd",
  ),
  incident("2026-09-17", 0, "OVERDUE_FUNDED", "HIGH", "Driftwood Motors Ltd"),
  incident(
    "2026-09-22",
    3,
    "PAYMENT_DRIFT",
    "MEDIUM",
    "Quarryside Agritech Ltd",
  ),
  incident("2026-09-24", 1, "OVERDUE_FUNDED", "HIGH", "Kestrel Retail Ltd"),
  incident(
    "2026-09-27",
    0,
    "CONCENTRATION_CREEP",
    "MEDIUM",
    "Amberlight Retail Ltd",
  ),
  incident("2026-09-28", 1, "PAYMENT_DRIFT", "MEDIUM", "Kestrel Retail Ltd"),
  incident(
    "2026-10-01",
    1,
    "PAYMENT_DRIFT",
    "MEDIUM",
    "Lowland Hospitality Ltd",
  ),
  incident(
    "2026-10-08",
    1,
    "CONCENTRATION_CREEP",
    "MEDIUM",
    "Fernvale Health Ltd",
  ),
  incident(
    "2026-10-08",
    1,
    "FUNDED_CREDIT_NOTE",
    "HIGH",
    "Ironsand Engineering Ltd",
  ),
];
