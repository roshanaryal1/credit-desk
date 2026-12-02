import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createMemoryDb, type Db } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import {
  approveAccess,
  bootstrapAdministrator,
  listSelfAccessAlerts,
  provisionUser,
  setUserActive,
  updateAccess,
} from "@/lib/identity/admin";
import {
  bindUser,
  createSession,
  resolveSession,
  revokeSessions,
} from "@/lib/identity/store";

const TENANT = "bank-test";
const ISSUER = "https://idp.bank.test";
const REALM = { tenantId: TENANT, issuer: `${ISSUER}/` };
let db: Db;
const admin = { userId: "usr_admin00000", tenantId: TENANT };
const reviewer = { userId: "usr_admin00001", tenantId: TENANT };
const now = new Date("2026-10-27T00:00:00Z");

beforeEach(async () => {
  db = await createMemoryDb();
  await db.insert(t.clients).values([
    {
      id: "cli_a",
      name: "A",
      industry: "x",
      facilityLimitCents: 1,
      paymentTermsDays: 30,
    },
    {
      id: "cli_b",
      name: "B",
      industry: "x",
      facilityLimitCents: 1,
      paymentTermsDays: 30,
    },
  ]);
  await db.insert(t.users).values([
    {
      id: admin.userId,
      tenantId: TENANT,
      email: "admin@bank.test",
      displayName: "Admin",
    },
    {
      id: reviewer.userId,
      tenantId: TENANT,
      email: "reviewer@bank.test",
      displayName: "Reviewer",
    },
  ]);
  await db.insert(t.userRoles).values([
    { userId: admin.userId, role: "ADMIN" },
    { userId: reviewer.userId, role: "ADMIN" },
  ]);
}, 30_000);

afterEach(async () => db?.$client.close());

const claims = (over: Partial<Parameters<typeof bindUser>[2]> = {}) => ({
  issuer: ISSUER,
  subject: "sub-1",
  email: "analyst@bank.test",
  emailVerified: true,
  mfa: true,
  ...over,
});

async function analyst(clientIds = ["cli_a"]) {
  const r = await provisionUser(db, admin, {
    email: "Analyst@Bank.test",
    displayName: "Ana Lyst",
    roles: ["ANALYST"],
    clientIds,
  });
  if (!r.ok || !r.pending) throw new Error("Expected pending analyst access");
  expect(await approveAccess(db, reviewer, r.requestId)).toMatchObject({
    ok: true,
  });
  return r.userId;
}

describe("user binding (#109)", () => {
  it("binds a provisioned user once by verified email, then by subject", async () => {
    const id = await analyst();
    expect(await bindUser(db, TENANT, claims())).toEqual({
      ok: true,
      userId: id,
    });
    // Email changes at the IdP do not matter once the subject is bound.
    expect(
      await bindUser(db, TENANT, claims({ email: "renamed@bank.test" })),
    ).toEqual({ ok: true, userId: id });
  });
  it("never self-registers and ignores unverified email", async () => {
    expect(await bindUser(db, TENANT, claims())).toEqual({
      ok: false,
      reason: "NOT_PROVISIONED",
    });
    await analyst();
    expect(
      await bindUser(db, TENANT, claims({ emailVerified: false })),
    ).toEqual({ ok: false, reason: "NOT_PROVISIONED" });
  });
  it("refuses a second identity claiming an already bound account", async () => {
    await analyst();
    await bindUser(db, TENANT, claims());
    expect(await bindUser(db, TENANT, claims({ subject: "sub-2" }))).toEqual({
      ok: false,
      reason: "IDENTITY_CONFLICT",
    });
  });
  it("refuses disabled users and other tenants", async () => {
    const id = await analyst();
    await bindUser(db, TENANT, claims());
    expect(await bindUser(db, "other-tenant", claims())).toEqual({
      ok: false,
      reason: "IDENTITY_CONFLICT",
    });
    await setUserActive(db, admin, id, false, now);
    expect(await bindUser(db, TENANT, claims())).toEqual({
      ok: false,
      reason: "DISABLED",
    });
  });
});

