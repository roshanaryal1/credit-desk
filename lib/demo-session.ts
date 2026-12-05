import "server-only";

import { cookies } from "next/headers";
import { connection } from "next/server";

import { AUTH_COOKIE, gateConfig, verifySession } from "@/lib/auth";
import { authMode } from "@/lib/identity/config";
import { publicDemoScope } from "@/lib/public-demo";
import { writingAnalyst } from "@/lib/session";
import { parseDemoPersona, type DemoPersona } from "@/lib/demo-personas";

/** Scope comes only from the verified password-mode session, never the request body. */
export async function currentPublicDemoScope() {
  if (authMode() === "oidc") return undefined;
  const gate = gateConfig();
  if (!gate.configured) return undefined;
  return publicDemoScope(
    await verifySession((await cookies()).get(AUTH_COOKIE)?.value, gate.secret),
  );
}

/** Demo perspectives are self-selected; they never grant real tenant rights. */
export async function currentDemoPersona(): Promise<DemoPersona | null> {
  await connection();
  // Verified identities use roles, never self-selected demo perspectives.
  if (authMode() === "oidc") return null;
  const gate = gateConfig();
  if (!gate.enforce) return "ANALYST";
  if (!gate.configured) return null;
  const session = await verifySession(
    (await cookies()).get(AUTH_COOKIE)?.value,
    gate.secret,
  );
  return session ? (parseDemoPersona(session.persona) ?? "ANALYST") : null;
}

/** Every write action checks signed session provenance, not only role labels. */
export async function canPerformDemoWrite(): Promise<boolean> {
  return (await writingAnalyst()) !== null;
}
