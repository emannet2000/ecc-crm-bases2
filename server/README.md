# ECC TypeScript server

See [the application README](../README.md) for setup, deployment, configuration and backups.

The server uses Express and Node.js 24's built-in SQLite driver. Commands run in `BEGIN IMMEDIATE` transactions, refresh their projections before writing, and require record versions for edits. Audit events reconstruct record state after restart. SQLite triggers reject audit UPDATE/DELETE; these are integrity guards, not a separate database-user security boundary against someone who can modify the database file.

Modules: `store.ts` (persistence), `crm.ts` and `extended.ts` (business commands), `queries.ts` (workspace queries), `workspace.ts` (portal/recovery/import/export/print), `intake.ts` (submission validation/idempotency), `workers.ts` (reminders and SMTP), and `app.ts` (HTTP sessions and API routing).

`npm test` uses disposable SQLite databases and generated credentials. It exercises baseline and extended HTTP journeys. To include real browsers after building both frontends:

```bash
ECC_BROWSER_TESTS=true CHROMIUM_PATH=/usr/bin/chromium node --import tsx --test test/journeys.test.ts
```

Set CHROMIUM_PATH to your Chromium executable, or omit it when Playwright browsers are installed. No tests should be pointed at production data.
