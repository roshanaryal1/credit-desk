import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import type { Role } from "@/lib/security/access";

import { ROLES } from "./policy";
import { randomToken } from "./tokens";

export const AccessInput = z.object({
  roles: z.array(z.enum(ROLES as [Role, ...Role[]])).max(ROLES.length),
  clientIds: z.array(z.string().min(1).max(64)).max(500),
});

export const NewUserInput = AccessInput.extend({
  email: z.string().trim().toLowerCase().email().max(254),
  displayName: z.string().trim().min(2).max(80),
});

export interface Admin {
  userId: string;
  tenantId: string;
}

type AdminResult =
  { ok: true; userId: string } | { ok: false; message: string };
type AccessResult =
  | (Extract<AdminResult, { ok: true }> & { pending: false })
  | { ok: true; userId: string; pending: true; requestId: string }
  | Extract<AdminResult, { ok: false }>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Access = z.infer<typeof AccessInput>;

const DENIED = {
  ok: false,
  message: "An active administrator is required.",
} as const;
const REQUEST_NOT_FOUND = {
  ok: false,
  message: "This access request is no longer available.",
} as const;
const CONFLICTING_ROLES = {
  ok: false,
  message: "Administrator cannot be combined with analyst or checker.",
} as const;
const UNKNOWN_CLIENT = {
  ok: false,
  message: "Unknown client in grants.",
} as const;
const NO_ACCESS: Access = { roles: [], clientIds: [] };
const SELF_ACCESS_CHANGE = "USER_SELF_ACCESS_CHANGE";

function normalizeAccess({ roles, clientIds }: Access): Access {
  return {
    roles: [...new Set(roles)].sort(),
    clientIds: [...new Set(clientIds)].sort(),
  };
}

function conflictingRoles(roles: Role[]): boolean {
  return (
    roles.includes("ADMIN") &&
    (roles.includes("ANALYST") || roles.includes("CHECKER"))
  );
}

async function audit(
  tx: Tx,
  admin: Admin,
  action: string,
  userId: string,
  payload: Record<string, unknown>,
) {
  await tx.insert(t.auditEvents).values({
    id: `aud_admin_${randomToken().slice(0, 16)}`,
    actor: `user:${admin.userId}`,
    action,
    entityType: "user",
    entityId: userId,
    payload,
  });
}

async function knownClients(tx: Tx, clientIds: string[]): Promise<boolean> {
  if (clientIds.length === 0) return true;
  const rows = await tx
    .select({ id: t.clients.id })
    .from(t.clients)
    .where(inArray(t.clients.id, clientIds));
  return rows.length === clientIds.length;
}

async function readAccess(tx: Tx, userId: string): Promise<Access> {
  const roles = await tx
    .select({ role: t.userRoles.role })
    .from(t.userRoles)
    .where(eq(t.userRoles.userId, userId));
  const grants = await tx
    .select({ clientId: t.userClientGrants.clientId })
    .from(t.userClientGrants)
    .where(eq(t.userClientGrants.userId, userId));
  return {
    roles: roles.map((r) => r.role).sort(),
    clientIds: grants.map((g) => g.clientId).sort(),
  };
}

async function replaceAccess(
  tx: Tx,
  userId: string,
  { roles, clientIds }: Access,
) {
  await tx.delete(t.userRoles).where(eq(t.userRoles.userId, userId));
  await tx
    .delete(t.userClientGrants)
    .where(eq(t.userClientGrants.userId, userId));
  if (roles.length)
    await tx
      .insert(t.userRoles)
      .values(roles.map((role) => ({ userId, role })));
  if (clientIds.length)
    await tx
      .insert(t.userClientGrants)
      .values(clientIds.map((clientId) => ({ userId, clientId })));
}

function createUser(
  tx: Tx,
  tenantId: string,
  input: { email: string; displayName: string },
) {
  return tx
    .insert(t.users)
    .values({
      id: `usr_${randomToken().slice(0, 16)}`,
      tenantId,
      email: input.email.trim().toLowerCase(),
      displayName: input.displayName,
    })
    .onConflictDoNothing({ target: [t.users.tenantId, t.users.email] })
    .returning({ id: t.users.id, email: t.users.email });
}

