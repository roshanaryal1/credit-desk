import { cookies } from "next/headers";
import { ArrowLeftRight, LogOut } from "lucide-react";

import { logoutAction } from "@/app/login/actions";
import { AUTH_COOKIE } from "@/lib/auth";
import { currentAnalyst } from "@/lib/session";
import { currentDemoPersona } from "@/lib/demo-session";
import { publicDemoName } from "@/lib/public-demo";
import { DEMO_PERSONAS } from "@/lib/demo-personas";
import { currentSession } from "@/lib/identity/current";

/**
 * Account and exit controls, at the foot of the sidebar from md up and of the
 * workspace menu panel on narrow screens.
 */
export async function SignOut() {
  const session = await currentSession();
  if (session) return <VerifiedAccount session={session} />;
  const jar = await cookies();
  if (!jar.get(AUTH_COOKIE)) return null;
  const analyst = await currentAnalyst();
  const persona = await currentDemoPersona();

  const role = persona ? DEMO_PERSONAS[persona].label : "Unverified";

  return (
    <section aria-label="Current demo account" className="border-t pt-3">
      <Identity
        name={role}
        detail={
          persona && analyst.displayName === publicDemoName(persona)
            ? "Demo role, not verified"
            : `${analyst.displayName}, not verified`
        }
      />
      <div className="mt-2 grid grid-cols-2 gap-1">
        <form action={logoutAction}>
          <button
            type="submit"
            name="intent"
            value="switch"
            className={exitButton}
          >
            <ArrowLeftRight size={14} aria-hidden="true" />
            Switch role
          </button>
        </form>
        <form action={logoutAction}>
          <button type="submit" className={exitButton}>
            <LogOut size={14} aria-hidden="true" />
            Sign out
          </button>
        </form>
      </div>
    </section>
  );
}

const exitButton =
  "text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring flex w-full items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:outline-none";

function Identity({ name, detail }: { name: string; detail: string }) {
  return (
    <div className="flex items-center gap-2.5 px-2">
      <span
        aria-hidden="true"
        className="bg-accent text-primary flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
      >
        {name.slice(0, 1).toUpperCase()}
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="text-muted-foreground truncate text-xs">{detail}</p>
      </div>
    </div>
  );
}

async function VerifiedAccount({
  session,
}: {
  session: NonNullable<Awaited<ReturnType<typeof currentSession>>>;
}) {
  const roles = session.identity.roles
    .map((role) => role.replace("_", " ").toLowerCase())
    .join(", ");
  return (
    <section aria-label="Current account" className="border-t pt-3">
      <Identity name={session.displayName} detail={session.email} />
      <p className="text-muted-foreground mt-1 truncate px-2 text-xs capitalize">
        {roles || "No role assigned"} · verified
      </p>
      <form action={logoutAction} className="mt-2">
        <button type="submit" className={exitButton}>
          <LogOut size={14} aria-hidden="true" />
          Sign out
        </button>
      </form>
    </section>
  );
}
