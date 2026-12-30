"use client";

import { useEffect, useRef, useState } from "react";

import {
  DecisionCard,
  InvoicePaper,
  PassedRun,
  RejectedRun,
  Working,
} from "@/components/landing/records";
import { money } from "@/lib/format";
import { STORY, advanceCents, overstatedCents } from "@/lib/landing/story";
import { cn } from "@/lib/utils";

const STEPS: {
  id: string;
  title: string;
  body: string;
  figure?: React.ReactNode;
}[] = [
  {
    id: "advance",
    title: `You’d pay out ${money(advanceCents)} today.`,
    body: `Invoice finance gives a business cash now for invoices its customers will pay later. This client’s rate is 80%, so that is your advance on ${STORY.invoiceNumber}.`,
  },
  {
    id: "ledger",
    title: `The client’s own ledger says ${money(STORY.ledgerCents)}.`,
    body: "That is the whole debt. You would have advanced more than the invoice is worth. Credit Desk compares every invoice with the ledger entry behind it, so this shows up while the money is still yours.",
    figure: <Working step={2} className="pl-6" />,
  },
  {
    id: "credit-note",
    title: "There is a credit note too.",
    body: `${money(STORY.creditNoteCents)}, raised on 18 October, the day before the batch was submitted. It was already in the client’s records, linked to this invoice.`,
  },
  {
    id: "decision",
    title: "Your analyst makes the call.",
    body: "Each flag opens the records behind it. The analyst puts this one on hold and writes down why. An AI has already formed its own view, and the screen keeps it hidden until the decision is saved.",
    figure: <DecisionCard />,
  },
  {
    id: "explanation",
    title: "Then the AI shows its answer.",
    body: "It explains the problem in plain words and names every record it used. An earlier run on this invoice cited records the model had never opened. Credit Desk rejected it, so it never reached the desk.",
    figure: (
      <div className="flex flex-col gap-4">
        <RejectedRun />
        <PassedRun />
      </div>
    ),
  },
];

/**
 * One invoice, followed from submission to decision. On wide screens the
 * invoice stays pinned while the text scrolls and the working builds up beside
 * it. The scene is decorative: the text states every figure in it, and narrow
 * screens show the same records inline.
 */
export function InvoiceStory({ actions }: { actions: React.ReactNode }) {
  const [step, setStep] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const parts = [...(list.current?.children ?? [])];
    // The part crossing the middle of the viewport is the current one.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) setStep(parts.indexOf(entry.target));
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    parts.forEach((part) => observer.observe(part));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="mx-auto grid max-w-7xl gap-x-10 px-5 sm:px-8 lg:grid-cols-[minmax(0,1fr)_472px] xl:grid-cols-[minmax(0,1fr)_620px]">
      <div ref={list}>
        <section className="flex flex-col justify-center pt-14 pb-10 lg:min-h-[calc(100dvh-3.5rem)] lg:pt-0 lg:pb-16">
          <h1 className="text-[clamp(3.25rem,7.4vw,6rem)] leading-[0.96] font-semibold tracking-[-0.05em]">
            This invoice looks fine.
          </h1>
          <p className="text-muted-foreground mt-7 max-w-[30rem] text-lg leading-8 sm:text-xl">
            It is overstated by {money(overstatedCents)}. Credit Desk checks
            every invoice before a finance company pays out on it, and keeps the
            proof.
          </p>
          <div className="mt-9 flex flex-wrap items-start gap-3">
            {actions}
            <a href="#advance" className="btn-secondary px-5 py-2.5 text-base">
              See how it was caught
            </a>
          </div>
          <div aria-hidden="true" className="mt-14 lg:hidden">
            <InvoicePaper marked className="mx-auto min-h-110 max-w-95" />
          </div>
        </section>
        {STEPS.map((part) => (
          <section
            key={part.id}
            id={part.id}
            className="flex flex-col justify-center py-12 lg:min-h-[92dvh]"
          >
            <h2 className="max-w-[34rem] text-[clamp(2rem,3.9vw,3.25rem)] leading-[1.06] font-semibold tracking-[-0.038em] text-balance">
              {part.title}
            </h2>
            <p className="text-muted-foreground mt-5 max-w-[32rem] text-lg leading-8">
              {part.body}
            </p>
            {part.figure ? (
              <div aria-hidden="true" className="mt-8 max-w-md lg:hidden">
                {part.figure}
              </div>
            ) : null}
          </section>
        ))}
      </div>
      <div aria-hidden="true" className="hidden lg:block">
        <div className="sticky top-14 flex h-[calc(100dvh-3.5rem)] items-center">
          <div className="story-stage relative">
            <Working
              step={step}
              className={cn(
                "top-24 left-[332px] w-[288px] pl-16",
                step === 0 && "-translate-x-[150px]",
                step === 5 && "translate-y-6 opacity-0",
              )}
            />
            <InvoicePaper
              marked={step >= 2}
              held={step >= 4}
              className={cn(
                "top-10 left-0 h-[540px] w-[380px]",
                step === 0 && "translate-x-[120px] rotate-[1.4deg]",
                step === 5 &&
                  "-translate-y-6 scale-95 opacity-35 dark:opacity-10",
              )}
            />
            <DecisionCard
              className={cn(
                "top-[400px] left-[300px] w-[320px]",
                step === 4 ? "opacity-100" : "translate-y-8 opacity-0",
              )}
            />
            <RejectedRun
              className={cn(
                "top-12 left-6 w-[440px]",
                step === 5 ? "opacity-100" : "translate-y-16 opacity-0",
              )}
            />
            <PassedRun
              className={cn(
                "top-[230px] left-[120px] w-[500px]",
                step === 5
                  ? "opacity-100 delay-150"
                  : "translate-y-24 opacity-0",
              )}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
