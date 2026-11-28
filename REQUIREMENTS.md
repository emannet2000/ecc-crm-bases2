# Implemented workflows

| Area | Behavior | Verification |
|---|---|---|
| Leads and clients | Capture, follow-up, qualification/loss, conversion/linking, identity duplicate checks, shared-contact confirmation, structured profiles and dependents | SQLite unit/HTTP journeys |
| Cases | Checklist/applicant snapshots, handler, administrator review, payment gates, lodgement evidence, decisions, refusal re-lodgement, closure and branch handover | Baseline and extended HTTP journeys |
| Documents | Protected PDF/PNG/JPEG, 10 MB limit, content signatures, SHA-256, verification, expiry, replacement/supersession, revocation | HTTP journeys |
| Finance | Integer minor units, currency-separated balances, invoices, instalment plans, payment/refund receipts, partial refunds, voiding and printable statements | HTTP journeys |
| Agreements | Draft templates, generated fixed contents/hash, expiring replacement invitations, one-use consent/signature, printable signed evidence | HTTP journeys |
| Intake | React form, original fields, photo/signature/declaration, JSON submission, idempotent retries, application inbox/import preview | HTTP and intake browser journeys |
| Access | Staff/admin branch scope, client isolation, HttpOnly sessions, password setup/recovery/change, invalidation, request headers and throttling | HTTP and portal browser journeys |
| Tasks and reporting | Appointments, milestones, reminders, overdue escalation, dashboard totals, bounded lists/filtering, CSV preview/valid-row import/export, audit | Extended HTTP journeys |
| Persistence | SQLite WAL, serialized writes, version conflicts, replay, immutable audit guards | Persistence and HTTP tests |

Operational constraints: one backend instance with local persistent storage. SQLite file ownership is the database access boundary. Existing PostgreSQL installations need a deliberate data migration; the rewrite does not silently import or remove their data. SMTP delivery is at least once. Docker deployment, SMTP delivery and backup/restore require environment-specific verification.
