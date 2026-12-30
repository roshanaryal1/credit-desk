import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { Chip, SeverityChip, type Tone } from "@/components/chips";
import { DateScrubber } from "@/components/date-scrubber";
import { IncidentActions } from "@/components/incident-actions";
import { Loading, PageHeader, PanelLoading, Section } from "@/components/page";
import { addDays, daysBetween } from "@/lib/dates";
import { DEMO_TODAY, HISTORY_DAYS } from "@/lib/demo";
import { canPerformDemoWrite } from "@/lib/demo-session";
import { businessDate, instant, money } from "@/lib/format";
import { incidentDetail, incidentsAsOf } from "@/lib/queries/watch";
import { WATCH_LABELS, type WatchRuleId } from "@/lib/watch/config";
import { cn } from "@/lib/utils";
import {
  clampWatchDate,
  WATCH_HISTORY_START as START,
} from "@/lib/watch/date-filter";

export const metadata = { title: "Portfolio Watch" };

const STATUS: Record<string, { tone: Tone; label: string }> = {
  OPEN: { tone: "neutral", label: "Open" },
  REOPENED: { tone: "high", label: "Reopened" },
  ACKNOWLEDGED: { tone: "flagged", label: "Acknowledged" },
  RESOLVED: { tone: "neutral", label: "Resolved" },
};

