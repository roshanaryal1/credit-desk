import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Loading, PageHeader, Section } from "@/components/page";
import { getDb } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { instant } from "@/lib/format";
import {
  listPendingAccess,
  listSelfAccessAlerts,
  listUsers,
} from "@/lib/identity/admin";
import { currentAdministrator } from "@/lib/identity/current";

import { ApproveAccessForm, ProvisionForm, UserControls } from "./admin-forms";

export const metadata = { title: "Users and access" };

export default function AdminUsersPage() {
  return (
    <>
      <PageHeader
        title="Users and access"
        description="Provision users, assign roles and client access, and revoke sessions. Every change is recorded in the audit log."
      />
      <Suspense fallback={<Loading label="Loading users" />}>
        <Users />
      </Suspense>
    </>
  );
}

async function Users() {
  const session = await currentAdministrator();
  if (!session) notFound();
  const db = await getDb();
  const tenantId = session.identity.tenantId;
  const [users, clients, requests, alerts] = await Promise.all([
    listUsers(db, tenantId, new Date()),
    db
      .select({ id: t.clients.id, name: t.clients.name })
      .from(t.clients)
      .orderBy(t.clients.name),
    listPendingAccess(db, tenantId),
    listSelfAccessAlerts(db, tenantId),
  ]);
  const usersById = new Map(users.map((user) => [user.id, user]));
  const clientNames = new Map(
    clients.map((client) => [client.id, client.name]),
  );
  const clientList = (ids: string[]) =>
    ids.map((id) => clientNames.get(id) ?? id).join(", ") || "None";
  return (
    <>
      {alerts.length > 0 && (
        <Section title="Self-targeted access alerts">
          <ul className="space-y-2 text-sm">
            {alerts.map((alert) => (
              <li key={alert.id} className="bg-card rounded-md border p-3">
                {alert.userEmail} attempted to edit or approve their own access.{" "}
                {instant(alert.createdAt)}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {requests.length > 0 && (
        <Section
          title="Pending access requests"
          description="Role grants require approval from an administrator other than the requester and the person receiving the access."
        >
          <ul className="flex flex-col gap-4">
            {requests.map(({ request }) => (
              <li
                key={request.id}
                className="bg-card flex flex-col gap-2 rounded-md border p-4 text-sm"
              >
                <p className="font-medium">
                  {usersById.get(request.userId)?.email ?? request.userId}
                </p>
                <p>
                  Requested by{" "}
                  {usersById.get(request.requestedBy)?.email ??
                    request.requestedBy}
                </p>
                <dl className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <dt className="font-medium">Access when requested</dt>
                    <dd>Roles: {request.beforeRoles.join(", ") || "None"}</dd>
                    <dd>Clients: {clientList(request.beforeClientIds)}</dd>
                  </div>
                  <div>
                    <dt className="font-medium">Proposed access</dt>
                    <dd>Roles: {request.roles.join(", ") || "None"}</dd>
                    <dd>Clients: {clientList(request.clientIds)}</dd>
                  </div>
                </dl>
                {session.userId !== request.requestedBy &&
                  session.userId !== request.userId && (
                    <ApproveAccessForm requestId={request.id} />
                  )}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section
        title="Provision a user"
        description="The person signs in with your organisation's identity provider. Initial roles and their accompanying client grants stay pending until a second administrator approves them."
      >
        <ProvisionForm clients={clients} />
      </Section>
      <Section
        title={`Users (${users.length})`}
        description="Roles grant actions; client access limits which borrowers each user can see or act on."
      >
        <ul className="flex flex-col gap-4">
          {users.map((user) => (
            <li key={user.id} className="bg-card rounded-md border p-4">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p className="font-medium">{user.displayName}</p>
                  <p className="text-muted-foreground text-sm">{user.email}</p>
                </div>
                <p className="text-muted-foreground text-sm">
                  {user.active ? "Active" : "Disabled"} ·{" "}
                  {user.bound ? "identity linked" : "awaiting first sign-in"} ·{" "}
                  {user.liveSessions} live session
                  {user.liveSessions === 1 ? "" : "s"}
                </p>
              </div>
              <UserControls
                user={user}
                clients={clients}
                self={user.id === session.userId}
              />
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
