import { PageHeader, Section } from "@/components/page";
import { DEMO_DATE_NOTICE } from "@/lib/demo";

export const metadata = { title: "About" };

const LAYERS = [
  {
    name: "Checks",
    body: "Eleven deterministic rules compare each invoice with the client's ledger, bank receipts and debtor history as of the submission date.",
  },
  {
    name: "Agent",
    body: "An LLM reads the evidence through read-only tools and writes a short explanation in which every claim cites the records it used.",
  },
  {
    name: "Validator",
    body: "Checks citations and grounds numeric amounts, percentages, whole day counts and dates in the cited records. It checks summaries, claims and client questions. The analyst evaluates the reasoning.",
  },
  {
    name: "Analyst",
    body: "Decides. In shadow mode the server withholds the agent's view from the analyst until the invoice has a decision. When invoice review serves a validated explanation, it records the first such exposure for that session and invoice.",
  },
  {
    name: "Snapshot",
    body: "Saves the decision with its findings, evidence and any validated explanation available at decision time as canonical JSON with a SHA-256 checksum. Replay shows that saved record rather than recreating the analyst's screen: it can include agent output withheld in shadow mode, and legacy explanations carry reconstructed evidence, not an original tool transcript. Each new snapshot's checksum also covers the previous one's, so changing an old record breaks every later checksum. Someone with full database write access could still recompute the whole chain, because the latest checksum is not yet recorded anywhere outside the database.",
  },
];

export default function AboutPage() {
  return (
    <>
      <PageHeader
        title="About Credit Desk"
        description="A prototype of how a lender could bring AI into credit decisions without giving it the decision."
      />

      <Section title="The problem">
        <p className="max-w-prose text-sm leading-relaxed">
          Invoice finance advances most of an invoice&apos;s value before the
          debtor pays. Money is lost when an invoice is fake, duplicated,
          disputed, or credited after funding. Checking every invoice by hand is
          slow; handing the check to a model is hard to trust, prove or audit.
        </p>
      </Section>

      <Section title="The approach">
        <p className="max-w-prose text-sm leading-relaxed">
          Rules detect, the model explains, a validator checks the model, and a
          person decides. The agent never approves, funds or changes anything.
          The Trust Panel measures agreement on eligible shadow-mode decisions,
          where the deciding session had no recorded exposure to that
          invoice&apos;s agent output before deciding. It can replay the
          checksummed record saved with every decision.
        </p>
      </Section>

      <Section title="How a decision flows">
        <ol className="surface flex flex-col gap-0">
          {LAYERS.map((l, i) => (
            <li
              key={l.name}
              className="grid gap-1 border-b px-4 py-3 last:border-b-0 sm:grid-cols-[10rem_1fr]"
            >
              <span className="font-medium">
                {i + 1}. {l.name}
              </span>
              <span className="text-muted-foreground text-sm">{l.body}</span>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="What is real and what is not">
        <ul className="max-w-prose list-disc space-y-1 pl-5 text-sm">
          <li>
            All clients, debtors, invoices, ledgers and bank lines are
            synthetic, shaped like Xero and Akahu data.
          </li>
          <li>
            Past analyst decisions used for the agreement history are simulated
            and marked as simulated everywhere.
          </li>
          <li>
            Explanations come from a real open-weight model on Groq, precomputed
            and validated.
          </li>
          <li>Thresholds are defaults, not calibrated on real losses.</li>
          <li>{DEMO_DATE_NOTICE}</li>
        </ul>
      </Section>

      <Section title="What production would need">
        <ul className="max-w-prose list-disc space-y-1 pl-5 text-sm">
          <li>Real authentication with roles and maker-checker approval.</li>
          <li>Xero and Akahu integrations under the relevant accreditation.</li>
          <li>
            Immutable audit storage with external anchoring of snapshot hashes.
          </li>
          <li>
            Retention and access under the Privacy Act 2020, and AML/CFT
            considerations.
          </li>
          <li>
            Threshold calibration on real loss data, monitoring and alerting.
          </li>
          <li>
            A provider and data-residency review before any real customer data
            reaches a model.
          </li>
        </ul>
      </Section>

      <p className="text-muted-foreground text-sm">
        Built as a prototype for discussion with Runway&apos;s team.
      </p>
    </>
  );
}
