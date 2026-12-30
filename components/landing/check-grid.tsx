import { CHECK_LABELS } from "@/lib/checks/labels";
import type { CheckId } from "@/lib/checks/types";
import {
  BATCH_FINDINGS,
  BATCH_SIZE,
  FIRST_INVOICE_NUMBER,
} from "@/lib/landing/story";
import { cn } from "@/lib/utils";

const POSITIONS = Array.from({ length: BATCH_SIZE }, (_, i) => i);
const FLAGGED = [...new Set(BATCH_FINDINGS.map((f) => f.position))].sort(
  (a, b) => a - b,
);

/**
 * Every check against every invoice in one real batch. The grid is a picture;
 * the list below it says the same thing in words.
 */
export function CheckGrid() {
  return (
    <div>
      <div aria-hidden="true" className="flex flex-col gap-2 sm:gap-0">
        {(Object.keys(CHECK_LABELS) as CheckId[]).map((check) => (
          <div
            key={check}
            className="grid gap-0.5 sm:grid-cols-[13rem_1fr] sm:items-center sm:gap-0"
          >
            <span className="text-sm">{CHECK_LABELS[check]}</span>
            <div className="flex">
              {POSITIONS.map((position) => {
                const finding = BATCH_FINDINGS.find(
                  (f) => f.check === check && f.position === position,
                );
                return (
                  <span
                    key={position}
                    className={cn(
                      "flex h-5 flex-1 items-center justify-center sm:h-9",
                      FLAGGED.includes(position) && "bg-muted",
                    )}
                  >
                    <span
                      className={cn(
                        "rounded-full",
                        finding
                          ? "size-2.5 sm:size-4"
                          : "bg-input size-1 sm:size-1.5",
                        finding?.severity === "HIGH" && "bg-severity-high",
                        finding?.severity === "MEDIUM" && "bg-severity-medium",
                      )}
                    />
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <ul className="mt-10 grid gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
        {FLAGGED.map((position) => (
          <li key={position}>
            <p className="num font-medium">
              INV-{FIRST_INVOICE_NUMBER + position}
            </p>
            {BATCH_FINDINGS.filter((f) => f.position === position).map((f) => (
              <p
                key={f.check}
                className="text-muted-foreground mt-1 flex items-center gap-2 text-sm"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2 shrink-0 rounded-full",
                    f.severity === "HIGH"
                      ? "bg-severity-high"
                      : "bg-severity-medium",
                  )}
                />
                {CHECK_LABELS[f.check]}, {f.severity.toLowerCase()} severity
              </p>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
