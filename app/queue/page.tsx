import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { SeverityChip } from "@/components/chips";
import { Loading, PageHeader } from "@/components/page";
import { Segmented } from "@/components/segmented";
import { DEMO_TODAY } from "@/lib/demo";
import { businessDate, money } from "@/lib/format";
import { listBatches } from "@/lib/queries/book";
import { incidentsAsOf } from "@/lib/queries/watch";
import { workItems } from "@/lib/queue/work-items";

export const metadata = { title: "Review queue" };

export default function QueuePage({ searchParams }: PageProps<"/queue">) {
  return (
    <>
      <PageHeader
        title="Review queue"
        description="Unreviewed batches and unresolved exceptions, most urgent first."
      >
        <div className="flex flex-wrap gap-2 self-start sm:self-auto">
          <Link href="/queue/cases" className="btn-secondary">
            Case workboard
          </Link>
          <Link href="/queue/sla" className="btn-secondary">
            Due dates
          </Link>
        </div>
      </PageHeader>
      <Suspense fallback={<Loading label="Building review queue..." />}>
        <QueueData searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function QueueData({
  searchParams,
}: {
  searchParams: PageProps<"/queue">["searchParams"];
}) {
  await connection();
  const sp = await searchParams;
  const requested = sp.type;
  const type =
    requested === "invoice" || requested === "risk" ? requested : "all";
  const [batches, incidents] = await Promise.all([
    listBatches(),
    incidentsAsOf(DEMO_TODAY),
  ]);
  const all = workItems(batches, incidents, DEMO_TODAY);
  const showing = all.filter(
    (item) =>
      type === "all" ||
      (type === "invoice"
        ? item.kind === "INVOICE_BATCH"
        : item.kind === "RISK_INCIDENT"),
  );
  return (
    <div className="settle flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Queue filter"
          items={[
            { key: "all", label: "All work" },
            { key: "invoice", label: "Invoice review" },
            { key: "risk", label: "Risk exceptions" },
          ].map((view) => ({
            href: view.key === "all" ? "/queue" : `/queue?type=${view.key}`,
            label: view.label,
            current: view.key === type,
          }))}
        />
        <p className="text-muted-foreground num text-sm">
          {showing.length} of {all.length} items
        </p>
      </div>
      <section aria-label="Review items" className="surface overflow-hidden">
        {showing.length === 0 ? (
          <p className="text-muted-foreground p-12 text-center text-sm">
            No matching work at this date.
          </p>
        ) : (
          <ul className="divide-y">
            {showing.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  className="hover:bg-muted/60 focus-visible:ring-ring group grid gap-3 px-5 py-4 transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset md:grid-cols-[6rem_minmax(0,1fr)_auto_1rem] md:items-center"
                >
                  <span>
                    <SeverityChip severity={item.severity} />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-medium">{item.clientName}</span>
                    <span className="text-muted-foreground mt-0.5 block text-sm first-letter:uppercase">
                      {item.description}
                    </span>
                  </span>
                  <span className="text-sm md:text-right">
                    {item.amountCents !== null ? (
                      <span className="num block font-medium">
                        {money(item.amountCents)}
                      </span>
                    ) : null}
                    <span className="text-muted-foreground block">
                      {item.kind === "INVOICE_BATCH" ? "Submitted" : "Since"}{" "}
                      {businessDate(item.date)}
                    </span>
                  </span>
                  <ChevronRight
                    size={16}
                    aria-hidden="true"
                    className="text-muted-foreground hidden transition-transform group-hover:translate-x-0.5 md:block"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-muted-foreground text-xs">
        A triage view. Items are not assigned to a person and carry no service
        level.
      </p>
    </div>
  );
}