export default function WatchPage({ searchParams }: PageProps<"/watch">) {
  return (
    <>
      <PageHeader
        title="Portfolio Watch"
        description="Rules run daily across the funded book. Move the date to watch incidents appear."
      >
        <Link
          href="/watch/trends"
          className="btn-secondary self-start sm:self-auto"
        >
          Incident trends
        </Link>
      </PageHeader>
      <Suspense fallback={<Loading label="Loading the book..." />}>
        <Watch searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Watch({
  searchParams,
}: {
  searchParams: PageProps<"/watch">["searchParams"];
}) {
  await connection();
  const sp = await searchParams;
  const asOf = clampWatchDate(sp.asOf);
  const selected = typeof sp.incident === "string" ? sp.incident : null;
  const incidents = await incidentsAsOf(asOf);
  const open = incidents.filter((i) => i.status !== "RESOLVED");
  const href = (date: string, incident?: string | null) =>
    `/watch?asOf=${clampWatchDate(date)}${incident ? `&incident=${encodeURIComponent(incident)}` : ""}`;
  const clients = [
    ...new Map(incidents.map((i) => [i.clientId, i.clientName])).entries(),
  ];

  const at = (date: string) =>
    `${(daysBetween(START, date) / HISTORY_DAYS) * 100}%`;

  return (
    <div className="settle flex flex-col gap-10">
      <section
        aria-label="Timeline"
        className="surface flex flex-col gap-6 p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="num text-2xl font-semibold tracking-[-0.025em]">
              {businessDate(asOf)}
            </p>
            <p className="text-muted-foreground mt-0.5 text-sm">
              Day {daysBetween(START, asOf)} of {HISTORY_DAYS}. {open.length}{" "}
              open, {incidents.length - open.length} resolved.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <nav
              aria-label="Move through the history"
              className="flex items-center gap-1"
            >
              {[
                { label: "Back a week", days: -7, Icon: ChevronsLeft },
                { label: "Back a day", days: -1, Icon: ChevronLeft },
                { label: "Forward a day", days: 1, Icon: ChevronRight },
                { label: "Forward a week", days: 7, Icon: ChevronsRight },
              ].map(({ label, days, Icon }) => (
                <Link
                  key={label}
                  href={href(addDays(asOf, days), selected)}
                  scroll={false}
                  aria-label={label}
                  title={label}
                  className="btn-secondary size-9 p-0"
                >
                  <Icon size={16} aria-hidden="true" />
                </Link>
              ))}
              <Link
                href={href(DEMO_TODAY, selected)}
                scroll={false}
                className="btn-secondary ml-1"
              >
                Latest
              </Link>
            </nav>
            <form action="/watch" className="flex items-center gap-2 text-sm">
              <label htmlFor="asOf" className="sr-only">
                Go to date
              </label>
              <input
                key={asOf}
                id="asOf"
                name="asOf"
                type="date"
                min={START}
                max={DEMO_TODAY}
                defaultValue={asOf}
                className="field w-auto"
              />
              <button className="btn-secondary">Go</button>
            </form>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="grid sm:grid-cols-[13rem_1fr] sm:items-center">
            <span className="text-muted-foreground hidden text-sm sm:block">
              Drag to change the date
            </span>
            <DateScrubber
              key={asOf}
              start={START}
              end={DEMO_TODAY}
              asOf={asOf}
              incident={selected}
            />
          </div>
          <ul className="flex flex-col gap-2.5">
            {clients.map(([clientId, name]) => (
              <li
                key={clientId}
                className="grid gap-1 sm:grid-cols-[13rem_1fr] sm:items-center"
              >
                <span className="truncate pr-4 text-sm">{name}</span>
                <div
                  role="group"
                  className="relative mx-2.5 h-7"
                  aria-label={`Incidents for ${name}`}
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-1/2 border-t"
                  />
                  <span
                    aria-hidden="true"
                    className="bg-primary/50 absolute inset-y-0 w-px"
                    style={{ left: at(asOf) }}
                  />
                  {incidents
                    .filter((i) => i.clientId === clientId)
                    .map((i) => {
                      const name = `${WATCH_LABELS[i.ruleId as WatchRuleId]}, ${i.severity.toLowerCase()} severity, ${businessDate(i.firstDetectedDate)}`;
                      return (
                        <Link
                          key={i.id}
                          href={href(asOf, i.id)}
                          scroll={false}
                          prefetch={false}
                          title={name}
                          aria-label={name}
                          className={cn(
                            "ring-card focus-visible:outline-ring absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 transition-transform before:absolute before:-inset-1.5 hover:scale-125 focus-visible:outline-2 focus-visible:outline-offset-2",
                            i.severity === "HIGH"
                              ? "bg-severity-high"
                              : i.severity === "MEDIUM"
                                ? "bg-severity-medium"
                                : "bg-chart-5",
                            i.id === selected && "scale-125",
                          )}
                          style={{ left: at(i.firstDetectedDate) }}
                        />
                      );
                    })}
                </div>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground flex flex-wrap gap-x-5 gap-y-1 text-xs sm:pl-[13rem]">
            <span className="flex items-center gap-1.5 sm:ml-2.5">
              <span
                aria-hidden="true"
                className="bg-severity-high size-2 rounded-full"
              />
              High severity
            </span>
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="bg-severity-medium size-2 rounded-full"
              />
              Medium severity
            </span>
            <span>Placed on the day first detected</span>
          </p>
        </div>
        {clients.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No incidents yet at this date. Move forward to see the book change.
          </p>
        ) : null}
      </section>

      <div
        className={cn(
          "grid gap-6",
          selected && "xl:grid-cols-[minmax(0,1fr)_400px]",
        )}
      >
        <Section title="Incidents" description="Newest first.">
          <ul className="surface divide-y overflow-hidden text-sm">
            {incidents.map((i) => (
              <li
                key={i.id}
                className={i.id === selected ? "bg-accent" : undefined}
              >
                <Link
                  href={href(asOf, i.id)}
                  scroll={false}
                  className="hover:bg-muted/60 focus-visible:ring-ring grid gap-1 px-5 py-3.5 transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset sm:grid-cols-[1fr_auto]"
                >
                  <span className="font-medium">
                    {WATCH_LABELS[i.ruleId as WatchRuleId]}
                  </span>
                  <span className="flex gap-1.5 sm:justify-end">
                    <SeverityChip severity={i.severity} />
                    <Chip tone={STATUS[i.status]!.tone}>
                      {STATUS[i.status]!.label}
                    </Chip>
                  </span>
                  <span className="text-muted-foreground">
                    {i.clientName}
                    {i.debtorName ? `, ${i.debtorName}` : ""}
                  </span>
                  <span className="text-muted-foreground sm:text-right">
                    since {businessDate(i.firstDetectedDate)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
        {selected ? (
          <Suspense
            key={selected}
            fallback={<PanelLoading label="Loading incident..." />}
          >
            <IncidentPanel incidentId={selected} asOf={asOf} />
          </Suspense>
        ) : null}
      </div>
    </div>
  );
}

const DETAIL_LABELS: Record<string, (v: unknown) => string> = {
  recentMeanDays: (v) => `Recent days to pay: ${v}`,
  priorMeanDays: (v) => `Earlier days to pay: ${v}`,
  daysOverdue: (v) => `Days overdue: ${v}`,
  outstandingCents: (v) => `Outstanding advance: ${money(Number(v))}`,
  creditedCents: (v) => `Credited: ${money(Number(v))}`,
  shareBps: (v) => `Share of exposure: ${(Number(v) / 100).toFixed(1)}%`,
  fundsInUseCents: (v) => `Funds in use: ${money(Number(v))}`,
};

async function IncidentPanel({
  incidentId,
  asOf,
}: {
  incidentId: string;
  asOf: string;
}) {
  const canEdit = await canPerformDemoWrite();
  const data = await incidentDetail(incidentId, asOf);
  if (!data)
    return (
      <aside className="rounded-md border p-4 text-sm">
        Incident not found.
      </aside>
    );
  const { incident, latestDetection, detectionCount, events, explained } = data;
  const details = (latestDetection?.details ?? {}) as Record<string, unknown>;
  const status = events.at(-1)?.status ?? "OPEN";
  return (
    <aside className="surface settle flex flex-col gap-5 self-start p-5 xl:sticky xl:top-20">
      <header>
        <h2 className="text-lg font-semibold">
          {WATCH_LABELS[incident.ruleId as WatchRuleId]}
        </h2>
        <p className="text-muted-foreground text-sm">
          First detected {businessDate(incident.firstDetectedDate)}, seen on{" "}
          {detectionCount} days up to {businessDate(asOf)}.
        </p>
      </header>
      <section className="flex flex-col gap-1 text-sm">
        <h3 className="font-semibold">What changed</h3>
        <ul className="list-disc pl-5">
          {Object.entries(details)
            .filter(([k]) => DETAIL_LABELS[k])
            .map(([k, v]) => (
              <li key={k}>{DETAIL_LABELS[k]!(v)}</li>
            ))}
        </ul>
        {Array.isArray(details.evidenceIds) &&
        details.evidenceIds.length > 0 ? (
          <p className="text-muted-foreground text-xs">
            Evidence: {(details.evidenceIds as string[]).slice(0, 8).join(", ")}
          </p>
        ) : null}
      </section>
      {incident.severity === "HIGH" ? (
        <section className="flex flex-col gap-1 text-sm">
          <h3 className="font-semibold">Agent explanation</h3>
          {explained &&
          explained.run.asOfDate &&
          asOf < explained.run.asOfDate ? (
            <p className="text-muted-foreground">
              The explanation was written as of{" "}
              {businessDate(explained.run.asOfDate)}. Move to that date to see
              it, so it does not describe a later state of the book than the one
              on screen.
            </p>
          ) : explained &&
            explained.explanation.validationStatus === "PASSED" ? (
            <>
              <p>{explained.explanation.summary}</p>
              <ul className="text-muted-foreground list-disc pl-5">
                {explained.explanation.claims.map((c, i) => (
                  <li key={i}>
                    {c.text}{" "}
                    <span className="text-xs">
                      ({c.evidenceIds.join(", ")})
                      {c.evidenceIds.map((id) => {
                        const row = data.agentEvidence.get(id);
                        return row ? (
                          <span key={id} className="block">
                            {row.kind}: {row.facts.join(", ")}
                          </span>
                        ) : null;
                      })}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-muted-foreground text-xs">
                {explained.run.model}, prompt {explained.run.promptVersion}.
                {data.agentEvidenceSource === "CAPTURED"
                  ? "Original tool evidence is preserved."
                  : "Legacy evidence is reconstructed from dated current records, not an original tool transcript."}{" "}
                Citations and figures were checked against these records.
              </p>
            </>
          ) : explained ? (
            <p>Explanation unavailable, see what changed above.</p>
          ) : (
            <p className="text-muted-foreground">
              No explanation has been generated for this incident yet.
            </p>
          )}
        </section>
      ) : null}

      <section className="flex flex-col gap-1 text-sm">
        <h3 className="font-semibold">History</h3>
        <ol className="flex flex-col gap-1">
          {events.map((e) => (
            <li key={e.id}>
              <Chip tone={STATUS[e.status]!.tone}>
                {STATUS[e.status]!.label}
              </Chip>{" "}
              {e.actor === "watch" ? "by the watch rules" : `by ${e.actor}`},{" "}
              {instant(e.occurredAt)}
              {e.note ? (
                <span className="text-muted-foreground block">
                  &ldquo;{e.note}&rdquo;
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      </section>
      {canEdit ? (
        <IncidentActions incidentId={incident.id} status={status} />
      ) : (
        <p className="text-muted-foreground text-xs">
          View only: this role cannot acknowledge or resolve incidents.
        </p>
      )}
    </aside>
  );
}
