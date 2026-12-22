# Deploying Credit Desk

Vercel hosts the app; a dedicated Neon PostgreSQL database holds the synthetic
demonstration data. Deployment and database changes require the owner's
authorization. The current project uses Node 24 and Sydney compute for both
services. No domain purchase is needed for the existing owned subdomain.

## Fail-closed database requirement

A hosted runtime must have `DATABASE_URL` configured for persistent PostgreSQL.
Without it, the app fails closed instead of silently using temporary PGlite.
Only disposable GitHub Actions browser smoke may set both `CI=true` and
`CREDIT_DESK_CI_PGLITE=1`; Vercel must never set the exception.
A READY Vercel build is not evidence of migrated tables or functioning login.

## 1. Project and database

1. On vercel.com, import the `credit-desk` repository. Framework: Next.js.
   Node version: 24.
2. Connect the dedicated Neon database with an encrypted production
   `DATABASE_URL` for the app role below. A Marketplace integration is optional.
   Give previews their own database branch so they never touch production data
   (SPEC 11).

### Database owner and runtime role

Run `npm run db:migrate` and authorized `npm run seed` jobs with the role that
owns the public tables. Supply its `DATABASE_URL` only to the operator job.
The seed temporarily disables each named truncate trigger in the same
transaction as the reset. PostgreSQL requires ownership to alter these
triggers and rolls back the changes if the transaction fails. If the reset
cannot immediately lock its tables, retry after database activity has cleared.
See [ADR 0021](adr/0021-database-roles-and-reseed.md) for the rationale.

