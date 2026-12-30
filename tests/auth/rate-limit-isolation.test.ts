import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vitest";

import { incidentAction, rerunAgentAction } from "@/app/actions";
import { GET as startOidc } from "@/app/auth/login/route";
import { loginAction, quickDemoAction } from "@/app/login/actions";
import { AUTH_COOKIE } from "@/lib/auth";
import { createMemoryDb, type Db } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { DEMO_PATH } from "@/lib/landing/story";
import { LOGIN_COOKIE } from "@/lib/identity/tokens";
import { hitsSince } from "@/lib/rate-limit";

const mocks = vi.hoisted(() => ({
  address: "",
  sessionId: "",
  setCookie: vi.fn(),
  afterResponse: [] as (() => Promise<void>)[],
  runAgent: vi.fn(async () => ({ status: "PASSED" })),
  scheduleAfter: vi.fn<(callback: () => Promise<void>) => void>(),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-vercel-forwarded-for": mocks.address }),
  cookies: async () => ({ delete: vi.fn(), set: mocks.setCookie }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: async () => {},
  after: mocks.scheduleAfter,
}));
vi.mock("@/lib/db/client", async (original) => ({
  ...(await original<typeof import("@/lib/db/client")>()),
  getDb: async () => db,
}));
vi.mock("@/lib/demo-session", () => ({
  canPerformDemoWrite: async () => true,
}));
vi.mock("@/lib/session", async (original) => ({
  ...(await original<typeof import("@/lib/session")>()),
  writingAnalyst: async () => ({
    sessionId: mocks.sessionId,
    displayName: "Synthetic analyst",
    mode: "SHADOW",
  }),
}));
vi.mock("@/lib/identity/current", () => ({
  analystMayWriteForClient: async () => true,
}));
vi.mock("@/lib/agent/runner", () => ({
  runAgentForInvoice: mocks.runAgent,
}));
vi.mock("@/lib/identity/oidc", () => ({
  beginSignIn: async () => ({
    url: new URL("https://id.example/authorize"),
    transaction: {
      state: "test-state",
      nonce: "test-nonce",
      codeVerifier: "test-verifier",
      next: "/",
      expiresAtMs: Date.now() + 60_000,
    },
  }),
}));

const PASSWORD = "synthetic-test-password";
const OTHER_ADDRESS = "198.51.100.1";
const USED_ADDRESS = "192.0.2.1";
let db: Db;

beforeAll(async () => {
  db = await createMemoryDb();
  await db.insert(t.clients).values({
    id: "rate-client",
    name: "Synthetic client",
    industry: "test",
    facilityLimitCents: 10_000,
    paymentTermsDays: 30,
  });
  await db.insert(t.debtors).values({
    id: "rate-debtor",
    clientId: "rate-client",
    name: "Synthetic debtor",
    nzbn: "9429000000001",
    firstSeenDate: "2026-01-01",
    creditBand: "A",
  });
  await db.insert(t.batches).values({
    id: "rate-batch",
    clientId: "rate-client",
    submittedDate: "2026-11-01",
    status: "PENDING",
  });
  await db.insert(t.invoices).values({
    id: "inv_rate_test",
    clientId: "rate-client",
    batchId: "rate-batch",
    debtorId: "rate-debtor",
    invoiceNumber: "INV-RATE-TEST",
    issueDate: "2026-11-01",
    dueDate: "2026-11-30",
    amountCents: 1000,
    description: "Synthetic invoice",
  });
  await db.insert(t.incidents).values({
    id: "rate-incident",
    incidentKey: "rate-incident",
    ruleId: "OVERDUE_FUNDED",
    clientId: "rate-client",
    severity: "HIGH",
    firstDetectedDate: "2026-11-01",
    lastDetectedDate: "2026-11-01",
  });
}, 30_000);

beforeEach(async () => {
  await db.delete(t.rateLimitEvents);
  mocks.address = OTHER_ADDRESS;
  mocks.sessionId = "fresh-session";
  mocks.afterResponse.length = 0;
  mocks.scheduleAfter.mockReset().mockImplementation((callback) => {
    mocks.afterResponse.push(callback);
  });
  mocks.setCookie.mockClear();
  mocks.runAgent.mockClear();
  vi.stubEnv("AUTH_MODE", "demo");
  vi.stubEnv("DEMO_PASSWORD", PASSWORD);
  vi.stubEnv("SESSION_SECRET", "s".repeat(48));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await db?.$client.close();
});

async function seedPriorUsage(
  operation: string,
  addressPrefix: string,
  sharedCount: number,
  addressLimit: number,
) {
  // Model persisted admission from distinct addresses without sending traffic.
  await db.insert(t.rateLimitEvents).values(
    Array.from({ length: sharedCount }, (_, index) => [
      { key: `${operation}:global` },
      {
        key: `${addressPrefix}:192.0.2.${1 + Math.floor(index / addressLimit)}`,
      },
    ]).flat(),
  );
}

function loginForm(password: string) {
  const form = new FormData();
  form.set("persona", "ANALYST");
  form.set("name", "Synthetic analyst");
  form.set("password", password);
  form.set("next", "/queue");
  return form;
}

it("admits the correct reviewer password from a fresh address", async () => {
  await seedPriorUsage("login", "login", 200, 10);
  mocks.address = USED_ADDRESS;
  await expect(loginAction({}, loginForm(PASSWORD))).resolves.toEqual({
    message: "Too many attempts. Try again in 15 minutes.",
  });
  mocks.address = OTHER_ADDRESS;
  await expect(loginAction({}, loginForm(PASSWORD))).rejects.toThrow(
    "redirect:/queue",
  );
  expect(mocks.setCookie).toHaveBeenCalledWith(
    AUTH_COOKIE,
    expect.any(String),
    expect.objectContaining({ httpOnly: true }),
  );
});

it("limits one-click sign-in only at the used address", async () => {
  vi.stubEnv("PUBLIC_DEMO_ENABLED", "1");
  vi.stubEnv("CREDIT_DESK_DATA_CLASSIFICATION", "SYNTHETIC");
  await seedPriorUsage("quick-demo", "quick-demo", 1500, 30);
  const form = loginForm(PASSWORD);
  mocks.address = USED_ADDRESS;
  await expect(quickDemoAction({}, form)).resolves.toEqual({
    message: "Too many demo sign-ins. Please try again later.",
  });
  mocks.address = OTHER_ADDRESS;
  await expect(quickDemoAction({}, form)).rejects.toThrow("redirect:/queue");
});

it("opens the requested page after one-click sign-in only if the role may see it", async () => {
  vi.stubEnv("PUBLIC_DEMO_ENABLED", "1");
  vi.stubEnv("CREDIT_DESK_DATA_CLASSIFICATION", "SYNTHETIC");
  mocks.address = OTHER_ADDRESS;
  const open = (persona: string, next?: string) => {
    const form = new FormData();
    form.set("persona", persona);
    if (next !== undefined) form.set("next", next);
    return expect(quickDemoAction({}, form)).rejects;
  };
  await open("ANALYST", DEMO_PATH).toThrow(`redirect:${DEMO_PATH}`);
  await open("ANALYST").toThrow("redirect:/queue");
  await open("CLIENT", DEMO_PATH).toThrow("redirect:/demo/client");
  await open("ANALYST", "https://elsewhere.example/").toThrow(/^redirect:\/$/);
  await open("ANALYST", "//elsewhere.example").toThrow(/^redirect:\/$/);
  await open("ANALYST", `/${"a".repeat(500)}`).toThrow("redirect:/queue");
});

it("limits OIDC sign-in only at the used address", async () => {
  vi.stubEnv("AUTH_MODE", "oidc");
  vi.stubEnv("OIDC_ISSUER", "https://id.example");
  vi.stubEnv("OIDC_CLIENT_ID", "test-client");
  vi.stubEnv("OIDC_CLIENT_SECRET", "test-secret");
  vi.stubEnv("OIDC_REDIRECT_URI", "https://desk.example/auth/callback");
  vi.stubEnv("CREDIT_DESK_TENANT_ID", "test-tenant");
  await seedPriorUsage("oidc-start", "oidc-start", 2000, 30);
  const start = (address: string) =>
    startOidc(
      new Request("https://desk.example/auth/login", {
        headers: { "x-vercel-forwarded-for": address },
      }),
    );
  expect((await start(USED_ADDRESS)).headers.get("location")).toBe(
    "https://desk.example/login?error=rate_limited",
  );
  const response = await start(OTHER_ADDRESS);
  expect(response.headers.get("location")).toBe("https://id.example/authorize");
  expect(response.headers.get("set-cookie")).toContain(`${LOGIN_COOKIE}=`);
});

it("allows an incident write when both its address and session have budget", async () => {
  await seedPriorUsage("write", "write:ip", 2000, 120);
  await db
    .insert(t.rateLimitEvents)
    .values(
      Array.from({ length: 60 }, () => ({ key: "write:session:used-session" })),
    );
  const form = new FormData();
  form.set("incidentId", "rate-incident");
  form.set("action", "ACKNOWLEDGED");
  mocks.address = USED_ADDRESS;
  await expect(incidentAction({ status: "idle" }, form)).resolves.toMatchObject(
    {
      message: expect.stringContaining("Write limit reached"),
    },
  );
  mocks.address = OTHER_ADDRESS;
  mocks.sessionId = "used-session";
  await expect(incidentAction({ status: "idle" }, form)).resolves.toMatchObject(
    {
      message: expect.stringContaining("Write limit reached"),
    },
  );
  mocks.sessionId = "fresh-session";
  await expect(incidentAction({ status: "idle" }, form)).resolves.toMatchObject(
    {
      status: "saved",
    },
  );
  expect(await db.select().from(t.incidentEvents)).toHaveLength(1);
});

it("enforces address, session and shared daily budgets before running the agent", async () => {
  vi.stubEnv("LLM_API_KEY", "test-key");
  vi.stubEnv("LLM_BASE_URL", "https://llm.example/v1");
  vi.stubEnv("LLM_MODEL", "test-model");
  await seedPriorUsage("rerun", "rerun:ip", 199, 10);
  const dayMs = 24 * 60 * 60 * 1000;
  await db.insert(t.rateLimitEvents).values({
    key: "rerun:global",
    createdAt: new Date(Date.now() - dayMs - 60_000),
  });
  await db
    .insert(t.rateLimitEvents)
    .values(
      Array.from({ length: 10 }, () => ({ key: "rerun:session:used-session" })),
    );
  mocks.address = USED_ADDRESS;
  await expect(rerunAgentAction("inv_rate_test")).resolves.toMatchObject({
    message: expect.stringContaining("Re-run limit reached"),
  });
  mocks.address = OTHER_ADDRESS;
  mocks.sessionId = "used-session";
  await expect(rerunAgentAction("inv_rate_test")).resolves.toMatchObject({
    message: expect.stringContaining("Re-run limit reached"),
  });
  mocks.sessionId = "fresh-session";
  await expect(rerunAgentAction("inv_rate_test")).resolves.toMatchObject({
    ok: true,
  });

  mocks.address = "198.51.100.2";
  mocks.sessionId = "another-fresh-session";
  await expect(rerunAgentAction("inv_rate_test")).resolves.toEqual({
    ok: false,
    message:
      "Re-run limit reached. The stored explanation is still shown; try again later.",
  });
  expect(mocks.runAgent).toHaveBeenCalledTimes(1);
  expect(await hitsSince(db, "rerun:global", dayMs)).toBe(200);
  expect(mocks.scheduleAfter).not.toHaveBeenCalled();
});

it("warns once per window when aggregate admitted sign-ins reach the threshold", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await db
    .insert(t.rateLimitEvents)
    .values(Array.from({ length: 198 }, () => ({ key: "rate-usage:login" })));
  for (const address of ["198.51.100.2", "198.51.100.3", "198.51.100.4"]) {
    mocks.address = address;
    await expect(loginAction({}, loginForm(PASSWORD))).rejects.toThrow(
      "redirect:/queue",
    );
  }
  expect(warn).not.toHaveBeenCalled();
  expect(mocks.afterResponse).toHaveLength(3);
  await mocks.afterResponse[0]();
  expect(warn).not.toHaveBeenCalled();
  await Promise.all(mocks.afterResponse.slice(1).map((callback) => callback()));
  expect(warn).toHaveBeenCalledExactlyOnceWith(
    JSON.stringify({
      event: "rate_limit_usage_threshold",
      operation: "login",
      threshold: 200,
      windowMs: 15 * 60 * 1000,
    }),
  );
});

it("admits a valid sign-in even if aggregate monitoring cannot be scheduled", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  mocks.scheduleAfter.mockImplementationOnce(() => {
    throw new Error("monitor unavailable");
  });

  await expect(loginAction({}, loginForm(PASSWORD))).rejects.toThrow(
    "redirect:/queue",
  );
  expect(mocks.setCookie).toHaveBeenCalledWith(
    AUTH_COOKIE,
    expect.any(String),
    expect.objectContaining({ httpOnly: true }),
  );
  expect(warn).toHaveBeenCalledExactlyOnceWith(
    JSON.stringify({
      event: "rate_limit_usage_monitor_failed",
      operation: "login",
    }),
  );
});