describe("revocable sessions", () => {
  it("resolves a live session with roles and grants, then stops after revocation", async () => {
    const id = await analyst(["cli_b", "cli_a"]);
    await bindUser(db, TENANT, claims());
    const s = await createSession(db, id, true, now);
    const [stored] = await db
      .select()
      .from(t.authSessions)
      .where(eq(t.authSessions.id, s.sessionId));
    expect(stored!.tokenSha256).not.toContain(s.token);
    const live = await resolveSession(db, s.token, now, REALM);
    expect(live?.identity).toMatchObject({
      subject: id,
      tenantId: TENANT,
      issuer: ISSUER,
      roles: ["ANALYST"],
      clientGrants: ["cli_a", "cli_b"],
      mfaSatisfied: true,
    });
    expect(
      await revokeSessions(
        db,
        { sessionId: s.sessionId },
        "SIGN_OUT",
        `user:${id}`,
        now,
      ),
    ).toBe(1);
    expect(await resolveSession(db, s.token, now, REALM)).toBeNull();
    const audit = await db
      .select()
      .from(t.auditEvents)
      .where(eq(t.auditEvents.action, "SESSION_REVOKED"));
    expect(audit).toHaveLength(1);
  });
  it("expires sessions after their absolute lifetime", async () => {
    const id = await analyst();
    await bindUser(db, TENANT, claims());
    const s = await createSession(db, id, true, now);
    expect(
      await resolveSession(
        db,
        s.token,
        new Date(s.expiresAt.getTime() - 1),
        REALM,
      ),
    ).not.toBeNull();
    expect(await resolveSession(db, s.token, s.expiresAt, REALM)).toBeNull();
  });
  it("ignores unknown, oversized and missing tokens", async () => {
    expect(await resolveSession(db, undefined, now, REALM)).toBeNull();
    expect(await resolveSession(db, "nope", now, REALM)).toBeNull();
    expect(await resolveSession(db, "x".repeat(500), now, REALM)).toBeNull();
  });
  it("disabling a user revokes every live session immediately", async () => {
    const id = await analyst();
    await bindUser(db, TENANT, claims());
    const a = await createSession(db, id, true, now);
    const b = await createSession(db, id, true, now);
    await setUserActive(db, admin, id, false, now);
    expect(await resolveSession(db, a.token, now, REALM)).toBeNull();
    expect(await resolveSession(db, b.token, now, REALM)).toBeNull();
  });
});

describe("issuer comparison", () => {
  it("treats origin-only issuers with and without a slash as equal", async () => {
    const { sameIssuer } = await import("@/lib/identity/store");
    expect(sameIssuer("https://idp.test", "https://idp.test/")).toBe(true);
    expect(sameIssuer("https://idp.test/realm", "https://idp.test/realm")).toBe(
      true,
    );
    expect(
      sameIssuer("https://idp.test/realm", "https://idp.test/realm/"),
    ).toBe(false);
    expect(sameIssuer("https://idp.test", "https://other.test/")).toBe(false);
  });
});

describe("session issuance", () => {
  it("refuses to issue a session for a disabled user", async () => {
    const { UserNotActiveError } = await import("@/lib/identity/store");
    const id = await analyst();
    await bindUser(db, TENANT, claims());
    await setUserActive(db, admin, id, false, now);
    await expect(createSession(db, id, true, now)).rejects.toBeInstanceOf(
      UserNotActiveError,
    );
    const sessions = await db
      .select()
      .from(t.authSessions)
      .where(eq(t.authSessions.userId, id));
    expect(sessions).toHaveLength(0);
  });
});

describe("realm binding", () => {
  it("rejects a live session from another tenant or issuer", async () => {
    const id = await analyst();
    await bindUser(db, TENANT, claims());
    const s = await createSession(db, id, true, now);
    expect(await resolveSession(db, s.token, now, REALM)).not.toBeNull();
    expect(
      await resolveSession(db, s.token, now, { ...REALM, tenantId: "other" }),
    ).toBeNull();
    expect(
      await resolveSession(db, s.token, now, {
        ...REALM,
        issuer: "https://evil.test",
      }),
    ).toBeNull();
  });
  it("does not report success when a concurrent sign-in already bound the account", async () => {
    await analyst();
    await bindUser(db, TENANT, claims({ subject: "first" }));
    expect(await bindUser(db, TENANT, claims({ subject: "second" }))).toEqual({
      ok: false,
      reason: "IDENTITY_CONFLICT",
    });
  });
});

