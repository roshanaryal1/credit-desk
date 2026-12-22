import "server-only";

import { cookies } from "next/headers";
import { connection } from "next/server";

import {
  AUTH_COOKIE,
  DEV_SESSION_COOKIE,
  gateConfig,
  type SessionPayload,
  verifySession,
} from "@/lib/auth";
import { demoCanWrite } from "@/lib/demo-personas";
import { authMode } from "@/lib/identity/config";
import { currentSession } from "@/lib/identity/current";
import { publicDemoScope } from "@/lib/public-demo";
import type { Analyst } from "@/lib/trust/decide";

// The current analyst, from the signed session cookie. Attribution is
// self-declared at sign-in, not authenticated (SPEC 11, X21).

export const MODE_COOKIE = "cd_mode";

type CookieJar = Awaited<ReturnType<typeof cookies>>;

function reviewMode(jar: CookieJar): Analyst["mode"] {
  return jar.get(MODE_COOKIE)?.value === "ASSIST" ? "ASSIST" : "SHADOW";
}

function demoAnalyst(jar: CookieJar, session: SessionPayload | null): Analyst {
  return {
    sessionId:
      session?.sid ?? jar.get(DEV_SESSION_COOKIE)?.value ?? "local-dev",
    displayName: session?.name || "Local analyst",
    mode: reviewMode(jar),
    sandbox: publicDemoScope(session),
  };
}

export async function currentAnalyst(): Promise<Analyst | null> {
  await connection();
  const jar = await cookies();
  if (authMode() === "oidc") {
    // Attribution comes from the verified, provisioned user (#109).
    const session = await currentSession();
    return (
      session && {
        sessionId: session.sessionId,
        displayName: session.displayName,
        mode: reviewMode(jar),
      }
    );
  }
  const gate = gateConfig();
  if (!gate.enforce) return demoAnalyst(jar, null);
  if (!gate.configured) return null;
  const session = await verifySession(jar.get(AUTH_COOKIE)?.value, gate.secret);
  return session && demoAnalyst(jar, session);
}

/**
 * Authorize and attribute a write from the same verified session. The
 * development identity is available only with the password gate disabled.
 */
export async function writingAnalyst(): Promise<Analyst | null> {
  await connection();
  const jar = await cookies();
  if (authMode() === "oidc") {
    const session = await currentSession();
    if (!session?.identity.roles.includes("ANALYST")) return null;
    return {
      sessionId: session.sessionId,
      displayName: session.displayName,
      mode: reviewMode(jar),
    };
  }
  const gate = gateConfig();
  if (!gate.enforce) return demoAnalyst(jar, null);
  if (!gate.configured) return null;
  const session = await verifySession(jar.get(AUTH_COOKIE)?.value, gate.secret);
  if (!session || !demoCanWrite(session.persona ?? "ANALYST")) return null;
  // Keep the original read-only public tokens read-only after rollout.
  if (session.publicDemo && !session.publicWrites) return null;
  return demoAnalyst(jar, session);
}
