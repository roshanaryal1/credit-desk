"use client";

import {
  Activity,
  Building2,
  ClipboardList,
  DatabaseZap,
  FileCheck2,
  FileText,
  Info,
  Landmark,
  LayoutGrid,
  ScrollText,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import type { DemoPersona } from "@/lib/demo-personas";
import { isActivePath, navGroups, type NavGroup } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  "/": LayoutGrid,
  "/queue": ClipboardList,
  "/batches": FileCheck2,
  "/watch": Activity,
  "/clients": Building2,
  "/borrowing-base": Landmark,
  "/trust": ShieldCheck,
  "/credit-memos": FileText,
  "/audit": ScrollText,
  "/operations/sources": DatabaseZap,
  "/about": Info,
  "/admin/users": Users,
  "/demo/client": Landmark,
};

export function Nav({
  persona,
  allowed,
  extra,
}: {
  persona: DemoPersona | null;
  allowed?: string[];
  extra?: NavGroup[];
}) {
  return (
    <NavList
      pathname={usePathname()}
      groups={navGroups({ persona, allowed, extra })}
    />
  );
}

/**
 * Static fallback while the session streams in. It names no persona, so the
 * prerendered shell never shows (or prefetches) links a persona cannot open.
 */
export function NavFallback() {
  return <NavList pathname={null} groups={navGroups({ persona: null })} />;
}

function NavList({
  pathname,
  groups,
}: {
  pathname: string | null;
  groups: NavGroup[];
}) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-5">
      {groups.map((group) => (
        <div
          key={group.heading}
          role="group"
          className="flex flex-col gap-0.5"
          aria-label={group.heading}
        >
          <p className="text-muted-foreground px-2.5 pb-1 text-xs font-medium">
            {group.heading}
          </p>
          {group.items.map((item) => {
            const active = isActivePath(pathname, item.href);
            const Icon = ICONS[item.href] ?? Building2;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm break-words transition-colors",
                  "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
                  active
                    ? "bg-accent text-foreground font-medium"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon
                  size={17}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className={cn("shrink-0", active && "text-primary")}
                />
                {item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
