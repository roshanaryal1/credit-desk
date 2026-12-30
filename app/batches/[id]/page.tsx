import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { DecisionChip, StatusChip } from "@/components/chips";
import { InvoiceKeys, PinInvoice } from "@/components/invoice-keys";
import { InvoicePanel } from "@/components/invoice-panel";
import { Loading, PageHeader, PanelLoading, Section } from "@/components/page";
import { canPerformDemoWrite } from "@/lib/demo-session";
import { bpsToPercent, businessDate, money } from "@/lib/format";
import { getBatch } from "@/lib/queries/book";
import { defaultInvoice } from "@/lib/queue/default-invoice";
import { currentAnalyst } from "@/lib/session";
import { cn } from "@/lib/utils";

export const metadata = { title: "Batch review" };

export default async function BatchPage({
  params,
  searchParams,
}: PageProps<"/batches/[id]">) {
  return (
    <Suspense fallback={<Loading label="Loading batch..." />}>
      <BatchData params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function BatchData({ params, searchParams }: PageProps<"/batches/[id]">) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;
  const requested = typeof sp.invoice === "string" ? sp.invoice : null;
  const data = await getBatch(id);
  if (!data) notFound();
  const { batch, client, invoices, summary, concentration } = data;

  // Shadow mode sends no agent output before a decision, so opening an
  // undecided invoice here records no exposure. In every other case the viewer
  // has to choose the invoice, because showing it is itself an audited event.
  const analyst = await currentAnalyst();
  const mayOpen = analyst.mode === "SHADOW" && (await canPerformDemoWrite());
  const suggested = defaultInvoice(invoices);
  const selected = requested ?? (mayOpen ? (suggested?.id ?? null) : null);

  const href = (invoiceId: string) =>
    `/batches/${batch.id}?invoice=${invoiceId}`;
  const position = invoices.findIndex((i) => i.id === selected);
  const previous = invoices[position - 1]?.id;
  const next = position === -1 ? suggested?.id : invoices[position + 1]?.id;
  const decided = invoices.filter((i) => i.decision).length;
  const attention = invoices.filter((i) => i.status !== "CLEAR").length;

  return (
    <div className="settle flex flex-col gap-8">
      {selected && !requested ? <PinInvoice href={href(selected)} /> : null}
      <PageHeader
        title={client.name}
        description={`Batch ${batch.id}, submitted ${businessDate(batch.submittedDate)}. Advance rate ${bpsToPercent(client.advanceRateBps)}.`}
      >
        <Link href="/batches" className="btn-secondary self-start sm:self-auto">
          <ChevronLeft size={16} aria-hidden="true" />
          All batches
        </Link>
      </PageHeader>

      <dl className="surface grid grid-cols-2 lg:grid-cols-4">
        <Figure
          label="Face value"
          value={money(summary.faceCents)}
          note={`${invoices.length} invoices`}
        />
        <Figure
          label="Flagged value"
          value={money(summary.flaggedCents)}
          note={`${attention} invoices need a look`}
        />
        <Figure
          label="Clear invoices at advance rate"
          value={money(summary.potentialFundableCents)}
          note="If every clear invoice is approved"
        />
        <Figure
          label="Fundable now"
          value={money(summary.fundableCents)}
          note={`${summary.approvedCount} approved, capped at ${money(summary.headroomCents)} headroom`}
        />
      </dl>

      <InvoiceKeys
        selected={selected}
        previous={previous ? href(previous) : null}
        next={next ? href(next) : null}
      >
        <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
          <Section
            title="Invoices"
            description={`${decided} of ${invoices.length} decided. Riskiest first.`}
            action={
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground hidden text-xs lg:inline">
                  <kbd className="font-sans">K</kbd> and{" "}
                  <kbd className="font-sans">J</kbd> to move
                </span>
                <Step
                  href={previous && href(previous)}
                  label="Previous invoice"
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                </Step>
                <Step href={next && href(next)} label="Next invoice">
                  <ChevronRight size={16} aria-hidden="true" />
                </Step>
              </div>
            }
          >
            <div
              role="region"
              aria-label="Batch invoices"
              tabIndex={0}
              className="surface overflow-x-auto focus-visible:ring-2"
            >
              <table className="w-full text-sm">
                <caption className="sr-only">Invoices in this batch</caption>
                <thead className="text-muted-foreground border-b text-left">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-medium">
                      Invoice
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-medium">
                      Debtor
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-medium">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-medium">
                      Decision
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-2.5 text-right font-medium"
                    >
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {invoices.map((inv) => (
                    <tr
                      key={inv.id}
                      className={cn(
                        "relative",
                        inv.id === selected ? "bg-accent" : "hover:bg-muted/60",
                      )}
                    >
                      <td className="px-4 py-2.5">
                        <Link
                          href={href(inv.id)}
                          scroll={false}
                          aria-current={
                            inv.id === selected ? "true" : undefined
                          }
                          className="focus-visible:after:ring-ring font-medium whitespace-nowrap outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset"
                        >
                          {inv.invoiceNumber}
                        </Link>
                      </td>
                      <td className="max-w-48 truncate px-4 py-2.5">
                        {inv.debtorName}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusChip status={inv.status} />
                      </td>
                      <td className="px-4 py-2.5">
                        {inv.decision ? (
                          <DecisionChip decision={inv.decision} />
                        ) : (
                          <span className="text-muted-foreground">Open</span>
                        )}
                      </td>
                      <td className="num px-4 py-2.5 text-right">
                        {money(inv.amountCents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
          {selected ? (
            <Suspense
              key={selected}
              fallback={<PanelLoading label="Loading invoice..." />}
            >
              <InvoicePanel invoiceId={selected} batchId={batch.id} />
            </Suspense>
          ) : suggested ? (
            <aside
              aria-label="Next up"
              className="surface order-first flex flex-col gap-4 self-start p-5 xl:sticky xl:top-20 xl:order-none"
            >
              <div>
                <h2 className="text-lg font-semibold tracking-[-0.015em]">
                  Next up: {suggested.invoiceNumber}
                </h2>
                <p className="text-muted-foreground mt-0.5 text-sm">
                  {suggested.debtorName}
                </p>
              </div>
              <div className="flex items-center justify-between">
                <StatusChip status={suggested.status} />
                <span className="num text-lg font-semibold">
                  {money(suggested.amountCents)}
                </span>
              </div>
              <Link
                href={href(suggested.id)}
                scroll={false}
                className="btn-primary"
              >
                Open invoice
              </Link>
              <p className="text-muted-foreground text-sm">
                Each invoice opens with the checks that fired, the records
                behind them and the decision.
              </p>
            </aside>
          ) : null}
        </div>
      </InvoiceKeys>

      <Section
        title="Debtor concentration"
        description="Share of this batch's face value. A debtor over 30% of the client's book plus this batch is flagged."
      >
        <ul className="surface grid gap-x-10 gap-y-4 p-5 text-sm sm:grid-cols-2">
          {concentration.map((d) => (
            <li key={d.debtorId} className="flex flex-col gap-1.5">
              <span className="flex justify-between gap-3">
                <span className="truncate">{d.name}</span>
                <span className="num font-medium">
                  {bpsToPercent(d.shareBps)}
                </span>
              </span>
              <span
                aria-hidden="true"
                className="bg-muted h-1.5 overflow-hidden rounded-full"
              >
                <span
                  className={cn(
                    "block h-full rounded-full",
                    d.shareBps > 3000 ? "bg-severity-high" : "bg-primary",
                  )}
                  style={{ width: `${d.shareBps / 100}%` }}
                />
              </span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

function Step({
  href,
  label,
  children,
}: {
  href: string | undefined;
  label: string;
  children: React.ReactNode;
}) {
  const shape = "btn-secondary size-8 p-0";
  return href ? (
    <Link href={href} scroll={false} aria-label={label} className={shape}>
      {children}
    </Link>
  ) : (
    <span aria-hidden="true" className={cn(shape, "opacity-40")}>
      {children}
    </span>
  );
}

function Figure({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div className="p-5">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="mt-1.5">
        <span className="num text-xl font-semibold tracking-[-0.02em]">
          {value}
        </span>
        <span className="text-muted-foreground mt-1 block text-xs">{note}</span>
      </dd>
    </div>
  );
}
