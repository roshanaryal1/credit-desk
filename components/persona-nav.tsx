import { CommandMenu } from "@/components/command-menu";
import { Nav } from "@/components/nav";
import { getDb } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { demoRouteAllowed } from "@/lib/demo-personas";
import { currentDemoPersona } from "@/lib/demo-session";
import { currentSession } from "@/lib/identity/current";
import { identityRouteAllowed } from "@/lib/identity/policy";
import { navGroups, type NavGroup } from "@/lib/navigation";

const NAV_ROUTES = [
  "/",
  "/queue",
  "/batches",
  "/watch",
  "/clients",
  "/borrowing-base",
  "/trust",
  "/credit-memos",
  "/audit",
  "/operations/sources",
  "/admin/users",
  "/about",
];

async function clientLinks() {
  const db = await getDb();
  return db
    .select({ id: t.clients.id, name: t.clients.name })
    .from(t.clients)
    .orderBy(t.clients.name);
}

const clientGroup = (
  heading: string,
  clients: { id: string; name: string }[],
): NavGroup => ({
  heading,
  items: clients.map((c) => ({ href: `/clients/${c.id}`, label: c.name })),
});

export async function PersonaNav() {
  const session = await currentSession();
  if (session) {
    const clients = await clientLinks();
    const grants = session.identity.clientGrants;
    const portfolio =
      clients.length > 0 && clients.every((c) => grants.includes(c.id));
    const roleRoutes = NAV_ROUTES.filter((href) =>
      identityRouteAllowed(session.identity.roles, href),
    );
    // Partial grants see their own clients; portfolio pages need every client.
    const allowed = portfolio
      ? roleRoutes
      : roleRoutes.filter(
          (href) => href === "/about" || href === "/admin/users",
        );
    const granted = identityRouteAllowed(session.identity.roles, "/clients")
      ? clients.filter((c) => grants.includes(c.id))
      : [];
    const extra =
      portfolio || granted.length === 0
        ? []
        : [clientGroup("Your clients", granted)];
    return (
      <>
        <CommandMenu
          groups={[
            ...navGroups({ persona: null, allowed, extra }),
            ...(portfolio && granted.length > 0
              ? [clientGroup("Client", granted)]
              : []),
          ]}
        />
        <Nav persona={null} allowed={allowed} extra={extra} />
      </>
    );
  }
  const persona = await currentDemoPersona();
  // Signed-out visitors (the login page) see only public links.
  if (persona === null) return <Nav persona={null} />;
  const clients = demoRouteAllowed(persona, "/clients")
    ? await clientLinks()
    : [];
  return (
    <>
      <CommandMenu
        groups={[
          ...navGroups({ persona }),
          ...(clients.length > 0 ? [clientGroup("Client", clients)] : []),
        ]}
      />
      <Nav persona={persona} />
    </>
  );
}