function lockUsers(tx: Tx, tenantId: string, userIds: string[]) {
  // All access writers take user locks in ID order before reading current roles.
  return tx
    .select({ id: t.users.id, active: t.users.active })
    .from(t.users)
    .where(and(inArray(t.users.id, userIds), eq(t.users.tenantId, tenantId)))
    .orderBy(t.users.id)
    .for("update");
}

async function activeAdministrator(
  tx: Tx,
  users: { id: string; active: boolean }[],
  id: string,
) {
  if (!users.some((user) => user.id === id && user.active)) return false;
  const [role] = await tx
    .select({ role: t.userRoles.role })
    .from(t.userRoles)
    .where(and(eq(t.userRoles.userId, id), eq(t.userRoles.role, "ADMIN")));
  return !!role;
}

async function requestAccess(
  tx: Tx,
  admin: Admin,
  userId: string,
  before: Access,
  after: Access,
) {
  const requestId = `acr_${randomToken().slice(0, 16)}`;
  await tx.insert(t.userAccessRequests).values({
    id: requestId,
    userId,
    requestedBy: admin.userId,
    beforeRoles: before.roles,
    beforeClientIds: before.clientIds,
    ...after,
  });
  await audit(tx, admin, "USER_ACCESS_REQUESTED", userId, {
    requestId,
    before,
    after,
  });
  return { ok: true, userId, pending: true, requestId } as const;
}

/** Provision a user. An independent administrator must approve initial roles. */
export async function provisionUser(
  db: Db,
  admin: Admin,
  input: z.infer<typeof NewUserInput>,
): Promise<AccessResult> {
  const after = normalizeAccess(input);
  if (conflictingRoles(after.roles)) return CONFLICTING_ROLES;
  return db.transaction(async (tx) => {
    const users = await lockUsers(tx, admin.tenantId, [admin.userId]);
    if (!(await activeAdministrator(tx, users, admin.userId))) return DENIED;
    if (!(await knownClients(tx, after.clientIds))) return UNKNOWN_CLIENT;
    const [user] = await createUser(tx, admin.tenantId, input);
    if (!user)
      return { ok: false, message: "A user with that email exists." } as const;
    const pending = after.roles.length > 0;
    const initial = pending ? NO_ACCESS : after;
    await replaceAccess(tx, user.id, initial);
    await audit(tx, admin, "USER_PROVISIONED", user.id, {
      email: user.email,
      ...initial,
    });
    if (pending) return requestAccess(tx, admin, user.id, initial, after);
    return { ok: true, userId: user.id, pending: false } as const;
  });
}

/** Used by the trusted operator CLI to establish a tenant's administrator pair. */
export async function bootstrapAdministrator(
  db: Db,
  tenantId: string,
  input: { email: string; displayName: string },
): Promise<AccessResult> {
  return db.transaction(async (tx) => {
    // Serialize concurrent bootstrap calls for the same tenant.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext('identity-bootstrap'), hashtext(${tenantId}))`,
    );
    const configured = await tx
      .select({ id: t.users.id })
      .from(t.users)
      .innerJoin(t.userRoles, eq(t.userRoles.userId, t.users.id))
      .where(and(eq(t.users.tenantId, tenantId), eq(t.userRoles.role, "ADMIN")))
      .limit(2);
    if (configured.length === 2)
      return {
        ok: false,
        message:
          "This tenant already has two administrators. Use Users and access.",
      } as const;
    const [user] = await createUser(tx, tenantId, input);
    if (!user)
      return { ok: false, message: "A user with that email exists." } as const;
    const initial: Access = { roles: ["ADMIN"], clientIds: [] };
    await replaceAccess(tx, user.id, initial);
    await audit(
      tx,
      { userId: "system:bootstrap", tenantId },
      "USER_PROVISIONED",
      user.id,
      { email: user.email, ...initial },
    );
    return { ok: true, userId: user.id, pending: false } as const;
  });
}

