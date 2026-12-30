"use client";

import { useEffect } from "react";

// Contains a failing page inside the app frame instead of the framework
// default. The digest lets an operator match the server log entry.
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <section
      role="alert"
      className="flex flex-col gap-3 py-12"
      aria-labelledby="error-title"
    >
      <h1
        id="error-title"
        className="text-[1.75rem] leading-9 font-semibold tracking-[-0.025em]"
      >
        Something went wrong
      </h1>
      <p className="text-muted-foreground max-w-prose">
        This section could not be loaded. No decision or record was changed.
        {error.digest ? ` Reference: ${error.digest}.` : null}
      </p>
      <p>
        <button
          type="button"
          onClick={reset}
          className="text-primary underline underline-offset-4"
        >
          Try again
        </button>
      </p>
    </section>
  );
}
