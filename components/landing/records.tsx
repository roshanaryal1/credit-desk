import { Check, X } from "lucide-react";

import { Chip } from "@/components/chips";
import { businessDate, money } from "@/lib/format";
import {
  AGENT_RUNS,
  STORY,
  advanceCents,
  overstatedCents,
} from "@/lib/landing/story";
import { cn } from "@/lib/utils";

/** The invoice as the lender receives it. */
export function InvoicePaper({
  marked = false,
  held = false,
  className,
}: {
  marked?: boolean;
  held?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("paper relative flex flex-col p-8 text-sm", className)}>
      <div className="flex items-start justify-between gap-6">
        <p className="max-w-40 leading-5 font-semibold">{STORY.client}</p>
        <p className="text-2xl font-medium tracking-[-0.02em]">Invoice</p>
      </div>
      <dl className="mt-9 grid grid-cols-2 gap-x-6 gap-y-4 leading-5">
        <Field label="Bill to">{STORY.debtor}</Field>
        <Field label="Invoice number">{STORY.invoiceNumber}</Field>
        <Field label="Issued">{businessDate(STORY.issueDate)}</Field>
        <Field label="Due">{businessDate(STORY.dueDate)}</Field>
      </dl>
      <div className="mt-9 flex justify-between gap-4 border-t border-(--paper-rule) pt-3">
        <span>{STORY.description}</span>
        <span className="num">{money(STORY.amountCents)}</span>
      </div>
      <div className="mt-auto flex items-baseline justify-between gap-4 pt-10">
        <span className="font-medium">Amount due</span>
        <span
          data-on={marked}
          className="marker num px-1 text-[1.75rem] leading-9 font-semibold tracking-[-0.03em]"
        >
          {money(STORY.amountCents)}
        </span>
      </div>
      <div className="paper-total mt-1.5" />
      <span
        className={cn(
          "absolute top-[54%] left-8 rounded-md border-[3px] border-[#a04a00] px-4 py-1.5 text-3xl font-bold tracking-[-0.02em] text-[#a04a00] transition duration-300 ease-out",
          held ? "-rotate-8 opacity-100" : "scale-140 -rotate-3 opacity-0",
        )}
      >
        On hold
      </span>
    </div>
  );
}

function Field({ label, children }: { label: string; children: string }) {
  return (
    <div>
      <dt className="paper-muted text-xs">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

/** The working beside the invoice. Rows appear as the story reaches them. */
export function Working({
  step,
  className,
}: {
  step: number;
  className?: string;
}) {
  return (
    <div className={cn("paper py-5 pr-6 text-sm", className)}>
      <Row on={step >= 0} label="Invoice" value={STORY.amountCents} />
      <Row on={step >= 1} label="Advance at 80%" value={advanceCents} strong />
      <Row
        on={step >= 2}
        label="Client’s ledger"
        value={STORY.ledgerCents}
        ruled
      />
      <Row
        on={step >= 2}
        label="Overstated by"
        value={overstatedCents}
        strong
        alarm
      />
      <Row
        on={step >= 3}
        label="Credit note, 18 Oct"
        value={STORY.creditNoteCents}
        ruled
      />
    </div>
  );
}

function Row({
  on,
  label,
  value,
  strong = false,
  alarm = false,
  ruled = false,
}: {
  on: boolean;
  label: string;
  value: number;
  strong?: boolean;
  alarm?: boolean;
  ruled?: boolean;
}) {
  return (
    <div className="tape-row" data-on={on}>
      <div>
        <div
          className={cn(
            "flex items-baseline justify-between gap-3 py-2",
            ruled && "mt-2 border-t border-(--paper-rule) pt-4",
          )}
        >
          <span className={alarm ? "text-[#b3231a]" : "paper-muted"}>
            {label}
          </span>
          <span
            className={cn(
              "num text-base",
              strong && "font-semibold",
              alarm && "text-[#b3231a]",
            )}
          >
            {money(value)}
          </span>
        </div>
      </div>
    </div>
  );
}

/** The analyst's decision, as the product records it. */
export function DecisionCard({ className }: { className?: string }) {
  return (
    <div className={cn("surface p-5 text-sm shadow-xl", className)}>
      <p className="font-medium">Your decision</p>
      <div className="bg-muted mt-3 grid grid-cols-3 gap-0.5 rounded-xl p-1 text-center font-medium">
        {["Approve", "Hold", "Reject"].map((choice) => (
          <span
            key={choice}
            className={cn(
              "rounded-lg py-1.5",
              choice === "Hold"
                ? "bg-card dark:bg-input shadow-sm"
                : "text-muted-foreground",
            )}
          >
            {choice}
          </span>
        ))}
      </div>
      <p className="border-input mt-3 rounded-[0.625rem] border px-3 py-2 leading-5">
        Ledger shows {money(STORY.ledgerCents)}. Asked client.
      </p>
    </div>
  );
}

export function RejectedRun({ className }: { className?: string }) {
  return (
    <div className={cn("surface p-5 text-sm shadow-xl", className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="font-medium">Earlier AI explanation</p>
        <Chip tone="high">Rejected</Chip>
      </div>
      <p className="text-muted-foreground mt-2.5 leading-6 line-through decoration-1">
        {AGENT_RUNS.rejected.claim}
      </p>
      <p className="mt-3 flex items-start gap-2">
        <X
          size={16}
          aria-hidden="true"
          className="text-destructive mt-0.5 shrink-0"
        />
        Cites ledger entry {STORY.ledgerId}, which that run never opened.
      </p>
    </div>
  );
}

export function PassedRun({ className }: { className?: string }) {
  return (
    <div className={cn("surface p-6 text-sm shadow-xl", className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="font-medium">AI explanation</p>
        <Chip tone="clear">Accepted</Chip>
      </div>
      <p className="mt-3 text-base leading-7">{AGENT_RUNS.passed.summary}</p>
      <ul className="text-muted-foreground mt-4 flex flex-col gap-2 border-t pt-4">
        {["Submitted invoice", "Ledger entry", "Credit note"].map(
          (label, i) => (
            <li key={label} className="flex items-center gap-2.5">
              <Check
                size={16}
                aria-hidden="true"
                className="text-status-clear shrink-0"
              />
              {label}
              <span className="ml-auto">{AGENT_RUNS.passed.cites[i]}</span>
            </li>
          ),
        )}
      </ul>
      <p className="mt-4 border-t pt-4">
        Recommends asking the client for more information. The analyst chose
        Hold, so the two agree.
      </p>
    </div>
  );
}
