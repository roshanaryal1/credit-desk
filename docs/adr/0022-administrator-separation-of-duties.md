# 0022. Administrator separation of duties

- Status: accepted
- Date: 2026-12-03

## Context

Issue #238 tracks launch audit finding R2. The original user administration workflow applied role grants as soon as one administrator submitted them. Administrators could hold credit analyst and checker roles alongside `ADMIN`.

## Decision

- The server rejects `ADMIN` combined with `ANALYST` or `CHECKER`. The migration keeps `ADMIN`, removes the conflicting credit roles from existing accounts and records the cleanup in `audit_events`.
- Every new role, including roles requested during provisioning, requires approval by a second active administrator in the same tenant. Both administrators use verified OIDC sessions with MFA. The approver must be distinct from the requester and the recipient. A requester must still be an active administrator when the approval is applied.
- A request holds the entire proposed access edit, including accompanying client grants and role removals. On approval, the server checks that the request is current, the target's access matches the recorded starting state and the proposed clients still exist. The access change, request consumption and audit event commit together. A newer valid edit replaces any pending request for that user.
- An edit with role removals or client-grant changes only takes effect immediately. Administrators cannot remove their own `ADMIN` role. Self-targeted edits and self-approval attempts generate append-only audit events and appear as alerts in **Users and access**, including attempts denied by the access policy.
- The trusted operator CLI establishes an administrator pair. While fewer than two accounts in the tenant hold `ADMIN`, it can create an `ADMIN`-only account with no client grants. The two accounts are assigned to different people. This bootstrap path uses operator database access and is available outside the application.

## Consequences

- A newly provisioned account starts with the proposed role grants pending. After approval, its current session resolves the granted roles and client access on the next request.
- Two administrators can approve ordinary role grants. If one administrator requests a grant for the other, a third administrator must review it. An administrator can also submit their own compatible role edit for the other administrator to review, with a recorded self-targeted alert.
- During deployment, pause user administration, apply the migration and reapply the runtime database grants before starting the new application version. Use the audit trail to review accounts whose conflicting roles were removed.
