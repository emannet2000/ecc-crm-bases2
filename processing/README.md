# Application Processing

A separate TypeScript service between Prospect Intake and the shared CRM API. It owns submission validation, duplicate checks, durable delivery tracking, attempt history and retries. CRM continues to own application/lead records and follow-up workflows. Processing uses its own SQLite database and never writes the CRM database.

Flow: React Intake → Application Processing → authenticated CRM `/api/applications` → applicationId and leadId.

Build from the application root with `npm run build`. Set INTAKE_API_KEY (matching the CRM), PROCESSING_ADMIN_KEY (a different random secret), CRM_API_URL and optionally PROCESSING_DB_PATH. Run `npm run start:processing` from the root. Defaults: localhost:8090 and `data/processing.sqlite`. Keep the queue database on persistent storage. Docker Compose includes a separate processing volume/container and independent intake hosting.

`POST /api/intake/submit` accepts form fields or canonical application JSON, validates it and commits before returning **202 Accepted** with id, receiptToken and status. Invalid submissions return 422 without writing. Repeating the same external ID and content returns the same receipt; changed contents for an existing ID return 409. Intake retains the latest receipt in session storage for delivery checks after a reload in the same tab. Receipt tokens are private bearer capabilities: do not put them in public logs or analytics.

`GET /api/intake/submissions/RECEIPT_TOKEN` returns delivery status and eventual applicationId/leadId, without application contents. Intake displays saved-for-processing immediately and confirms delivery after CRM acknowledges it. A CRM outage does not lose accepted submissions.

Temporary network, timeout, rate-limit and server failures retry with exponential backoff, up to eight automatic attempts. Validation/conflict errors become Rejected; exhausted transient failures become Failed. A lease recovers in-flight work after a crash. Delivery is at least once. CRM's external-ID/content idempotency makes a retry after lost acknowledgement return the existing lead.

Operator endpoints require `Authorization: Bearer PROCESSING_ADMIN_KEY`:

- `GET /api/processing/submissions?page=0` — bounded delivery tracking list.
- `GET /api/processing/submissions/ID/attempts` — attempt history.
- `POST /api/processing/submissions/ID/retry` — retry a Failed/Rejected submission after correcting the downstream issue.

No personal application data is included in the operator list. Do not edit queued payloads: submit a corrected application with a new external ID when the content itself needs correction. Keep the intake branch/key configuration stable while draining a queue.

To back up the queue while running, use Node's SQLite backup API. Preserve the complete database, including receipts, payloads and attempt history. To restore, stop Processing and restore its database to a new data directory before restart. Recovered deliveries remain safe through CRM idempotency.