/** Hold role additions for approval. Apply role removals and grant-only edits directly. */
export async function updateAccess(
  db: Db,
  admin: Admin,
  userId: string,
  input: Access,
): Promise<AccessResult> {
  const after = normalizeAccess(input);
  return db.transaction(async (tx) => {
    const users = await lockUsers(tx, admin.tenantId, [admin.userId, userId]);
    if (!users.some((user) => user.id === userId))
      return { ok: false, message: "User not found." } as const;
    if (!(await activeAdministrator(tx, users, admin.userId))) return DENIED;
    if (userId === admin.userId)
      await audit(tx, admin, SELF_ACCESS_CHANGE, userId, {
        operation: "EDIT",
        requested: after,
      });
    if (conflictingRoles(after.roles)) return CONFLICTING_ROLES;
    if (userId === admin.userId && !after.roles.includes("ADMIN"))
      return {
        ok: false,
        message: "You cannot remove your own administrator role.",
      } as const;
    if (!(await knownClients(tx, after.clientIds))) return UNKNOWN_CLIENT;
    const before = await readAccess(tx, userId);
    const [superseded] = await tx
      .delete(t.userAccessRequests)
      .where(eq(t.userAccessRequests.userId, userId))
      .returning({ id: t.userAccessRequests.id });
    if (superseded)
      await audit(tx, admin, "USER_ACCESS_REQUEST_SUPERSEDED", userId, {
        requestId: superseded.id,
      });
    if (after.roles.some((role) => !before.roles.includes(role)))
      return requestAccess(tx, admin, userId, before, after);
    await replaceAccess(tx, userId, after);
    await audit(tx, admin, "USER_ACCESS_CHANGED", userId, {
      before,
      after,
    });
    return { ok: true, userId, pending: false } as const;
  });
}

export async function approveAccess(
  db: Db,
  admin: Admin,
  requestId: string,
): Promise<AdminResult> {
  return db.transaction(async (tx) => {
    const [request] = await tx
      .select()
      .from(t.userAccessRequests)
      .where(eq(t.userAccessRequests.id, requestId));
    if (!request) return REQUEST_NOT_FOUND;
    const { userId, requestedBy } = request;
    const users = await lockUsers(tx, admin.tenantId, [
      admin.userId,
      userId,
      requestedBy,
    ]);
    if (!users.some((user) => user.id === userId)) return REQUEST_NOT_FOUND;
    if (!(await activeAdministrator(tx, users, admin.userId))) return DENIED;
    if (userId === admin.userId)
      await audit(tx, admin, SELF_ACCESS_CHANGE, userId, {
        operation: "APPROVE",
        requestId,
      });
    if (admin.userId === requestedBy || admin.userId === userId)
      return {
        ok: false,
        message:
          "Approval requires an administrator who neither requested nor receives the change.",
      } as const;
    if (!(await activeAdministrator(tx, users, requestedBy)))
      return {
        ok: false,
        message:
          "The requester is no longer an active administrator. Submit a new request.",
      } as const;

    // A concurrent edit or approval may have consumed this exact request while we waited.
    const [current] = await tx
      .select()
      .from(t.userAccessRequests)
      .where(eq(t.userAccessRequests.id, requestId));
    if (!current) return REQUEST_NOT_FOUND;
    const before = await readAccess(tx, userId);
    if (
      JSON.stringify(before.roles) !== JSON.stringify(current.beforeRoles) ||
      JSON.stringify(before.clientIds) !==
        JSON.stringify(current.beforeClientIds)
    )
      return {
        ok: false,
        message: "Current access changed. Submit a new request.",
      } as const;
    const { roles, clientIds } = current;
    if (conflictingRoles(roles)) return CONFLICTING_ROLES;
    if (!(await knownClients(tx, clientIds))) return UNKNOWN_CLIENT;
    const after = { roles, clientIds };
    await replaceAccess(tx, userId, after);
    await tx
      .delete(t.userAccessRequests)
      .where(eq(t.userAccessRequests.id, requestId));
    await audit(tx, admin, "USER_ACCESS_CHANGED", userId, {
      requestId,
      requestedBy,
      before,
      after,
    });
    return { ok: true, userId } as const;
  });
}

