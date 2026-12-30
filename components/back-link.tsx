import { ChevronLeft } from "lucide-react";
import Link from "next/link";

/** The way back to the parent page, above a page header. */
export function BackLink({
  href,
  children,
}: {
  href: string;
  children: string;
}) {
  return (
    <Link
      href={href}
      className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -ml-1 flex w-fit items-center gap-1 rounded text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
    >
      <ChevronLeft size={16} aria-hidden="true" />
      {children}
    </Link>
  );
}
