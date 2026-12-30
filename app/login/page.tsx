import Link from "next/link";
import { Suspense } from "react";

import { Logo } from "@/components/logo";
import { SignInPreview } from "@/components/sign-in-preview";
import { gateConfig } from "@/lib/auth";
import { authMode } from "@/lib/identity/config";
import { safeNext } from "@/lib/request";
import { publicDemoEnabled } from "@/lib/public-demo";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

const SIGN_IN_ERRORS: Record<string, string> = {
  expired: "The sign-in attempt expired. Please try again.",
  sign_in_failed: "Sign-in could not be completed. Please try again.",
  mfa_required:
    "Your organisation sign-in did not include multi-factor authentication.",
  not_provisioned:
    "Your account has not been given access to Credit Desk. Contact an administrator.",
  disabled: "Your Credit Desk access has been disabled.",
  identity_conflict:
    "This sign-in is linked to a different Credit Desk account. Contact an administrator.",
  rate_limited: "Too many sign-in attempts. Please wait and try again.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div
      data-full-page=""
      className="bg-card grid min-h-dvh w-full lg:grid-cols-[minmax(0,1.1fr)_minmax(480px,1fr)]"
    >
      <section
        aria-label="About Credit Desk"
        className="dark bg-background text-foreground flex flex-col px-6 py-7 sm:px-10 lg:px-14 lg:py-12"
      >
        <Link
          href="/"
          prefetch={false}
          className="focus-visible:ring-ring flex w-fit items-center gap-2.5 rounded-lg focus-visible:ring-2 focus-visible:outline-none"
        >
          <Logo />
          <span className="text-base font-semibold tracking-[-0.01em]">
            Credit Desk
          </span>
        </Link>
        <div className="mt-10 max-w-xl lg:mt-auto">
          <h1 className="text-[2rem] leading-[1.1] font-semibold tracking-[-0.035em] text-balance sm:text-5xl">
            Credit decisions you can prove.
          </h1>
          <p className="text-muted-foreground mt-4 max-w-lg text-base leading-7">
            Rules flag the risk. AI explains it and cites the records. A credit
            analyst makes every decision.
          </p>
          <SignInPreview />
        </div>
        <p className="text-muted-foreground mt-8 max-w-lg text-xs leading-5 lg:mt-auto lg:pt-10">
          Demonstration environment. Companies, invoices and decisions are
          fictional.
        </p>
      </section>
      <section
        aria-label="Sign in to Credit Desk"
        className="flex items-start justify-center px-6 py-10 sm:px-10 lg:items-center lg:px-14"
      >
        <div className="w-full max-w-md">
          <h2 className="text-2xl font-semibold tracking-[-0.025em]">
            Sign in
          </h2>
          <Suspense>
            <Form searchParams={searchParams} />
          </Suspense>
        </div>
      </section>
    </div>
  );
}

async function Form({
  searchParams,
}: {
  searchParams: PageProps<"/login">["searchParams"];
}) {
  const sp = await searchParams;
  // Rendered per request (after searchParams), never in the static shell, so
  // the sign-in mode always reflects the running configuration.
  const intro = (text: string) => (
    <p className="text-muted-foreground mt-1.5 mb-7 text-sm leading-6">
      {text}
    </p>
  );
  if (authMode() === "oidc") {
    const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
    // Only this page's own keys: "__proto__" and friends must not resolve.
    const error =
      typeof sp.error === "string" && Object.hasOwn(SIGN_IN_ERRORS, sp.error)
        ? SIGN_IN_ERRORS[sp.error]
        : undefined;
    return (
      <div className="space-y-4">
        {intro("Sign in with your organisation account.")}
        {error ? (
          <p
            role="alert"
            className="bg-status-high-bg text-status-high rounded-xl p-3 text-sm"
          >
            {error}
          </p>
        ) : null}
        <a
          href={`/auth/login?next=${encodeURIComponent(next)}`}
          className="btn-primary w-full py-2.5"
        >
          Sign in with your organisation
        </a>
        <p className="text-muted-foreground text-sm">
          Access is limited to users an administrator has provisioned.
          Multi-factor authentication is required.
        </p>
      </div>
    );
  }
  return (
    <>
      {intro("Pick a role to look around, or use a reviewer password.")}
      <LoginForm
        next={typeof sp.next === "string" ? sp.next : "/"}
        quickEnabled={publicDemoEnabled() && gateConfig().configured}
      />
    </>
  );
}