After migration, use psql 15 or later to connect to the database as its owner.
On a database branch where the runtime role is absent, create it with SQL so
it receives ordinary PostgreSQL privileges.
Neon grants elevated `neon_superuser` membership to roles created in its
Console by default. Keep the runtime role outside the owner and admin roles.
[Neon role management](https://neon.com/docs/manage/roles)

Supply a generated password in the operator environment variable
`CREDIT_DESK_APP_PASSWORD`. Run psql from the repository root.

```sql
\set ON_ERROR_STOP on
\getenv app_password CREDIT_DESK_APP_PASSWORD
CREATE ROLE credit_desk_app LOGIN PASSWORD :'app_password';
\i scripts/db/runtime-grants.sql
```

The versioned [runtime grants](../scripts/db/runtime-grants.sql) are exercised
by [the runtime role test](../tests/db/runtime-role.test.ts) using application
write functions under `SET ROLE credit_desk_app`. Reapply the file after each
migration and review it when adding a write path. It includes the case,
findings and ingestion domain primitives, which currently have script or
test callers. The current schema uses application-generated IDs and requires
no sequence grants.

Set the Vercel Production `DATABASE_URL` to the production branch's
`credit_desk_app` connection string and redeploy. For an existing owner-connected
deployment, remove the owner credential from the runtime environment, rotate
the owner's password in Neon and update the operator secret. Reserve
`TRUNCATE`, trigger management and schema changes for the owner. Review grants
when a migration adds a table or an application feature adds a write path.

### Preview database credentials

Neon clones the parent branch's roles. A clone from an unprotected parent
inherits their passwords by default. Give each preview a freshly generated
`credit_desk_app` password.
[Neon branch passwords](https://neon.com/docs/guides/protected-branches#new-passwords-generated-for-postgres-roles-on-child-branches)

1. Set `CREDIT_DESK_APP_PASSWORD` in the operator environment to the unique
   preview password. From the repository root, start psql as the table owner
   on the preview branch's direct Neon endpoint. Use `\conninfo` to confirm
   the hostname matches that preview in Neon before changing the role.
2. If the role exists, run the following in psql to rotate its password and
   reapply the grants. If the role is absent, use the fresh-role SQL block above.

   ```sql
   \set ON_ERROR_STOP on
   \getenv app_password CREDIT_DESK_APP_PASSWORD
   ALTER ROLE credit_desk_app WITH PASSWORD :'app_password';
   \i scripts/db/runtime-grants.sql
   ```

3. After password setup and grants both succeed, set `DATABASE_URL` in
   Vercel's Preview environment for the matching Git branch. Use the preview
   Neon endpoint, the `credit_desk_app` login and its new password. Redeploy
   that Git branch to apply the new value.
   [Vercel branch-specific environment variables](https://vercel.com/docs/environment-variables/manage-across-environments#5-add-branch-specific-variables)

## 2. Environment variables (Production)

| Name | Value |
| --- | --- |
| `LLM_PROVIDER` | `groq` |
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` |
| `LLM_API_KEY` | Groq key (console.groq.com). Never add a payment method to that account. |
| `LLM_MODEL` | `openai/gpt-oss-120b` |
| `DEMO_PASSWORD` | A long random password to share with reviewers |
| `SESSION_SECRET` | `openssl rand -hex 32` |
| `CRON_SECRET` | Optional, `openssl rand -hex 32` |

Without `DEMO_PASSWORD` and `SESSION_SECRET` the production app returns 503
rather than serving unprotected.

## Optional one-click visitor demo

Use one-click access on a **separate fictional-only deployment**. Verify that the connected database contains only fictional records, apply migration `0011_public_demo_events`, reapply the runtime grants, and pass the non-destructive demo preflight before setting both `PUBLIC_DEMO_ENABLED=1` and `CREDIT_DESK_DATA_CLASSIFICATION=SYNTHETIC`. The latter is an operator declaration. Configure `DEMO_PASSWORD` and `SESSION_SECRET` on the server. The five one-click accounts issue signed sessions that last 60 minutes. The credit analyst can practise decisions and incident transitions, switch review mode, and rerun the agent. The other four perspectives are read-only.

Practice records, including the visitor's decision reasons, incident notes, replay and audit entries, are visible only in the signed session that created them. The Trust Panel calculates agreement from shared reviewer and simulated fixtures. The sandbox expires with the session, and the next successful one-click sign-in clears expired rows.

If the database was previously used for writable one-click sessions, verify a clean fictional baseline before enabling the feature. Earlier shared records lack reliable public-session provenance. If the baseline cannot be verified, use a fresh fictional-only database or restore a known clean fictional copy. Apply the migration and finish rolling out the new application before admitting public visitors.

**Never enable on a mixed/live dataset.** No new demo code should be deployed to the public custom domain until hosted migrations/fictional seed and accessibility/browser/security acceptance pass. Disable the switches to prevent new public sessions; rotate `SESSION_SECRET` to invalidate existing sessions. The reviewer-password path remains available for privileged synthetic demonstrations.

## Read-only synthetic database preflight

Before any owner-authorised migration or seed, explicitly select the target
with a secret `DATABASE_URL` in the operator environment. Run
`npm run demo:preflight -- --target=preview` to inspect schema, migration journal
and fictional fixture counts **without writing anything**. A successful
preflight is preliminary, not a proof of live authentication or data provenance.
See [the demo readiness runbook](runbooks/demo-readiness.md) for the full gates.
Never run seed/reset against customer records or a production dataset.

## 3. Data

The existing hosted synthetic dataset was imported with its stored explanations
and decision history, then checked for row equality. Do not reseed it during a
routine deployment. Run `npm run demo:preflight -- --target=production` with the
explicit target connection provided through the approved secret mechanism.

For the snapshot v5 rollout on an existing database, follow the
[production cutover procedure](adr/0020-snapshot-digest-covers-previous-hash.md#production-cutover).
With decision writers drained and the duplicate-predecessor preflight clear,
run `npm run db:migrate` against the approved target before deploying v5 writers.
Keep submissions paused until v5-capable instances are serving traffic.

The commands below are for a **new, empty, fictional-only database** after
explicit migration and seed authorization. `seed` replaces data. Set
`DATABASE_URL` in the operator job to the target branch's direct table-owner
connection string. Keep it out of `.env.local` and command history. Use the
owner connection for `simulate` because it reads the evaluation ground truth
in `public.labels`, which the deployed `credit_desk_app` role cannot read.

```bash
npm run db:migrate
npm run seed -- --target=production       # data, checks, 90 days of watch runs
npm run precompute                        # stored explanations; see rate-limit note
npm run simulate                          # simulated agreement history
```

`seed` refuses to reset a database that holds live decisions unless `--force`
is passed.

Provider rate limits depend on the account. Precompute resumes stored work;
check the provider's actual response and account limits before retrying. Each
run records its model. Deploying existing explanations does not require new
LLM calls. A public one-click credit analyst session can re-run the agent up to
10 times per hour per session and per address. All sessions share a hard cap of
200 admitted re-runs per rolling 24 hours to bound LLM usage. The other four
public perspectives cannot re-run the agent. One admitted re-run of a flagged
invoice can make several provider calls for tool use, submission and a retry.
Monitor actual provider usage and spend in the provider account.

### Rate-limit usage warnings

Run behind Vercel or a trusted reverse proxy. For self-hosted deployments,
restrict direct access to the application, strip incoming
`x-vercel-forwarded-for`, and overwrite `x-real-ip` with the client address.
Requests that arrive without a trusted address share a fallback bucket.

For the operations below, the app logs `rate_limit_usage_threshold` after
admitting enough requests to reach an aggregate threshold in a rolling window.
Admission uses address and, for writes, session limits. Warnings are best effort
and repeat at most once per operation per window. Logs include the operation,
threshold and window duration, and omit addresses, session IDs and credentials.

| Operation | Admitted requests | Rolling window |
| --- | ---: | --- |
| `login` | 200 | 15 minutes |
| `quick-demo` | 1,500 | 15 minutes |
| `oidc-start` | 2,000 | 15 minutes |
| `write` | 2,000 | 24 hours |

To receive notifications, route production runtime logs to the team's
monitoring service. Alert on `rate_limit_usage_threshold` for aggregate usage
and `rate_limit_usage_monitor_failed` for monitoring failures.
[Vercel runtime logs](https://vercel.com/docs/logs/runtime)

## 4. Deploy and smoke test

Canonical production URL: **https://creditdesk.roshanaryal.com**.
The hostname is attached to the `credit-desk` Vercel project and configured via
an external CNAME. The legacy `credit-desk-inky.vercel.app` hostname redirects
permanently (HTTP 308) to the canonical domain using a host-scoped, project-level
CDN routing rule. Preserve that rule if recreating or transferring the project.
This is independent of preview deployment URLs, and it does not make the
synthetic prototype a production lending application.

1. Deploy from the Vercel dashboard (or push to `main`).
2. In a private window on a laptop and on a phone: sign in, open a pending
   batch, decide on a flagged invoice in shadow mode, then open its replay and
   confirm "Checksum matches".
3. Check the Trust Panel shows the live decision in the live cohort.

## Optional: manual watch run

`/api/watch/run` runs the watch rules for the fixed demo business date
(`DEMO_TODAY`). Call it with `Authorization: Bearer $CRON_SECRET`. Because the
date does not advance, the first call records detections and later calls are
no-ops, so no cron is configured. Do not add one until the business date comes
from a real date source (#213).
