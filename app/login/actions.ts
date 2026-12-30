"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import {
  AUTH_COOKIE,
  SESSION_TTL_SECONDS,
  gateConfig,
  safeEqual,
  signSession,
} from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import {
  DEMO_PERSONA_KEYS,
  DEMO_PERSONAS,
  demoRouteAllowed,
  type DemoPersona,
} from "@/lib/demo-personas";
import { MODE_COOKIE } from "@/lib/session";
import { parseDemoPersona } from "@/lib/demo-personas";
import {
  publicDemoEnabled,
  publicDemoName,
  PUBLIC_DEMO_TTL_SECONDS,
} from "@/lib/public-demo";
import { takeAll } from "@/lib/rate-limit";
import { clientIp, safeNext } from "@/lib/request";
import { authMode, oidcConfig } from "@/lib/identity/config";
import { resolveSession, revokeSessions } from "@/lib/identity/store";
import { SESSION_COOKIE } from "@/lib/identity/tokens";

const LoginSchema = z.object({
  password: z.string().min(1).max(200),
  name: z.string().trim().min(2, "Enter a name for the audit log.").max(60),
  next: z.string().max(500).optional(),
  persona: z.enum(DEMO_PERSONA_KEYS),
});

export interface LoginState {
  message?: string;
}

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;

export async function loginAction(
  _prev: LoginState,
  form: FormData,
): Promise<LoginState> {
  const parsed = LoginSchema.safeParse({
    password: form.get("password"),
    name: form.get("name"),
    next: form.get("next") ?? undefined,
    persona: form.get("persona"),
  });
  if (!parsed.success)
    return { message: parsed.error.issues[0]?.message ?? "Check the form." };

  const gate = gateConfig();
  if (!gate.configured)
    return { message: "Sign-in is not configured on this deployment." };

  const ip = clientIp(await headers());
  const db = await getDb();
  // Each attempt is reserved atomically before the password is checked, so
  // concurrent guesses cannot exceed the limit.
  const allowed = await takeAll(
    db,
    [
      {
        key: `login:${ip}`,
        max: LOGIN_MAX_ATTEMPTS,
        windowMs: LOGIN_WINDOW_MS,
      },
    ],
    "login",
  );
  if (!allowed)
    return { message: "Too many attempts. Try again in 15 minutes." };
  if (!(await safeEqual(parsed.data.password, gate.password))) {
    return { message: "That password is not right." };
  }

  const token = await signSession(
    {
      sid: crypto.randomUUID(),
      name: parsed.data.name,
      persona: parsed.data.persona,
      exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
    },
    gate.secret,
  );
  const jar = await cookies();
  // A new session starts in shadow mode (SPEC 9.1).
  jar.delete(MODE_COOKIE);
  jar.set(AUTH_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  redirect(destinationFor(parsed.data.persona, parsed.data.next));
}

/** The requested same-site page if this persona may open it, else its home. */
function destinationFor(persona: DemoPersona, next: string | undefined) {
  const requested = safeNext(next);
  const path = new URL(requested, "https://demo.invalid").pathname;
  return demoRouteAllowed(persona, path)
    ? requested
    : DEMO_PERSONAS[persona].home;
}

/**
 * One-click public sessions: opt-in, synthetic-only, signed and short-lived.
 * They carry the same synthetic permissions as their perspective; the shared
 * reviewer password is never sent to the browser.
 */
export async function quickDemoAction(
  _prev: LoginState,
  form: FormData,
): Promise<LoginState> {
  const persona = parseDemoPersona(form.get("persona"));
  if (!persona) return { message: "Choose one of the listed demo accounts." };
  const gate = gateConfig();
  if (!publicDemoEnabled() || !gate.configured) {
    return { message: "One-click demo access is not enabled here." };
  }

  const ip = clientIp(await headers());
  const allowed = await takeAll(
    await getDb(),
    [{ key: `quick-demo:${ip}`, max: 30, windowMs: LOGIN_WINDOW_MS }],
    "quick-demo",
  );
  if (!allowed) {
    return { message: "Too many demo sign-ins. Please try again later." };
  }

  const token = await signSession(
    {
      sid: crypto.randomUUID(),
      name: publicDemoName(persona),
      persona,
      publicDemo: true,
      publicWrites: true,
      exp: Math.floor(Date.now() / 1000) + PUBLIC_DEMO_TTL_SECONDS,
    },
    gate.secret,
  );
  const jar = await cookies();
  jar.delete(MODE_COOKIE);
  jar.set(AUTH_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: PUBLIC_DEMO_TTL_SECONDS,
  });
  const next = form.get("next");
  redirect(
    typeof next === "string" && next.length <= 500
      ? destinationFor(persona, next)
      : DEMO_PERSONAS[persona].home,
  );
}

/**
 * Both exits clear this browser's demo cookies. Switching focuses the demo
 * picker; signing out returns to the normal login landing page.
 */
export async function logoutAction(formData?: FormData) {
  const jar = await cookies();
  if (authMode() === "oidc") {
    // Revoke server-side so a copied cookie stops working immediately (#109).
    const db = await getDb();
    const now = new Date();
    const oidc = oidcConfig();
    const session = await resolveSession(
      db,
      jar.get(SESSION_COOKIE)?.value,
      now,
      {
        tenantId: oidc.tenantId,
        issuer: oidc.issuer.href,
      },
    );
    if (session)
      await revokeSessions(
        db,
        { sessionId: session.sessionId },
        "SIGN_OUT",
        `user:${session.userId}`,
        now,
      );
    jar.delete(SESSION_COOKIE);
    jar.delete(MODE_COOKIE);
    redirect("/login");
  }
  jar.delete(AUTH_COOKIE);
  jar.delete(MODE_COOKIE);
  if (formData?.get("intent") === "switch") redirect("/login#quick-demo-title");
  redirect("/login");
}
