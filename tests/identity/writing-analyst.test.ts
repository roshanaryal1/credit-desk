import { afterEach, describe, expect, it, vi } from "vitest";

import type { ResolvedSession } from "@/lib/identity/store";

const state = vi.hoisted(() => ({
  session: null as ResolvedSession | null,
  sequence: [] as (ResolvedSession | null)[],
}));
vi.mock("@/lib/identity/current", () => ({
  currentSession: async () =>
    state.sequence.length ? state.sequence.shift() : state.session,
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));

const { writingAnalyst } = await import("@/lib/session");

const verifiedAnalyst: ResolvedSession = {
  sessionId: "ses_abc",
  userId: "user_abc",
  displayName: "Ana Lyst",
  email: "analyst@example.test",
  identity: {
    subject: "analyst",
    tenantId: "credit-desk-test",
    clientGrants: ["client1"],
    roles: ["ANALYST"],
    mfaSatisfied: false,
    issuer: "https://idp.example.test",
    authenticatedUntilMs: Date.now() + 60_000,
  },
};

afterEach(() => {
  vi.unstubAllEnvs();
  state.session = null;
  state.sequence = [];
});

describe("write attribution in identity mode (#109)", () => {
  it("refuses to attribute a write without a verified session", async () => {
    vi.stubEnv("AUTH_MODE", "oidc");
    expect(await writingAnalyst()).toBeNull();
  });
  it("attributes a write to the verified user and session", async () => {
    vi.stubEnv("AUTH_MODE", "oidc");
    state.session = verifiedAnalyst;
    expect(await writingAnalyst()).toEqual({
      sessionId: "ses_abc",
      displayName: "Ana Lyst",
      mode: "SHADOW",
    });
  });
  it("never falls back to an unverified actor when the session ends mid-write", async () => {
    vi.stubEnv("AUTH_MODE", "oidc");
    // A live session on the first lookup, revoked on any later one.
    state.sequence = [verifiedAnalyst, null];
    const actor = await writingAnalyst();
    expect(actor?.displayName).toBe("Ana Lyst");
    expect(actor?.sessionId).toBe("ses_abc");
    expect(state.sequence).toEqual([null]);
  });
  it("refuses to authorize a verified user without the analyst role", async () => {
    vi.stubEnv("AUTH_MODE", "oidc");
    state.session = {
      ...verifiedAnalyst,
      identity: { ...verifiedAnalyst.identity, roles: ["CHECKER"] },
    };
    expect(await writingAnalyst()).toBeNull();
  });
});
