# 0021. Database runtime role and owner-only reseed

- Status: accepted
- Date: 2026-12-02

## Context

The app needs to read portfolio data, append audit and decision history, and
update operational state. Giving it table ownership would also let it disable
the triggers that protect history. Operators need to migrate the schema and
occasionally replace the synthetic dataset.

## Decision

- Use the SQL-created `credit_desk_app` role for the deployed app. Grant only
  the access required by runtime features and keep table ownership and admin
  role membership with operators. Keep `labels` and `watch_labels` out of the
  runtime grants so the web app and agent cannot read evaluation ground truth.
- Use the table-owner connection for migrations, authorised synthetic reseeds,
  and hosted `npm run simulate`, which reads `labels`. Keep the owner
  credential in the operator environment.
- Reseed acquires its locks with `NOWAIT`, then checks for live decisions and
  requires `--force` to discard them. It disables only the named
  `reject_truncate` triggers while resetting the locked tables. The bypass,
  reset, trigger restoration and data writes share one transaction. Commit
  leaves every guard enabled and rollback restores the prior data and trigger
  state.

## Consequences

The runtime role can append protected history while the database rejects its
attempts to rewrite or truncate it. The owner remains trusted because table
ownership permits changing trigger definitions. Review the
[runtime grants](../../scripts/db/runtime-grants.sql) when adding a runtime
database operation. See the [deployment guide](../deploy.md) for credentials
and operator commands.
