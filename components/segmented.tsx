import Link from "next/link";

import { cn } from "@/lib/utils";

/** A row of mutually exclusive views. Each one is a real, shareable link. */
export function Segmented({
  label,
  items,
}: {
  label: string;
  items: { href: string; label: string; current: boolean }[];
}) {
  return (
    <nav
      aria-label={label}
      className="bg-muted flex w-fit max-w-full flex-wrap gap-0.5 rounded-xl p-1"
    >
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.current ? "page" : undefined}
          className={cn(
            "focus-visible:ring-ring rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none",
            item.current
              ? "bg-card text-foreground dark:bg-input shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
