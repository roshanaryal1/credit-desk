import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { Chip } from "@/components/chips";
import { BackLink } from "@/components/back-link";
import { Loading, PageHeader } from "@/components/page";
import { getDb } from "@/lib/db/client";
import { DEMO_TODAY } from "@/lib/demo";
import { businessDate, words } from "@/lib/format";
import { listDemoCases } from "@/lib/queries/demo-cases";
import {
  syntheticCaseSlaQueue,
  SYNTHETIC_SLA_POLICY,
} from "@/lib/workflow/case-sla";

export const metadata = { title: "Case due dates" };

const STAGE_TONE: Record<string, "clear" | "flagged" | "high"> = {
  BREACHED: "high",
  CRITICAL: "high",
  NONWORKING_DAY_GRACE: "flagged",
  DUE_TODAY: "flagged",
  ON_TRACK: "clear",
};

export default function CaseSlaPage() {
  return (
    <Suspense fallback={<Loading label="Loading case deadlines..." />}>
      <CaseSlaView />
    </Suspense>
  );
}

async function CaseSlaView() {
  await connection();
  const cases = await listDemoCases(await getDb(), "all", DEMO_TODAY);
  const rows = syntheticCaseSlaQueue(cases, DEMO_TODAY);
  const critical = rows.filter((row) => row.stage === "CRITICAL").length;
  const breached = rows.filter((row) => row.stage === "BREACHED").length;
  return (
    <div className="space-y-6">
      <BackLink href="/queue/cases">Case workboard</BackLink>
      <PageHeader
        title="Case due dates"
        description={`Date ${businessDate(DEMO_TODAY)} · policy ${SYNTHETIC_SLA_POLICY.version}`}
      />
      <section className="surface p-5">
        <p className="font-semibold">Synthetic SLA demonstration only</p>
        <p className="text-muted-foreground mt-2 text-sm">
          Deadline stages use Monday–Friday calendar days and the fictional
          policy below. No official NZ public holidays or lender service
          schedules have been supplied, so the results are NOT contractual SLA
          breaches. No notices are delivered, and this self-selected demo
          persona has no authority to assign or approve cases.
        </p>
        <p className="text-muted-foreground mt-2 text-xs">
          Warning after {SYNTHETIC_SLA_POLICY.warningBusinessDays} working
          day(s); critical after {SYNTHETIC_SLA_POLICY.criticalBusinessDays}.
          Staff identity and holiday approval require separate verification.
        </p>
      </section>
      <section aria-label="Due-date summary">
        <dl className="surface grid sm:grid-cols-3">
          {[
            ["Cases", rows.length],
            ["Potential critical cases", critical],
            ["Potential breached cases", breached],
          ].map(([label, value]) => (
            <div className="border-border border-b p-4 sm:border-r" key={label}>
              <dt className="text-muted-foreground text-xs">{label}</dt>
              <dd className="num mt-1 text-2xl font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="case-sla-heading">
        <h2 id="case-sla-heading" className="mb-3 text-base font-semibold">
          Case due-date classifications
        </h2>
        <ul className="surface divide-border divide-y">
          {rows.map((row) => (
            <li
              key={row.caseId}
              className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto]"
            >
              <div>
                <p className="text-sm font-semibold">{row.clientName}</p>
                <p className="text-muted-foreground mt-1 text-xs">
                  {row.caseId} · {words(row.state)}
                  {" · "}
                  {words(row.priority)} priority
                </p>
                <p className="mt-2">
                  <Chip tone={STAGE_TONE[row.stage] ?? "neutral"}>
                    {words(row.stage)}
                  </Chip>
                </p>
                <p className="text-muted-foreground mt-1 text-xs">
                  {row.businessDaysLate} counted weekdays after due date
                  {" · "}Due:{" "}
                  {row.dueDate ? businessDate(row.dueDate) : "UNKNOWN"}
                </p>
                <p className="text-muted-foreground mt-1 text-xs">
                  Owner: {row.ownerId ?? "unassigned"}
                  {" · "}Calendar: {words(row.calendarEvidence).toLowerCase()}
                </p>
              </div>
              <Link
                href={"/clients/" + encodeURIComponent(row.clientId)}
                className="btn-secondary self-start text-xs"
              >
                View client
              </Link>
            </li>
          ))}
          {!rows.length && (
            <li className="text-muted-foreground p-6 text-sm">
              No synthetic case records have been seeded. This does not
              establish that a real analyst queue is empty.
            </li>
          )}
        </ul>
      </section>
      <p className="text-muted-foreground text-xs">
        Potential reminder IDs are computed but never dispatched. Escalation
        needs a business calendar and verified identities first.
      </p>
    </div>
  );
}
