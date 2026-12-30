import { readFileSync } from "node:fs";

import { beforeAll, describe, expect, it } from "vitest";

import { runAllBatches } from "@/lib/checks/runner";
import { createMemoryDb, type Db } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { DEMO_TODAY, HISTORY_DAYS } from "@/lib/demo";
import { addDays } from "@/lib/dates";
import { EXAMPLE_RECORDS, sealChain, sealText } from "@/lib/landing/seal";
import {
  AGENT_RUNS,
  BATCH_FINDINGS,
  BATCH_SIZE,
  FIRST_INVOICE_NUMBER,
  DEMO_INVOICE,
  STORY,
  WATCH_CLIENTS,
  WATCH_END,
  WATCH_INCIDENTS,
  WATCH_START,
  advanceCents,
  overstatedCents,
} from "@/lib/landing/story";
import { DEV_PARAMS, generate } from "@/lib/seed/generate";
import { writeDataset } from "@/lib/seed/write";
import { latestExplanation } from "@/lib/trust/review";
import { canonicalJson } from "@/lib/trust/canonical";
import { snapshotDigest } from "@/lib/trust/snapshot";
import { runWatchRange } from "@/lib/watch/runner";

let db: Db;

beforeAll(async () => {
  db = await createMemoryDb();
  await writeDataset(db, generate(DEV_PARAMS));
  await runAllBatches(db);
  await runWatchRange(db, WATCH_START, WATCH_END);
}, 60_000);

const storedRuns = () =>
  JSON.parse(readFileSync("eval/agent-runs.json", "utf8")) as {
    runs: (typeof t.agentRuns.$inferSelect)[];
    explanations: (typeof t.explanations.$inferSelect)[];
  };

const byId = <T extends { id: string }>(rows: T[], id: string) =>
  rows.find((row) => row.id === id)!;

