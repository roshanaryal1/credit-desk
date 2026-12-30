import { ArrowRight, ChevronRight, Download } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { Chip, SeverityChip } from "@/components/chips";
import { IncidentActivity } from "@/components/incident-activity";
import { Loading, PageHeader, Section } from "@/components/page";
import { DEMO_TODAY } from "@/lib/demo";
import { businessDate, money, percent } from "@/lib/format";
import { listBatches, listClients } from "@/lib/queries/book";
import { decisionRecords } from "@/lib/queries/trust";
import { incidentsAsOf } from "@/lib/queries/watch";
import { agreementReport } from "@/lib/trust/agreement";
import { cn } from "@/lib/utils";
import { WATCH_LABELS, type WatchRuleId } from "@/lib/watch/config";
import { weeklyIncidentActivity } from "@/lib/watch/weekly-activity";

export default function OverviewPage() {
  return (
    <>
      <PageHeader
        title="Portfolio overview"
        description="Exposure, reviews and exceptions across the funded book."
      >
        {/* A plain anchor: next/link would prefetch the route handler, and
            every export is audited (see lib/audit/export.ts). */}
        <a
          href={`/portfolio/export?asOf=${DEMO_TODAY}`}
          className="btn-secondary self-start sm:self-auto"
          download
        >
          <Download size={16} aria-hidden="true" />
          Download review pack
        </a>
      </PageHeader>
      <Suspense fallback={<Loading label="Loading portfolio position..." />}>
        <WorkbenchData />
      </Suspense>
    </>
  );
}

