import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { CheckGrid } from "@/components/landing/check-grid";
import { InvoiceStory } from "@/components/landing/invoice-story";
import { OpenDemo } from "@/components/landing/open-demo";
import { ProductScreen } from "@/components/landing/product-screen";
import { TamperDemo } from "@/components/landing/tamper-demo";
import { WatchHistory } from "@/components/landing/watch-history";
import { Logo } from "@/components/logo";
import { RolePicker } from "@/components/role-picker";
import { gateConfig } from "@/lib/auth";
import { EXAMPLE_RECORDS } from "@/lib/landing/seal";
import { DEMO_INVOICE, DEMO_PATH } from "@/lib/landing/story";
import { publicDemoEnabled } from "@/lib/public-demo";
import { canonicalJson } from "@/lib/trust/canonical";
import { snapshotDigest } from "@/lib/trust/snapshot";

const title = "Credit Desk: check every invoice before you fund it";
const description =
  "Credit Desk checks every invoice against the client’s ledger, bank receipts and debtor history before a finance company pays out on it, and keeps the proof.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  openGraph: { title, description, siteName: "Credit Desk", type: "website" },
  twitter: { card: "summary_large_image", title, description },
};

const QUESTIONS = [
  {
    question: "Can the AI approve an invoice?",
    answer:
      "No. It can read records and write an explanation. It cannot approve, fund or change anything, and an explanation is rejected if its figures are not in the records it cites.",
  },
  {
    question: "Can we run it beside the way we work now?",
    answer:
      "Yes, that is how it starts. In shadow mode your team decides as usual with the AI’s view hidden, and Credit Desk reports how often the two agree.",
  },
  {
    question: "What does it need from our clients?",
    answer:
      "Their receivables ledger, credit notes and bank receipts. Connections to Xero and Akahu are planned. The demo reads stored records.",
  },
  {
    question: "Is the demo real?",
    answer:
      "The companies, invoices and decisions are fictional. The checks, the AI runs and the checksums are the working product, and every figure on this page comes from that demo book.",
  },
];

/** The checksums the example records were saved with. */
const saved = EXAMPLE_RECORDS.reduce<string[]>(
  (sums, record) => [
    ...sums,
    snapshotDigest(sums.at(-1) ?? null, canonicalJson(record)),
  ],
  [],
);

const heading =
  "text-[clamp(2.25rem,4.6vw,4rem)] leading-[1.02] font-semibold tracking-[-0.042em] text-balance";
const lead = "text-muted-foreground mt-5 max-w-[36rem] text-lg leading-8";
const column = "mx-auto max-w-7xl px-5 sm:px-8";