describe("administration guards and audit", () => {
  it.each(["ANALYST", "CHECKER"] as const)(
    "rejects combining ADMIN with %s during provisioning or access editing",
    async (role) => {
      expect(
        await provisionUser(db, admin, {
          email: "conflict@bank.test",
          displayName: "Conflicting roles",
          roles: ["ADMIN", role],
          clientIds: [],
        }),
      ).toMatchObject({ ok: false });
      expect(
        await updateAccess(db, admin, admin.userId, {
          roles: ["ADMIN", role],
          clientIds: ["cli_a", "cli_b"],
        }),
      ).toMatchObject({ ok: false });
    },
  );

  it("holds initial roles and client access for a second administrator", async () => {
    const result = await provisionUser(db, admin, {
      email: "pending-admin@bank.test",
      displayName: "Pending administrator",
      roles: ["ADMIN"],
      clientIds: ["cli_a"],
    });
    expect(result).toMatchObject({ ok: true, pending: true });
    if (!result.ok || !result.pending)
      throw new Error("Expected pending access");
    expect(
      await db
        .select()
        .from(t.userRoles)
        .where(eq(t.userRoles.userId, result.userId)),
    ).toEqual([]);
    expect(
      await db
        .select()
        .from(t.userClientGrants)
        .where(eq(t.userClientGrants.userId, result.userId)),
    ).toEqual([]);
    expect(await approveAccess(db, admin, result.requestId)).toMatchObject({
      ok: false,
    });
    expect(
      await approveAccess(
        db,
        { ...reviewer, tenantId: "other-tenant" },
        result.requestId,
      ),
    ).toMatchObject({ ok: false });
    expect(await approveAccess(db, reviewer, result.requestId)).toMatchObject({
      ok: true,
    });
    expect(await approveAccess(db, reviewer, result.requestId)).toMatchObject({
      ok: false,
    });
    expect(
      await db
        .select()
        .from(t.userRoles)
        .where(eq(t.userRoles.userId, result.userId)),
    ).toEqual([{ userId: result.userId, role: "ADMIN" }]);
    expect(
      await db
        .select()
        .from(t.userClientGrants)
        .where(eq(t.userClientGrants.userId, result.userId)),
    ).toEqual([{ userId: result.userId, clientId: "cli_a" }]);
  });

  it("alerts on self-targeted access edits, including rejected edits", async () => {
    await updateAccess(db, admin, admin.userId, { roles: [], clientIds: [] });
    expect(
      await db
        .select()
        .from(t.auditEvents)
        .where(eq(t.auditEvents.action, "USER_SELF_ACCESS_CHANGE")),
    ).toEqual([
      expect.objectContaining({
        actor: `user:${admin.userId}`,
        entityId: admin.userId,
      }),
    ]);
    await updateAccess(db, admin, admin.userId, {
      roles: ["ADMIN"],
      clientIds: ["cli_a"],
    });
    expect(await listSelfAccessAlerts(db, TENANT)).toHaveLength(2);
    expect(await listSelfAccessAlerts(db, "other-tenant")).toEqual([]);
  });

  it("rejects approval by the beneficiary or a requester who has lost ADMIN", async () => {
    const requested = await updateAccess(db, admin, reviewer.userId, {
      roles: ["ADMIN", "AUDITOR"],
      clientIds: [],
    });
    if (!requested.ok || !requested.pending)
      throw new Error("Expected pending access");
    expect(
      await approveAccess(db, reviewer, requested.requestId),
    ).toMatchObject({ ok: false });

    const id = await analyst();
    const change = await updateAccess(db, admin, id, {
      roles: ["CHECKER"],
      clientIds: [],
    });
    if (!change.ok || !change.pending)
      throw new Error("Expected pending access");
    await updateAccess(db, reviewer, admin.userId, {
      roles: [],
      clientIds: [],
    });
    expect(await approveAccess(db, reviewer, change.requestId)).toMatchObject({
      ok: false,
    });
  });

  it("requires current administrator authority and rejects superseded requests", async () => {
    const id = await analyst();
    const first = await updateAccess(db, admin, id, {
      roles: ["CHECKER"],
      clientIds: [],
    });
    const latest = await updateAccess(db, admin, id, {
      roles: ["AUDITOR"],
      clientIds: [],
    });
    if (!first.ok || !first.pending || !latest.ok || !latest.pending)
      throw new Error("Expected both edits to require approval");
    expect(await approveAccess(db, reviewer, first.requestId)).toMatchObject({
      ok: false,
    });
    expect(
      await approveAccess(
        db,
        { userId: id, tenantId: TENANT },
        latest.requestId,
      ),
    ).toMatchObject({ ok: false });
    expect(await approveAccess(db, reviewer, latest.requestId)).toMatchObject({
      ok: true,
    });
    expect(
      await db.select().from(t.userRoles).where(eq(t.userRoles.userId, id)),
    ).toEqual([{ userId: id, role: "AUDITOR" }]);
  });

  it("limits trusted bootstrap to the first two administrator accounts", async () => {
    const tenantId = "new-tenant";
    for (const email of ["ops-one@bank.test", "ops-two@bank.test"]) {
      expect(
        await bootstrapAdministrator(db, tenantId, {
          email,
          displayName: email,
        }),
      ).toMatchObject({ ok: true, pending: false });
    }
    expect(
      await bootstrapAdministrator(db, tenantId, {
        email: "ops-three@bank.test",
        displayName: "Third operator",
      }),
    ).toMatchObject({ ok: false });
  });

  it("rejects unknown clients and duplicate emails", async () => {
    expect(
      await provisionUser(db, admin, {
        email: "x@bank.test",
        displayName: "X",
        roles: [],
        clientIds: ["cli_zzz"],
      }),
    ).toMatchObject({ ok: false });
    await analyst();
    expect(
      await provisionUser(db, admin, {
        email: "analyst@bank.test",
        displayName: "Dup",
        roles: [],
        clientIds: [],
      }),
    ).toMatchObject({ ok: false });
  });
  it("prevents administrators locking themselves out", async () => {
    expect(
      await updateAccess(db, admin, admin.userId, {
        roles: ["ANALYST"],
        clientIds: [],
      }),
    ).toMatchObject({ ok: false });
    expect(
      await setUserActive(db, admin, admin.userId, false, now),
    ).toMatchObject({ ok: false });
  });
  it("cannot touch users of another tenant", async () => {
    const id = await analyst();
    const other = { userId: "usr_other0000", tenantId: "other-tenant" };
    expect(
      await updateAccess(db, other, id, { roles: ["ADMIN"], clientIds: [] }),
    ).toEqual({ ok: false, message: "User not found." });
  });
  it("records before and after for access changes", async () => {
    const id = await analyst(["cli_a"]);
    const requested = await updateAccess(db, admin, id, {
      roles: ["CHECKER"],
      clientIds: ["cli_b"],
    });
    if (!requested.ok || !requested.pending)
      throw new Error("Expected pending access");
    expect(
      await db.select().from(t.userRoles).where(eq(t.userRoles.userId, id)),
    ).toEqual([{ userId: id, role: "ANALYST" }]);
    await approveAccess(db, reviewer, requested.requestId);
    const events = await db
      .select()
      .from(t.auditEvents)
      .where(eq(t.auditEvents.action, "USER_ACCESS_CHANGED"));
    const event = events.find(
      (row) =>
        (row.payload as { requestId?: string }).requestId ===
        requested.requestId,
    );
    expect(event!.payload).toEqual({
      before: { roles: ["ANALYST"], clientIds: ["cli_a"] },
      after: { roles: ["CHECKER"], clientIds: ["cli_b"] },
      requestId: requested.requestId,
      requestedBy: admin.userId,
    });
    expect(event!.actor).toBe(`user:${reviewer.userId}`);
  });
});

describe("reseeding keeps identity state", () => {
  it("preserves users, roles, sessions and surviving client grants", async () => {
    const { replaceDataset } = await import("@/lib/seed/write");
    const { generate, DEV_PARAMS } = await import("@/lib/seed/generate");
    const ds = generate(DEV_PARAMS);
    const kept = ds.clients[0]!.id;
    await db
      .insert(t.clients)
      .values({
        id: kept,
        name: "K",
        industry: "x",
        facilityLimitCents: 1,
        paymentTermsDays: 30,
      })
      .onConflictDoNothing();
    const id = await analyst(["cli_a", kept]);
    await bindUser(db, TENANT, claims());
    const s = await createSession(db, id, true, now);
    await replaceDataset(db, ds);
    const live = await resolveSession(db, s.token, now, REALM);
    expect(live?.identity.roles).toEqual(["ANALYST"]);
    // cli_a is not in the generated dataset, so only the surviving grant stays.
    expect(live?.identity.clientGrants).toEqual([kept]);
    const history = await db
      .select({ action: t.auditEvents.action })
      .from(t.auditEvents);
    expect(history.map((h) => h.action)).toEqual(
      expect.arrayContaining(["USER_PROVISIONED", "SIGN_IN"]),
    );
  }, 60_000);
});
