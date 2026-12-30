import { Check } from "lucide-react";

import { Chip } from "@/components/chips";

/**
 * A still of the review panel for the sign-in page. The figures are those of
 * INV-40223 in the seeded book, so the preview matches what a visitor finds.
 * Hidden from assistive technology: the text beside it says what it shows.
 */
export function SignInPreview() {
  return (
    <div
      aria-hidden="true"
      className="surface mt-10 hidden max-w-lg p-5 select-none sm:block"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-medium">INV-40223</p>
          <p className="text-muted-foreground text-sm">
            Bellbird Hospitality Ltd
          </p>
        </div>
        <Chip tone="high">High risk</Chip>
      </div>
      <dl className="num mt-5 grid grid-cols-3 gap-4 text-sm">
        {[
          ["Submitted", "$4,229.61"],
          ["Ledger", "$3,253.55"],
          ["Difference", "$976.06"],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd className="mt-1 text-lg font-semibold tracking-[-0.02em]">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <ul className="text-muted-foreground mt-5 flex flex-col gap-2 border-t pt-4 text-sm">
        {[
          ["Amount differs from the client ledger", "led_0705"],
          ["Credit note recorded against the invoice", "cn_0001"],
        ].map(([text, id]) => (
          <li key={id} className="flex items-center gap-2.5">
            <Check size={15} className="text-status-clear shrink-0" />
            <span className="flex-1">{text}</span>
            <span className="bg-muted rounded-md px-1.5 py-0.5 font-mono text-xs">
              {id}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