/** Enable or disable a user. Disabling revokes every live session at once. */
export async function setUserActive(
  db: Db,
  admin: Admin,
  userId: string,
  active: boolean,
  now: Date,
): Promise<AdminResult> {
  return db.transaction(async (tx) => {
    const users = await lockUsers(tx, admin.tenantId, [admin.userId, userId]);
    if (!users.some((user) => user.id === userId))
      return { ok: false, message: "User not found." } as const;
    if (!(await activeAdministrator(tx, users, admin.userId))) return DENIED;
    if (userId === admin.userId && !active)
      return {
        ok: false,
        message: "You cannot disable your own account.",
      } as const;
    await tx.update(t.users).set({ active }).where(eq(t.users.id, userId));
    const revoked = active
      ? []
      : await tx
          .update(t.authSessions)
          .set({ revokedAt: now, revokedReason: "USER_DISABLED" })
          .where(
            and(
              eq(t.authSessions.userId, userId),
              isNull(t.authSessions.revokedAt),
            ),
          )
          .returning({ id: t.authSessions.id });
    await audit(tx, admin, active ? "USER_ENABLED" : "USER_DISABLED", userId, {
      revokedSessions: revoked.map((r) => r.id),
    });
    return { ok: true, userId } as const;
  });
}

export interface UserRow {
  id: string;
  email: string;
  displayName: string;
  active: boolean;
  bound: boolean;
  roles: Role[];
  clientIds: string[];
  liveSessions: number;
}

export function listPendingAccess(db: Db, tenantId: string) {
  return db
    .select({ request: t.userAccessRequests })
    .from(t.userAccessRequests)
    .innerJoin(t.users, eq(t.userAccessRequests.userId, t.users.id))
    .where(eq(t.users.tenantId, tenantId));
}

export function listSelfAccessAlerts(db: Db, tenantId: string) {
  return db
    .select({
      id: t.auditEvents.id,
      userEmail: t.users.email,
      createdAt: t.auditEvents.createdAt,
    })
    .from(t.auditEvents)
    .innerJoin(t.users, eq(t.auditEvents.entityId, t.users.id))
    .where(
      and(
        eq(t.users.tenantId, tenantId),
        eq(t.auditEvents.entityType, "user"),
        eq(t.auditEvents.action, SELF_ACCESS_CHANGE),
      ),
    )
    .orderBy(desc(t.auditEvents.createdAt), desc(t.auditEvents.id))
    .limit(20);
}

export async function listUsers(
  db: Db,
  tenantId: string,
  now: Date,
): Promise<UserRow[]> {
  const users = await db
    .select()
    .from(t.users)
    .where(eq(t.users.tenantId, tenantId))
    .orderBy(t.users.email);
  if (users.length === 0) return [];
  const ids = users.map((u) => u.id);
  const [roles, grants, sessions] = await Promise.all([
    db.select().from(t.userRoles).where(inArray(t.userRoles.userId, ids)),
    db
      .select()
      .from(t.userClientGrants)
      .where(inArray(t.userClientGrants.userId, ids)),
    db
      .select({ userId: t.authSessions.userId, n: sql<number>`count(*)::int` })
      .from(t.authSessions)
      .where(
        and(
          inArray(t.authSessions.userId, ids),
          isNull(t.authSessions.revokedAt),
          gt(t.authSessions.expiresAt, now),
        ),
      )
      .groupBy(t.authSessions.userId),
  ]);
  return users.map((u) => ({
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    active: u.active,
    bound: u.oidcSubject !== null,
    roles: roles
      .filter((r) => r.userId === u.id)
      .map((r) => r.role as Role)
      .sort(),
    clientIds: grants
      .filter((g) => g.userId === u.id)
      .map((g) => g.clientId)
      .sort(),
    liveSessions: sessions.find((s) => s.userId === u.id)?.n ?? 0,
  }));
}
