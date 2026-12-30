"use client";

import { Check, X } from "lucide-react";
import { useEffect, useState } from "react";

import { EXAMPLE_RECORDS, sealChain } from "@/lib/landing/seal";
import { cn } from "@/lib/utils";

/**
 * Three linked records and the checksums they were saved with. Editing the
 * first one recomputes the chain in the browser with the product's formula.
 */
export function TamperDemo({ saved }: { saved: string[] }) {
  const original = EXAMPLE_RECORDS[0]!.reason;
  const [reason, setReason] = useState(original);
  const [sums, setSums] = useState(saved);

  useEffect(() => {
    let current = true;
    const [first, ...rest] = EXAMPLE_RECORDS;
    void sealChain([{ ...first!, reason }, ...rest]).then((next) => {
      if (current) setSums(next);
    });
    return () => {
      current = false;
    };
  }, [reason]);

  const matching = sums.filter((sum, i) => sum === saved[i]).length;

  return (
    <div>
      <ol className="flex flex-col">
        {EXAMPLE_RECORDS.map((record, i) => {
          const ok = sums[i] === saved[i];
          return (
            <li key={record.invoice} className="flex flex-col">
              {i > 0 ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "ml-8 h-6 border-l-2 transition-colors",
                    ok ? "border-status-clear" : "border-severity-high",
                  )}
                />
              ) : null}
              <div
                className={cn(
                  "surface grid gap-x-6 gap-y-3 p-5 transition-colors sm:grid-cols-[6rem_minmax(0,1fr)_auto] sm:items-center",
                  !ok && "border-severity-high",
                )}
              >
                <div>
                  <p className="num font-medium">{record.invoice}</p>
                  <p className="text-muted-foreground text-sm">
                    {record.decision}
                  </p>
                </div>
                {i === 0 ? (
                  <label className="text-sm">
                    <span className="sr-only">
                      Reason saved with {record.invoice}
                    </span>
                    <input
                      value={reason}
                      maxLength={120}
                      spellCheck={false}
                      autoComplete="off"
                      onChange={(event) => setReason(event.target.value)}
                      className="field focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none"
                    />
                  </label>
                ) : (
                  <p className="text-sm">{record.reason}</p>
                )}
                <p
                  className={cn(
                    "flex items-center gap-2 text-sm font-medium",
                    ok ? "text-status-clear" : "text-destructive",
                  )}
                >
                  {ok ? (
                    <Check size={16} aria-hidden="true" />
                  ) : (
                    <X size={16} aria-hidden="true" />
                  )}
                  <span className="font-mono" title={sums[i]}>
                    {sums[i]!.slice(0, 10)}
                  </span>
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="mt-5 flex min-h-9 flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm">
          {matching === saved.length
            ? "All three checksums match what was saved."
            : "Checksums no longer match, starting at INV-40223."}
        </p>
        {reason !== original ? (
          <button
            type="button"
            onClick={() => setReason(original)}
            className="btn-secondary"
          >
            Put it back
          </button>
        ) : null}
      </div>
    </div>
  );
}