describe("public page figures", () => {
  it("quotes the invoice, ledger entry and credit note as recorded", async () => {
    const invoice = byId(await db.select().from(t.invoices), STORY.invoiceId);
    const ledger = byId(
      await db.select().from(t.ledgerEntries),
      STORY.ledgerId,
    );
    const note = byId(
      await db.select().from(t.creditNotes),
      STORY.creditNoteId,
    );
    const batch = byId(await db.select().from(t.batches), STORY.batchId);
    const client = byId(await db.select().from(t.clients), invoice.clientId);
    const debtor = byId(await db.select().from(t.debtors), invoice.debtorId);
    expect(invoice).toMatchObject({
      batchId: STORY.batchId,
      invoiceNumber: STORY.invoiceNumber,
      amountCents: STORY.amountCents,
      issueDate: STORY.issueDate,
      dueDate: STORY.dueDate,
      description: STORY.description,
    });
    expect(ledger).toMatchObject({
      invoiceNumber: STORY.invoiceNumber,
      amountCents: STORY.ledgerCents,
    });
    expect(note).toMatchObject({
      ledgerEntryId: STORY.ledgerId,
      amountCents: STORY.creditNoteCents,
      date: STORY.creditNoteDate,
    });
    // The second example record quotes this entry.
    expect(
      byId(await db.select().from(t.ledgerEntries), "led_0711"),
    ).toMatchObject({ invoiceNumber: "INV-40229", amountCents: 487_702 });
    expect(batch.submittedDate).toBe(STORY.submittedDate);
    expect(client).toMatchObject({
      name: STORY.client,
      advanceRateBps: STORY.advanceRateBps,
    });
    expect(debtor.name).toBe(STORY.debtor);
  });

  it("opens the demo on an undecided invoice with a usable AI answer the page does not show", async () => {
    const invoice = byId(await db.select().from(t.invoices), DEMO_INVOICE.id);
    expect(invoice).toMatchObject({
      invoiceNumber: DEMO_INVOICE.number,
      batchId: DEMO_INVOICE.batchId,
    });
    expect(
      byId(await db.select().from(t.batches), DEMO_INVOICE.batchId).status,
    ).toBe("PENDING");
    const findings = (await db.select().from(t.findings)).filter(
      (finding) => finding.invoiceId === DEMO_INVOICE.id,
    );
    expect(findings.map((finding) => finding.checkId)).toEqual(["NEW_DEBTOR"]);
    expect(findings[0]!.details).toMatchObject({
      daysKnown: DEMO_INVOICE.debtorDaysKnown,
      hasPaymentHistory: false,
    });

    const { runs, explanations } = storedRuns();
    await db
      .insert(t.agentRuns)
      .values(
        runs.map((run) => ({ ...run, createdAt: new Date(run.createdAt) })),
      );
    await db.insert(t.explanations).values(explanations);
    for (const id of [DEMO_INVOICE.id, STORY.invoiceId])
      expect(
        (await latestExplanation(db, id))?.explanation.validationStatus,
        id,
      ).toBe("PASSED");
    expect(JSON.stringify(AGENT_RUNS)).not.toContain(DEMO_INVOICE.id);
  });

  it("supports the claim that the advance exceeds the whole debt", () => {
    expect(overstatedCents).toBe(97_606);
    expect(advanceCents).toBe(338_368);
    expect(advanceCents).toBeGreaterThan(STORY.ledgerCents);
  });

  it("shows exactly the checks that fired in the batch", async () => {
    const invoices = (await db.select().from(t.invoices)).filter(
      (row) => row.batchId === STORY.batchId,
    );
    expect(invoices).toHaveLength(BATCH_SIZE);
    const fired = (await db.select().from(t.findings))
      .flatMap((finding) => {
        const invoice = invoices.find((row) => row.id === finding.invoiceId);
        return invoice
          ? [
              {
                check: finding.checkId,
                position:
                  Number(invoice.invoiceNumber.slice(4)) - FIRST_INVOICE_NUMBER,
                severity: finding.severity,
              },
            ]
          : [];
      })
      .map((row) => JSON.stringify(row))
      .sort();
    expect(BATCH_FINDINGS.map((row) => JSON.stringify(row)).sort()).toEqual(
      fired,
    );
  });

  it("plots every incident in the watch history and no others", async () => {
    expect(WATCH_END).toBe(DEMO_TODAY);
    expect(WATCH_START).toBe(addDays(DEMO_TODAY, -HISTORY_DAYS));
    const clients = await db.select().from(t.clients);
    const debtors = await db.select().from(t.debtors);
    const recorded = (await db.select().from(t.incidents)).map((row) => ({
      date: row.firstDetectedDate,
      client: WATCH_CLIENTS.indexOf(
        byId(clients, row.clientId).name as (typeof WATCH_CLIENTS)[number],
      ),
      rule: row.ruleId,
      severity: row.severity,
      debtor: debtors.find((d) => d.id === row.debtorId)?.name,
    }));
    const sort = (rows: unknown[]) =>
      rows.map((row) => JSON.stringify(row)).sort();
    expect(sort(WATCH_INCIDENTS)).toEqual(sort(recorded));
  });

  it("quotes stored agent runs word for word", () => {
    const { explanations } = storedRuns();
    const rejected = byId(explanations, AGENT_RUNS.rejected.explanationId);
    expect(rejected.validationStatus).toBe("FAILED");
    expect(rejected.validationErrors).toContain(AGENT_RUNS.rejected.error);
    expect(rejected.claims.map((c) => c.text)).toContain(
      AGENT_RUNS.rejected.claim,
    );
    const passed = byId(explanations, AGENT_RUNS.passed.explanationId);
    expect(passed.validationStatus).toBe("PASSED");
    expect(passed.summary).toBe(AGENT_RUNS.passed.summary);
    for (const id of AGENT_RUNS.passed.cites)
      expect(passed.citedEvidenceIds).toContain(id);
  });
});

describe("tamper demonstration", () => {
  it("uses the product's own checksum formula", async () => {
    let previous: string | null = null;
    const expected = EXAMPLE_RECORDS.map((record) => {
      expect(sealText(previous ?? "", record)).toBe(
        `v5\n${previous ?? ""}\n${canonicalJson(record)}`,
      );
      previous = snapshotDigest(previous, canonicalJson(record), 5);
      return previous;
    });
    expect(await sealChain(EXAMPLE_RECORDS)).toEqual(expected);
  });

  it("breaks the changed record and every record after it", async () => {
    const before = await sealChain(EXAMPLE_RECORDS);
    const after = await sealChain(
      EXAMPLE_RECORDS.map((record, i) =>
        i === 1 ? { ...record, reason: `${record.reason}.` } : record,
      ),
    );
    expect(after.map((sum, i) => sum === before[i])).toEqual([
      true,
      false,
      false,
    ]);
  });
});
