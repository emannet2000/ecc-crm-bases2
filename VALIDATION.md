# Verification record

Validated on Node.js 24 with disposable SQLite databases and generated test credentials:

- TypeScript server and both React frontends compile for production.
- Baseline real HTTP journey: lead conversion, client edits, documents, signing, exact payment/refund balances, concurrent version conflict, intake idempotency, CSV preview/import, branch access, reminders and audit.
- Extended real HTTP journey: profile/family, payment plans, lodgement review/payment gates, milestones/appointments, submitted evidence, partial refunds, refusal/re-lodgement, transfer, portal isolation/uploads/messages, account reset and session invalidation, valid-row CSV import and pagination.
- SQLite event persistence/replay and immutable audit guards.
- Backup script snapshot restored with matching events and document content.
- Real Chromium staff journey: login, client editing, finance, intake dialog, templates, public drawn signing, desktop/mobile layout.
- Application Processing: durable retry/restart, duplicate/conflict validation, lost-acknowledgement recovery, retry exhaustion, permanent rejection and operator authentication.
- Patched production dependencies: npm installation reports zero vulnerabilities.

Real Chromium portal and prospect intake journeys passed, including uploads, request responses, messages, invoice access, password/session invalidation, mobile layout, photo/signature/declaration and confirmed submission. The Intake → Processing → CRM handoff and browser receipt recovery after reload also passed with the separate service running. Processing retry/restart tests passed. Run from `server/` after building:

```bash
ECC_BROWSER_TESTS=true CHROMIUM_PATH=/usr/bin/chromium node --import tsx --test test/journeys.test.ts
```

Docker image/Compose execution and real SMTP delivery have not been exercised in this environment. Existing PostgreSQL data is not automatically migrated. No live records or outgoing external email were used in validation.
