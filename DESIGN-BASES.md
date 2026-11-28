# Design bases

The supplied flow diagrams and agreement drafts remain the business references. The selected implementation is TypeScript for the server, React/TypeScript for staff and prospect intake, and SQLite for persistence.

Staff workspaces share backend records through JSON APIs. Modules call each other directly in the server. Client portal and agreement signing use the staff frontend with restricted/public API routes. Intake is a separate React build connected to the independently deployed Application Processing service. Processing owns its SQLite submission queue and forwards authenticated JSON to the shared CRM. The standard deployment serves it under `/apply/`.

The SQLite event store retains record changes and audit history. Immediate transactions serialize writers; optimistic record versions reject stale edits. Sessions, reset/signing tokens, numbering, request throttles and mail outbox persist in SQLite. A process refreshes its projections from committed events before reading or writing. The supported deployment runs one server instance with a local persistent SQLite/document volume.

Public intake submissions create leads and application records. Staff qualify leads and complete identity fields before conversion. Client record national IDs are unique; shared contacts require explicit confirmation. Cases snapshot checklists and applicants. Lodgement requires verified valid documents, administrator review and paid gated instalments. Signed agreements retain their text and hash. Finance records payments completed externally; it does not transfer funds.

Source agreements are seeded as inactive drafts for agency review. Blank terms and unsupported placeholders must be completed before activation. The print flow uses the browser's Print / Save as PDF action.
