"use client";

// Last resort when the root layout itself fails. It replaces the whole
// document, so it carries its own html and body and no app styles.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en-NZ">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "2rem" }}>
        <main role="alert">
          <h1>Credit Desk is unavailable</h1>
          <p>
            The application could not load. No decision or record was changed.
            {error.digest ? ` Reference: ${error.digest}.` : null}
          </p>
          <button type="button" onClick={reset}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
