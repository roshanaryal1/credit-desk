import { and, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as exportMemo } from "@/app/credit-memos/[id]/export/route";
import { GET as exportPortfolio } from "@/app/portfolio/export/route";
import { createMemoryDb, type Db } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { DEMO_TODAY } from "@/lib/demo";
import { DEV_PARAMS, generate } from "@/lib/seed/generate";
import { writeDataset } from "@/lib/seed/write";

let db: Db;
const signedIn = {
  sessionId: "export-session-1234",
  displayName: "Synthetic analyst",
  mode: "SHADOW",
};
const mocks = vi.hoisted(() => ({
  failAudit: false,
  analyst: null as Record<string, unknown> | null,
}));

vi.mock("@/lib/db/client", async (original) => ({
  ...(await original<typeof import("@/lib/db/client")>()),
  getDb: () => Promise.resolve(db),
}));
vi.mock("@/lib/session", () => ({
  currentAnalyst: async () => mocks.analyst,
}));
vi.mock("@/lib/audit/export", async (original) => {
  const real = await original<typeof import("@/lib/audit/export")>();
  return {
    ...real,
    recordExport: async (...args: Parameters<typeof real.recordExport>) => {
      if (mocks.failAudit) throw new Error("audit unavailable");
      return real.recordExport(...args);
    },
  };
});

async function exportEvents(entityType: string) {
  return db
    .select()
    .from(t.auditEvents)
    .where(
      and(
        eq(t.auditEvents.action, "EXPORT"),
        eq(t.auditEvents.entityType, entityType),
      ),
    );
}

describe("export audit events", () => {
  beforeEach(() => {
    mocks.analyst = signedIn;
  });

  beforeAll(async () => {
    db = await createMemoryDb();
    await writeDataset(db, generate(DEV_PARAMS));
  }, 60_000);

  it.each(["RSC", "Next-Router-Prefetch", "Next-Router-State-Tree"])(
    "answers a router request (%s) with 204 and records nothing",
    async (header) => {
      const before = (await exportEvents("portfolio")).length;
      const memoBefore = (await exportEvents("credit_memo")).length;
      const portfolio = await exportPortfolio(
        new Request("https://example.com/portfolio/export?asOf=" + DEMO_TODAY, {
          headers: { [header]: "1" },
        }),
      );
      const memo = await exportMemo(
        new Request("https://example.com/credit-memos/x/export", {
          headers: { [header]: "1" },
        }),
        { params: Promise.resolve({ id: "cli_0001" }) },
      );
      expect([portfolio.status, memo.status]).toEqual([204, 204]);
      expect(await portfolio.text()).toBe("");
      expect((await exportEvents("portfolio")).length).toBe(before);
      expect((await exportEvents("credit_memo")).length).toBe(memoBefore);
    },
    60_000,
  );

  it("records who exported the portfolio pack, its scope and digest", async () => {
    const res = await exportPortfolio(
      new Request("https://example.com/portfolio/export?asOf=" + DEMO_TODAY),
    );
    expect(res.status).toBe(200);
    const [event] = await exportEvents("portfolio");
    expect(event).toMatchObject({
      actor: "Synthetic analyst (export-s)",
      entityId: "portfolio",
      payload: {
        asOf: DEMO_TODAY,
        clientId: null,
        digest: res.headers.get("x-portfolio-digest"),
      },
    });
  }, 60_000);

  it("records a credit memo export with the digest of the served file", async () => {
    const [client] = await db.select().from(t.clients).limit(1);
    const res = await exportMemo(
      new Request("https://example.com/credit-memos/x/export"),
      { params: Promise.resolve({ id: client!.id }) } as never,
    );
    expect(res.status).toBe(200);
    const digest = res.headers.get("x-memo-digest");
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    const events = await exportEvents("credit_memo");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      entityId: client!.id,
      payload: { asOf: DEMO_TODAY, clientId: client!.id, digest },
    });
  }, 60_000);

  it("writes no event for a rejected or unknown scope", async () => {
    const before = (await exportEvents("credit_memo")).length;
    const res = await exportMemo(
      new Request("https://example.com/credit-memos/x/export"),
      { params: Promise.resolve({ id: "missing" }) } as never,
    );
    expect(res.status).toBe(404);
    expect(await exportEvents("credit_memo")).toHaveLength(before);
  });

  it("keeps a one-click visitor's exports out of the shared audit log", async () => {
    const shared = (await db.select().from(t.auditEvents)).length;
    const [client] = await db.select().from(t.clients).limit(1);
    mocks.analyst = {
      ...signedIn,
      sessionId: "visitor-a",
      sandbox: {
        sessionId: "visitor-a",
        expiresAt: new Date(Date.now() + 60_000),
      },
    };
    const portfolio = await exportPortfolio(
      new Request("https://example.com/portfolio/export?asOf=" + DEMO_TODAY),
    );
    const memo = await exportMemo(
      new Request("https://example.com/credit-memos/x/export"),
      { params: Promise.resolve({ id: client!.id }) } as never,
    );
    expect([portfolio.status, memo.status]).toEqual([200, 200]);
    expect(await db.select().from(t.auditEvents)).toHaveLength(shared);
    const own = await db.select().from(t.publicDemoEvents);
    expect(own.map((e) => [e.sessionId, e.kind, e.subjectId]).sort()).toEqual(
      [
        ["visitor-a", "audit", client!.id],
        ["visitor-a", "audit", "portfolio"],
      ].sort(),
    );
    expect(
      own.every((e) => (e.data as { action: string }).action === "EXPORT"),
    ).toBe(true);
  }, 60_000);

  it("refuses an export without a verified session", async () => {
    mocks.analyst = null;
    const shared = (await db.select().from(t.auditEvents)).length;
    const portfolio = await exportPortfolio(
      new Request("https://example.com/portfolio/export?asOf=" + DEMO_TODAY),
    );
    const memo = await exportMemo(
      new Request("https://example.com/credit-memos/x/export"),
      { params: Promise.resolve({ id: "cli_0001" }) },
    );
    expect([portfolio.status, memo.status]).toEqual([401, 401]);
    expect(await db.select().from(t.auditEvents)).toHaveLength(shared);
  }, 60_000);

  it("does not serve an export it could not audit", async () => {
    mocks.failAudit = true;
    try {
      const res = await exportPortfolio(
        new Request("https://example.com/portfolio/export?asOf=" + DEMO_TODAY),
      );
      expect(res.status).toBe(503);
      const [client] = await db.select().from(t.clients).limit(1);
      await expect(
        exportMemo(new Request("https://example.com/credit-memos/x/export"), {
          params: Promise.resolve({ id: client!.id }),
        } as never),
      ).rejects.toThrow("audit unavailable");
    } finally {
      mocks.failAudit = false;
    }
  }, 60_000);
});
