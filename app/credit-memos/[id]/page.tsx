import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { BackLink } from "@/components/back-link";
import { PageHeader, Loading } from "@/components/page";
import { draftMemoFromSyntheticClient } from "@/lib/credit/memo-demo";
import { clientEvidenceRequirements } from "@/lib/credit/evidence-checklist";
import { getDb } from "@/lib/db/client";
import { DEMO_TODAY } from "@/lib/demo";
import { businessDate } from "@/lib/format";
import { listClients } from "@/lib/queries/book";

export default function CreditMemoDetail({
  params,
}: PageProps<"/credit-memos/[id]">) {
  return (
    <Suspense
      fallback={<Loading label="Preparing evidence-bounded draft..." />}
    >
      <MemoReview params={params} />
    </Suspense>
  );
}

async function MemoReview({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const client = (await listClients()).find((c) => c.id === id);
  if (!client) notFound();
  const memo = draftMemoFromSyntheticClient(client);
  const checklist = await clientEvidenceRequirements(
    await getDb(),
    id,
    DEMO_TODAY,
  );
  return (
    <div className="space-y-7">
      <div>
        <BackLink href="/credit-memos">Credit assessment drafts</BackLink>
      </div>
      <div className="flex flex-wrap gap-2 print:hidden">
        <a
          href={`/credit-memos/${encodeURIComponent(id)}/export`}
          download
          className="btn-secondary"
        >
          Download evidence-bound draft (.md)
        </a>
        <p className="text-muted-foreground self-center text-xs">
          Unsigned, with mandatory missing-evidence checklist.
        </p>
      </div>
      <PageHeader
        title="Credit assessment"
        description="Source-backed draft · Analyst verification required before any recommendation"
      />
      <article
        aria-label={memo.title}
        className="surface mx-auto w-full max-w-4xl px-5 py-7 sm:px-10 sm:py-9"
      >
        <header className="border-border border-b pb-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-primary text-xs font-medium">
                Credit Desk / Credit memorandum
              </p>
              <h2 className="mt-4 text-[1.75rem] leading-9 font-semibold tracking-[-0.025em]">
                {client.name}
              </h2>
              <p className="text-muted-foreground mt-2 text-xs">
                Business date: {businessDate(memo.asOfDate)} · NZD
              </p>
            </div>
            <div className="notice text-status-flagged px-3 py-2 text-xs font-semibold">
              Draft, not approved
            </div>
          </div>
        </header>

        <div className="divide-border divide-y">
          {memo.sections.map((section, index) => (
            <section className="py-6" key={section.title}>
              <p className="text-primary mb-2 text-xs font-medium">
                {String(index + 1).padStart(2, "0")} / Review
              </p>
              <h3 className="text-base font-semibold">{section.title}</h3>
              <ul className="mt-4 space-y-3">
                {section.statements.map((statement) => (
                  <li className="text-sm leading-relaxed" key={statement.text}>
                    {statement.text}
                    {statement.evidenceIds.length > 0 && (
                      <span className="text-muted-foreground ml-2 text-xs">
                        [{statement.evidenceIds.join(", ")}]
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <section
          aria-labelledby="missing-heading"
          className="border-border bg-muted/40 rounded-lg border p-5"
        >
          <h3 id="missing-heading" className="text-sm font-semibold">
            Required evidence before an analyst recommendation
          </h3>
          <ul className="text-muted-foreground mt-3 list-inside list-disc space-y-2 text-sm">
            {memo.missingItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="checklist-heading" className="mt-7">
          <h3 id="checklist-heading" className="text-sm font-semibold">
            Structured case evidence
          </h3>
          <p className="text-muted-foreground mt-2 text-xs">
            Case-linked metadata only. No real documents or authenticated
            checker sign-off.
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            {checklist.map((item) => (
              <li className="border-border rounded-lg border p-3" key={item.id}>
                <strong>{item.label}</strong>
                <span className="text-muted-foreground block text-xs">
                  {item.state} · {item.dueState} · due{" "}
                  {item.dueDate ? businessDate(item.dueDate) : "not set"}
                  {" · "}
                  {item.id}
                </span>
                {item.sourceHref ? (
                  <Link
                    href={item.sourceHref}
                    className="text-primary mt-2 inline-block text-xs underline underline-offset-4"
                  >
                    Open submitted invoice
                  </Link>
                ) : null}
              </li>
            ))}
            {checklist.length === 0 && (
              <li className="text-muted-foreground">
                No case-linked synthetic requirements recorded. This does not
                certify completeness.
              </li>
            )}
          </ul>
        </section>
        <section aria-labelledby="sources-heading" className="mt-7">
          <h3 id="sources-heading" className="text-sm font-semibold">
            Evidence register
          </h3>
          <div
            role="region"
            aria-labelledby="sources-heading"
            tabIndex={0}
            className="surface focus-visible:ring-ring mt-3 overflow-x-auto focus-visible:ring-2 focus-visible:outline-none"
          >
            <table className="w-full min-w-[420px] text-left text-xs">
              <caption className="sr-only">
                Evidence IDs and data sources supporting draft financial
                statements
              </caption>
              <thead className="bg-muted/40 text-muted-foreground border-b">
                <tr>
                  <th scope="col" className="px-3 py-3 font-medium">
                    Reference
                  </th>
                  <th scope="col" className="px-3 py-3 font-medium">
                    Source
                  </th>
                  <th scope="col" className="px-3 py-3 font-medium">
                    As of
                  </th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {memo.evidenceIndex.map((item) => (
                  <tr key={item.id}>
                    <th scope="row" className="px-3 py-3 font-medium">
                      {item.id}
                    </th>
                    <td className="px-3 py-3">{item.sourceLabel}</td>
                    <td className="num px-3 py-3">
                      {businessDate(item.asOfDate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <footer className="border-border text-muted-foreground mt-8 border-t pt-5 text-xs leading-relaxed">
          Synthetic-data demonstration, version {memo.version}. No verified bank
          feed, external credit approval, legal commitment, lender sign-off, or
          permission to release funds is implied. Signed off by: none.
        </footer>
      </article>
    </div>
  );
}
