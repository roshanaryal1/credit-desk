import { cn } from "@/lib/utils";

/** Product mark: a record with its verified line. Decorative beside the name. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      aria-hidden="true"
      className={cn("size-7 shrink-0", className)}
    >
      <rect width="28" height="28" rx="8" className="fill-primary" />
      <path
        d="M8 9.5h12M8 14h5"
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        className="stroke-primary-foreground opacity-55"
      />
      <path
        d="m11.5 18.25 2.75 2.5L20 14.5"
        fill="none"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-primary-foreground"
      />
    </svg>
  );
}
