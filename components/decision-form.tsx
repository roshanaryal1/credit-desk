"use client";

import { useActionState, useId, useState } from "react";

import { decideAction, type DecideState } from "@/app/actions";
import {
  HIGH_RISK_REASON_MESSAGE,
  MIN_REASON_CHARACTERS,
  meetsReasonMinimum,
} from "@/lib/trust/reason";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "APPROVE", label: "Approve" },
  { value: "HOLD", label: "Hold" },
  { value: "REJECT", label: "Reject" },
] as const;

export function DecisionForm({
  invoiceId,
  reviewVersion,
  hasHighRiskFindings,
}: {
  invoiceId: string;
  reviewVersion: string;
  hasHighRiskFindings: boolean;
}) {
  const [state, action, pending] = useActionState<DecideState, FormData>(
    decideAction,
    { status: "idle" },
  );
  const [choice, setChoice] = useState<string>("");
  // One key per form render: a double submit is saved once (SPEC 9.3).
  const [key] = useState(() => crypto.randomUUID());
  const reasonId = useId();
  const isHighRiskOverride = choice === "APPROVE" && hasHighRiskFindings;
  const needsReason =
    choice === "HOLD" || choice === "REJECT" || isHighRiskOverride;

  // Recheck the current value when the decision changes or the analyst types.
  function validateReason(field: HTMLTextAreaElement | null) {
    field?.setCustomValidity(
      isHighRiskOverride && !meetsReasonMinimum(field.value)
        ? HIGH_RISK_REASON_MESSAGE
        : "",
    );
  }

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <input type="hidden" name="reviewVersion" value={reviewVersion} />
      <input type="hidden" name="idempotencyKey" value={key} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Your decision</legend>
        <div className="bg-muted grid grid-cols-3 gap-0.5 rounded-xl p-1">
          {OPTIONS.map((o) => (
            <label
              key={o.value}
              className={cn(
                "has-[:focus-visible]:ring-ring cursor-pointer rounded-lg px-3 py-1.5 text-center text-sm font-medium transition-colors has-[:focus-visible]:ring-2",
                choice === o.value
                  ? "bg-card text-foreground dark:bg-input shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <input
                type="radio"
                name="decision"
                value={o.value}
                className="sr-only"
                checked={choice === o.value}
                onChange={() => setChoice(o.value)}
                required
              />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-1">
        <label htmlFor={reasonId} className="text-sm font-medium">
          Reason{" "}
          {isHighRiskOverride
            ? "(required, HIGH-risk override)"
            : needsReason
              ? "(required)"
              : "(optional)"}
        </label>
        <textarea
          ref={validateReason}
          onInput={(event) => validateReason(event.currentTarget)}
          id={reasonId}
          name="reason"
          rows={3}
          required={needsReason}
          minLength={needsReason ? MIN_REASON_CHARACTERS : undefined}
          aria-invalid={state.fieldErrors?.reason ? true : undefined}
          aria-describedby={
            state.fieldErrors?.reason ? `${reasonId}-error` : undefined
          }
          className="field focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none"
          placeholder={
            needsReason
              ? isHighRiskOverride
                ? HIGH_RISK_REASON_MESSAGE
                : "What would change your mind?"
              : "Anything worth noting for the record"
          }
        />
        {state.fieldErrors?.reason ? (
          <p id={`${reasonId}-error`} className="text-destructive text-sm">
            {state.fieldErrors.reason}
          </p>
        ) : null}
      </div>
      <button
        type="submit"
        disabled={pending || !choice}
        className="btn-primary"
      >
        {pending ? "Saving..." : "Save decision"}
      </button>
      <p
        role="status"
        aria-live="polite"
        className={cn(
          "text-sm",
          state.status === "error"
            ? "text-destructive"
            : "text-muted-foreground",
        )}
      >
        {state.message}
      </p>
    </form>
  );
}
