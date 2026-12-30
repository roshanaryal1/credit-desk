import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <section className="flex flex-col gap-3 py-12" aria-labelledby="nf-title">
      <h1
        id="nf-title"
        className="text-[1.75rem] leading-9 font-semibold tracking-[-0.025em]"
      >
        Page not found
      </h1>
      <p className="text-muted-foreground max-w-prose">
        This page or record does not exist, or you do not have access to it.
      </p>
      <p>
        <Link href="/" className="text-primary underline underline-offset-4">
          Go to the start page
        </Link>
      </p>
    </section>
  );
}
