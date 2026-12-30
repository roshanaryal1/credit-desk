import { demoRouteAllowed, type DemoPersona } from "@/lib/demo-personas";

export interface NavGroup {
  heading: string;
  items: { href: string; label: string }[];
}

const GROUPS: NavGroup[] = [
  {
    heading: "Work",
    items: [
      { href: "/", label: "Overview" },
      { href: "/queue", label: "Review queue" },
      { href: "/batches", label: "Invoice Check" },
      { href: "/watch", label: "Portfolio Watch" },
      { href: "/clients", label: "Clients" },
      { href: "/borrowing-base", label: "Borrowing base" },
    ],
  },
  {
    heading: "Assurance",
    items: [
      { href: "/trust", label: "Trust Panel" },
      { href: "/credit-memos", label: "Credit memos" },
      { href: "/audit", label: "Audit log" },
      { href: "/operations/sources", label: "Ingestion health" },
      { href: "/about", label: "About" },
    ],
  },
];

const ADMINISTRATION: NavGroup = {
  heading: "Administration",
  items: [{ href: "/admin/users", label: "Users and access" }],
};

/** The navigation one viewer may use. Never lists a route they cannot open. */
export function navGroups({
  persona,
  allowed,
  extra = [],
}: {
  persona: DemoPersona | null;
  /** Verified-identity mode: the exact routes this user may open. */
  allowed?: string[];
  /** Verified-identity mode: per-user links, such as granted clients. */
  extra?: NavGroup[];
}): NavGroup[] {
  const keep = (groups: NavGroup[], test: (href: string) => boolean) =>
    groups
      .map((group) => ({
        heading: group.heading,
        items: group.items.filter((item) => test(item.href)),
      }))
      .filter((group) => group.items.length > 0);

  if (allowed)
    return [
      // Extra groups are already scoped on the server (granted clients).
      ...extra,
      ...keep([...GROUPS, ADMINISTRATION], (href) => allowed.includes(href)),
    ];
  if (persona === null)
    return [
      { heading: "Credit Desk", items: [{ href: "/about", label: "About" }] },
    ];
  if (persona === "CLIENT")
    return [
      {
        heading: "Borrower",
        items: [
          { href: "/demo/client", label: "My facility" },
          { href: "/about", label: "About" },
        ],
      },
    ];
  return keep(GROUPS, (href) => demoRouteAllowed(persona, href));
}

export function isActivePath(pathname: string | null, href: string): boolean {
  if (pathname === null) return false;
  return href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(`${href}/`);
}

/** Where a page sits in the workspace, for the top bar. */
export function locationOf(
  pathname: string,
): { section: string; page: string } | null {
  for (const group of [...GROUPS, ADMINISTRATION])
    for (const item of group.items)
      if (isActivePath(pathname, item.href))
        return { section: group.heading, page: item.label };
  return pathname.startsWith("/demo/client")
    ? { section: "Borrower", page: "My facility" }
    : null;
}