export default function WelcomePage() {
  return (
    <div data-full-page="" className="landing">
      <header className="chrome sticky top-0 z-30">
        <div className={`${column} flex h-14 items-center gap-6`}>
          <Link
            href="/welcome"
            className="focus-visible:ring-ring flex items-center gap-2.5 rounded-lg focus-visible:ring-2 focus-visible:outline-none"
          >
            <Logo />
            <span className="font-semibold tracking-[-0.01em]">
              Credit Desk
            </span>
          </Link>
          <nav
            aria-label="On this page"
            className="text-muted-foreground ml-6 hidden gap-6 text-sm md:flex"
          >
            {[
              ["#checks", "Checks"],
              ["#watch", "After funding"],
              ["#record", "The record"],
              ["#questions", "Questions"],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                className="hover:text-foreground focus-visible:ring-ring rounded transition-colors focus-visible:ring-2 focus-visible:outline-none"
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/login"
              className="hover:bg-muted focus-visible:ring-ring rounded-[0.625rem] px-3 py-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
            >
              Sign in
            </Link>
            <a href="#demo" className="btn-primary py-1.5">
              Try the demo
            </a>
          </div>
        </div>
      </header>

      <InvoiceStory
        actions={
          <Suspense fallback={<SignInToDemo />}>
            <DemoAction />
          </Suspense>
        }
      />

      <section id="checks" className="bg-card py-24 lg:py-36">
        <div className={column}>
          <h2 className={`${heading} max-w-3xl`}>
            <span className="block">32 invoices came in.</span> Four need a
            closer look.
          </h2>
          <p className={lead}>
            Eleven checks run on every invoice in the batch. They are written
            rules, so the same invoice always gets the same answer, and your
            analyst starts with the four that matter.
          </p>
          <div className="mt-14 lg:mt-20">
            <CheckGrid />
          </div>
          <figure className="mt-20 lg:mt-28">
            <ProductScreen />
            <figcaption className="text-muted-foreground mt-5 max-w-[36rem] text-base leading-7">
              The same batch in Credit Desk, riskiest first. Every flag lists
              the records it came from.
            </figcaption>
          </figure>
        </div>
      </section>

      <section
        id="watch"
        className="dark bg-background text-foreground py-24 lg:py-36"
      >
        <div className={column}>
          <h2 className={`${heading} max-w-3xl`}>
            <span className="block">After you pay,</span> it keeps checking.
          </h2>
          <p className={lead}>
            Debtors slow down. Credit notes turn up late. Credit Desk rechecks
            the funded book every day. Drag the date to replay 90 days across
            four clients.
          </p>
          <div className="mt-14 lg:mt-20">
            <WatchHistory />
          </div>
        </div>
      </section>

      <section id="record" className="py-24 lg:py-36">
        <div
          className={`${column} grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center`}
        >
          <div>
            <h2 className={heading}>Try changing the record.</h2>
            <p className={lead}>
              Every decision is saved with its findings, its evidence and the
              reason given. Each checksum also covers the record before it, so
              one edit shows up everywhere after it. Edit the first reason and
              watch.
            </p>
          </div>
          <TamperDemo saved={saved} />
        </div>
      </section>

      <section id="questions" className="bg-card py-24 lg:py-32">
        <div className={column}>
          <h2 className={`${heading} max-w-3xl`}>Fair questions</h2>
          <dl className="mt-14 grid gap-x-16 gap-y-12 md:grid-cols-2">
            {QUESTIONS.map(({ question, answer }) => (
              <div key={question}>
                <dt className="text-xl font-semibold tracking-[-0.02em]">
                  {question}
                </dt>
                <dd className="text-muted-foreground mt-2.5 max-w-[34rem] text-base leading-7">
                  {answer}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section id="demo" className="py-24 lg:py-36">
        <div
          className={`${column} grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-center`}
        >
          <div>
            <h2 className={heading}>Your turn.</h2>
            <p className={lead}>
              {DEMO_INVOICE.number} is harder. The customer who owes the money
              first appeared {DEMO_INVOICE.debtorDaysKnown} days before the
              batch came in and has no payment history. Would you pay out on it?
              The demo is shared, so you may see decisions other visitors have
              made.
            </p>
            <div className="mt-8">
              <Suspense fallback={<SignInToDemo />}>
                <DemoAction />
              </Suspense>
            </div>
            <p className="text-muted-foreground mt-8 text-sm">
              Have a reviewer password?{" "}
              <Link
                href="/login"
                className="text-primary font-medium underline-offset-4 hover:underline"
              >
                Sign in
              </Link>
            </p>
          </div>
          <Suspense fallback={null}>
            <DemoRoles />
          </Suspense>
        </div>
      </section>

      <footer className="border-t py-8">
        <div
          className={`${column} text-muted-foreground flex flex-wrap items-center justify-between gap-4 text-sm`}
        >
          <span className="flex items-center gap-2.5">
            <Logo className="size-5" />
            Credit Desk
          </span>
          <span>
            Demonstration environment. Companies, invoices and decisions are
            fictional.
          </span>
        </div>
      </footer>
    </div>
  );
}

/** Read per request, so the page follows the running configuration. */
async function oneClickDemo(): Promise<boolean> {
  await connection();
  return publicDemoEnabled() && gateConfig().configured;
}

async function DemoAction() {
  return (await oneClickDemo()) ? (
    <OpenDemo>Open the live demo</OpenDemo>
  ) : (
    <SignInToDemo />
  );
}

async function DemoRoles() {
  return (await oneClickDemo()) ? (
    <div>
      <h3 className="text-lg font-semibold tracking-[-0.015em]">
        Or look around as someone else
      </h3>
      <p className="text-muted-foreground mt-1 mb-4 text-sm leading-6">
        No password and nothing to fill in. A session lasts an hour.
      </p>
      <RolePicker />
    </div>
  ) : null;
}

/** Where one-click roles are switched off, the demo needs a password. */
function SignInToDemo() {
  return (
    <Link
      href={`/login?next=${encodeURIComponent(DEMO_PATH)}`}
      className="btn-primary w-fit px-5 py-2.5 text-base"
    >
      Open the live demo
    </Link>
  );
}
