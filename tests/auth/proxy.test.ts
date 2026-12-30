import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { AUTH_COOKIE, signSession } from "@/lib/auth";
import { config, proxy } from "@/proxy";

const SECRET = "s".repeat(48);
const saved = { ...process.env };

beforeAll(() => {
  process.env.DEMO_PASSWORD = "synthetic-test-password";
  process.env.SESSION_SECRET = SECRET;
});
afterAll(() => {
  process.env = saved;
});

async function request(
  path: string,
  init: { persona?: "ANALYST" | "CLIENT"; exp?: number; action?: boolean },
) {
  const headers = new Headers();
  if (init.action) headers.set("next-action", "7f0000000000000000000000000000");
  if (init.persona) {
    const token = await signSession(
      {
        sid: "11111111-1111-4111-8111-111111111111",
        name: "Test",
        persona: init.persona,
        exp: init.exp ?? Math.floor(Date.now() / 1000) + 600,
      },
      SECRET,
    );
    headers.set("cookie", `${AUTH_COOKIE}=${token}`);
  }
  return proxy(
    new NextRequest(`http://localhost${path}`, {
      method: init.action ? "POST" : "GET",
      headers,
    }),
  );
}

describe("proxy redirects for server actions (#199)", () => {
  const invoice = "/batches/bat_0008?invoice=inv_0222";

  it("tells an expired session's action to navigate to sign-in", async () => {
    const res = await request(invoice, {
      persona: "ANALYST",
      exp: 1,
      action: true,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-action-redirect")).toBe(
      `/login?next=${encodeURIComponent(invoice)};push`,
    );
    expect(res.headers.get("x-middleware-next")).toBeNull();
    expect(await res.text()).toBe("");
  });

  it("sends an action from a persona without route access to its home", async () => {
    const res = await request(invoice, { persona: "CLIENT", action: true });
    expect(res.headers.get("x-action-redirect")).toBe("/demo/client;push");
    expect(res.headers.get("x-middleware-next")).toBeNull();
  });

  it("keeps HTTP redirects for page navigations", async () => {
    const expired = await request(invoice, { persona: "ANALYST", exp: 1 });
    expect(expired.status).toBe(307);
    expect(expired.headers.get("location")).toContain("/login?next=");
    expect(expired.headers.get("x-action-redirect")).toBeNull();
    const client = await request(invoice, { persona: "CLIENT" });
    expect(client.status).toBe(307);
    expect(new URL(client.headers.get("location")!).pathname).toBe(
      "/demo/client",
    );
  });

  it("lets an allowed session's action through to its own guard", async () => {
    const res = await request(invoice, { persona: "ANALYST", action: true });
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.headers.get("x-action-redirect")).toBeNull();
  });
});

describe("public page", () => {
  const path = (res: Response) =>
    new URL(res.headers.get("location")!, "http://localhost").pathname;

  it("shows a first visit what the product is before asking for sign-in", async () => {
    const res = await request("/", {});
    expect(res.status).toBe(307);
    expect(path(res)).toBe("/welcome");
  });

  it("serves the public page without a session", async () => {
    const res = await request("/welcome", {});
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("opens only that page, not paths that start with its name", async () => {
    const res = await request("/welcome-admin", {});
    expect(path(res)).toBe("/login");
  });

  it("sends an expired session and a deep link to sign-in, not the public page", async () => {
    expect(path(await request("/", { persona: "ANALYST", exp: 1 }))).toBe(
      "/login",
    );
    expect(path(await request("/queue", {}))).toBe("/login");
  });

  it("does not answer a signed-out server action with the public page", async () => {
    const res = await request("/", { action: true });
    expect(res.headers.get("x-action-redirect")).toBe("/login?next=%2F;push");
  });

  it("leaves a signed-in visitor on the workbench", async () => {
    const res = await request("/", { persona: "ANALYST" });
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("does not exist where verified identity is required", async () => {
    vi.stubEnv("AUTH_MODE", "oidc");
    try {
      const res = await request("/welcome", {});
      expect(res.status).toBe(404);
      expect(res.headers.get("x-middleware-next")).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("proxy matcher", () => {
  const matches = (path: string) =>
    config.matcher.some((m) => new RegExp(`^${m}$`).test(path));

  it("leaves robots.txt and static assets public so crawlers can read the policy", () => {
    expect(matches("/robots.txt")).toBe(false);
    expect(matches("/favicon.ico")).toBe(false);
    expect(matches("/icon.svg")).toBe(false);
    expect(matches("/_next/static/chunk.js")).toBe(false);
  });

  it("still gates application pages", () => {
    expect(matches("/")).toBe(true);
    expect(matches("/queue")).toBe(true);
    expect(matches("/login")).toBe(true);
  });
});

describe("not-found handling (#228)", () => {
  it("returns 404 for an unknown URL instead of redirecting to the persona home", async () => {
    const res = await request("/does-not-exist", { persona: "ANALYST" });
    expect(res.status).toBe(404);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-middleware-rewrite")).toContain(
      "/_not-found-page",
    );
  });

  it("still sends an unauthenticated visitor to sign-in for a known route", async () => {
    const res = await request("/queue", {});
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/login?next=");
  });

  it("returns 404 before streaming for a record that does not exist", async () => {
    for (const path of [
      "/clients/nope",
      "/credit-memos/nope",
      "/batches/bat_missing",
      "/trust/replay/dec_missing",
      "/clients/%E0%A4%A",
    ]) {
      const res = await request(path, { persona: "ANALYST" });
      expect(res.status, path).toBe(404);
    }
  });

  it("lets unscoped pages through without a record lookup", async () => {
    const res = await request("/queue", { persona: "ANALYST" });
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });
});