async function WorkbenchData() {
  await connection();
  const [clients, batches, incidents, records] = await Promise.all([
    listClients(),
    listBatches(),
    incidentsAsOf(DEMO_TODAY),
    decisionRecords(),
  ]);

  const pending = batches.filter((batch) => batch.status === "PENDING");
  const open = incidents.filter((incident) => incident.status !== "RESOLVED");
  const high = open.filter((incident) => incident.severity === "HIGH");
  const exposureCents = clients.reduce(
    (sum, client) => sum + client.fundsInUseCents,
    0,
  );
  const committedCents = clients.reduce(
    (sum, client) => sum + client.facilityLimitCents,
    0,
  );
  const commitmentHeadroomCents = clients.reduce(
    (sum, client) =>
      sum + Math.max(0, client.facilityLimitCents - client.fundsInUseCents),
    0,
  );
  const priority = [...pending].sort(
    (a, b) =>
      b.highRisk - a.highRisk ||
      b.flagged - a.flagged ||
      b.submittedDate.localeCompare(a.submittedDate),
  );
  const rankedClients = [...clients].sort(
    (a, b) =>
      b.fundsInUseCents / Math.max(1, b.facilityLimitCents) -
      a.fundsInUseCents / Math.max(1, a.facilityLimitCents),
  );
  const pendingFaceCents = pending.reduce((sum, b) => sum + b.faceCents, 0);
  const weeks = weeklyIncidentActivity(incidents, DEMO_TODAY, 13);
  const liveAgreement = agreementReport(
    records.filter((record) => !record.simulated),
  );

  return (
    <div className="settle flex flex-col gap-10">
      <section aria-label="Portfolio position">
        <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Metric
            label="Funds in use"
            value={money(exposureCents)}
            detail={`Across ${clients.length} client facilities`}
          />
          <Metric
            label="Commitment headroom"
            value={money(commitmentHeadroomCents)}
            detail={`Of ${money(committedCents)} committed`}
          />
          <Metric
            label="Batches awaiting review"
            value={String(pending.length)}
            detail={`${money(pendingFaceCents)} face value`}
            href="/batches"
          />
          <Metric
            label="Open risk incidents"
            value={String(open.length)}
            detail={`${high.length} high severity`}
            href="/watch"
            attention={high.length > 0}
          />
        </dl>
        <p className="text-muted-foreground mt-3 text-xs">
          Headroom is commitment less funds in use. It is not a borrowing-base
          calculation and does not authorise funding.
        </p>
      </section>

      <div className="grid items-start gap-x-6 gap-y-10 xl:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <div className="flex min-w-0 flex-col gap-10">
          <Section
            title="Next to review"
            description="Highest-risk batches first."
            action={<More href="/batches">All batches</More>}
          >
            <div className="surface overflow-hidden">
              {priority.length === 0 ? (
                <EmptyState text="No submitted batches currently need review." />
              ) : (
                <ul className="divide-y">
                  {priority.slice(0, 7).map((batch) => (
                    <li key={batch.id}>
                      <Link
                        href={`/batches/${batch.id}`}
                        className="hover:bg-muted/60 focus-visible:ring-ring group grid gap-3 px-5 py-4 transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset sm:grid-cols-[1fr_auto] sm:items-center"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium">
                            {batch.clientName}
                          </p>
                          <p className="text-muted-foreground mt-0.5 text-sm">
                            {batch.invoiceCount} invoices, submitted{" "}
                            {businessDate(batch.submittedDate)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                          {batch.highRisk > 0 ? (
                            <Chip tone="high">{batch.highRisk} high risk</Chip>
                          ) : null}
                          {batch.flagged > 0 ? (
                            <Chip tone="flagged">{batch.flagged} flagged</Chip>
                          ) : null}
                          <span className="num min-w-28 text-right font-medium">
                            {money(batch.faceCents)}
                          </span>
                          <ChevronRight
                            size={16}
                            aria-hidden="true"
                            className="text-muted-foreground transition-transform group-hover:translate-x-0.5"
                          />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Section>

          <Section
            title="Incidents detected"
            description="New exceptions raised by the watch rules each week."
            action={<More href="/watch/trends">Trends</More>}
          >
            <div className="surface p-5">
              <IncidentActivity weeks={weeks} />
            </div>
          </Section>
        </div>

        <Section
          title="Risk watch"
          description="Open exceptions, most severe first."
          action={<More href="/watch">Portfolio Watch</More>}
        >
          <div className="surface overflow-hidden">
            {open.length === 0 ? (
              <EmptyState text="No open risk incidents for this business date." />
            ) : (
              <ul className="divide-y">
                {open
                  .slice()
                  .sort(
                    (a, b) =>
                      Number(b.severity === "HIGH") -
                        Number(a.severity === "HIGH") ||
                      b.firstDetectedDate.localeCompare(a.firstDetectedDate),
                  )
                  .slice(0, 7)
                  .map((incident) => (
                    <li key={incident.id}>
                      <Link
                        href={`/watch?asOf=${DEMO_TODAY}&incident=${encodeURIComponent(incident.id)}`}
                        className="hover:bg-muted/60 focus-visible:ring-ring flex items-start justify-between gap-3 px-5 py-3.5 transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium">
                            {WATCH_LABELS[incident.ruleId as WatchRuleId]}
                          </p>
                          <p className="text-muted-foreground mt-0.5 truncate text-sm">
                            {incident.clientName}
                          </p>
                          <p className="text-muted-foreground mt-0.5 text-xs">
                            Since {businessDate(incident.firstDetectedDate)}
                          </p>
                        </div>
                        <SeverityChip severity={incident.severity} />
                      </Link>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        </Section>
      </div>

      <Section
        title="Facility utilisation"
        description={`Funds in use against ${money(committedCents)} of commitments.`}
        action={<More href="/clients">Clients</More>}
      >
        <div className="surface overflow-hidden">
          {rankedClients.length === 0 ? (
            <EmptyState text="No facilities are in the book." />
          ) : (
            <ul className="divide-y">
              {rankedClients.map((client) => {
                const usage =
                  client.facilityLimitCents > 0
                    ? client.fundsInUseCents / client.facilityLimitCents
                    : 0;
                const displayUsage = percent(usage, usage < 0.1 ? 1 : 0);
                return (
                  <li
                    key={client.id}
                    className="grid gap-3 px-5 py-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.4fr)_4rem] md:items-center md:gap-6"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{client.name}</p>
                      <p className="text-muted-foreground text-sm capitalize">
                        {client.industry}
                      </p>
                    </div>
                    <p className="num text-sm md:text-right">
                      <span className="font-medium">
                        {money(client.fundsInUseCents)}
                      </span>
                      <span className="text-muted-foreground block text-xs">
                        of {money(client.facilityLimitCents)}
                      </span>
                    </p>
                    <div
                      role="img"
                      aria-label={`${client.name}: ${displayUsage} of facility used`}
                      className="bg-muted h-1.5 overflow-hidden rounded-full"
                    >
                      <div
                        className={cn(
                          "h-full min-w-1 rounded-full",
                          usage >= 0.9 ? "bg-severity-high" : "bg-primary",
                        )}
                        style={{
                          width: `${Math.min(100, Math.max(0, usage * 100))}%`,
                        }}
                      />
                    </div>
                    <p className="num text-sm font-medium md:text-right">
                      {displayUsage}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Section>

      <section
        aria-label="Decision assurance"
        className="surface flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <h2 className="font-medium">Decision assurance</h2>
          <p className="text-muted-foreground mt-0.5 max-w-2xl text-sm">
            {liveAgreement.overall.n === 0
              ? "Every decision is saved with its evidence and can be replayed. No eligible live shadow decisions yet."
              : `Agent and analyst agreement is ${percent(liveAgreement.overall.rate)} across ${liveAgreement.overall.n} eligible shadow decisions.`}
          </p>
        </div>
        <Link href="/trust" className="btn-secondary shrink-0 self-start">
          Open Trust Panel
        </Link>
      </section>
    </div>
  );
}

function Metric({
  label,
  value,
  detail,
  href,
  attention = false,
}: {
  label: string;
  value: string;
  detail: string;
  href?: string;
  attention?: boolean;
}) {
  return (
    <div
      className={cn(
        "surface relative p-5",
        href && "hover:border-input transition-colors",
      )}
    >
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="mt-2">
        {href ? (
          <Link
            href={href}
            className="num focus-visible:after:ring-ring text-[1.75rem] leading-9 font-semibold tracking-[-0.03em] outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2"
          >
            {value}
          </Link>
        ) : (
          <span className="num text-[1.75rem] leading-9 font-semibold tracking-[-0.03em]">
            {value}
          </span>
        )}
        <p
          className={cn(
            "mt-1 text-sm",
            attention ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {detail}
        </p>
      </dd>
    </div>
  );
}

function More({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="text-primary focus-visible:ring-ring inline-flex items-center gap-1 rounded text-sm font-medium hover:underline hover:underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
    >
      {children}
      <ArrowRight size={14} aria-hidden="true" />
    </Link>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <p className="text-muted-foreground px-5 py-12 text-center text-sm">
      {text}
    </p>
  );
}
