# ECC-CRM Five-Screen Workflow Simplification

## Purpose

Simplify the staff experience in the existing ECC-CRM application. This is a conventional, non-AI UI redesign. Do not add AI, agents, recommendations, conversational interfaces, or autonomous execution.

The target is five primary operational screens:

1. **Home** — one daily work queue showing items that need attention.
2. **New Prospect** — a short, dedicated prospect registration screen.
3. **People** — one searchable workspace for prospects and clients.
4. **Applications** — one workspace for applications/cases, requirements, documents, assignments, reviews, milestones, and related tasks.
5. **Finance** — one workspace for invoices, payments, refunds, and agreements.

The five-screen target describes the primary user experience, not deletion of backend capabilities. Authorized administrative functions (team, templates, reports, audit trail, settings, reminders, calendar, imports/exports) must remain reachable through a secondary **Administration** area or contextual actions. Do not silently remove functionality.

## Existing implementation observations

- The staff app currently defines 16 primary navigation destinations in `frontend/src/main.tsx`.
- `main.tsx` owns page state, data fetching, navigation, record selection, dialogs, and the main detail modal.
- Record-specific operations are composed from `Operations.tsx` and `Extras.tsx`.
- The backend command API and workflow authorization are already established. The UI redesign must use existing API commands and state transitions.
- `workflow.ts` delegates authorization to `@ecc/contracts`; keep backend authorization authoritative.
- The existing public intake and client portal are separate experiences and must remain separate and functional.

## Target navigation

Primary navigation, in this order:

- Home
- New Prospect
- People
- Applications
- Finance

Use a prominent but compact New Prospect action. It may be a navigation destination or a persistent primary action, but it must open the same dedicated short registration experience.

Move these functions out of primary navigation without deleting them:
- Documents: accessed from the relevant application/person.
- Tasks and Calendar: surfaced in Home and in the relevant person/application context.
- Agreements: surfaced in Finance and the relevant person/application context.
- Reminders: represented in Home's due/overdue work queue; full reminder administration remains secondary.
- Reports, Audit trail, Team, Templates, Settings: under an Administration entry, visible only to roles authorized by existing permissions.
- Applications inbox/intake review: accessible from Applications for authorized staff.
- Imports and exports: retain where currently supported.

## Screen 1 — Home

Purpose: answer "What do I need to work on?"

Show a concise work queue, not a marketing hero or a wall of analytics:
- Overdue and due-today tasks/follow-ups.
- New/unassigned prospects when the user can act on them.
- Applications awaiting the user's action, review, or handover acceptance.
- Missing/rejected documents requiring staff attention.
- Finance items requiring follow-up, subject to role permissions.
- Upcoming appointments.

Each row should show a person/client, short task description, due/status indicator, and one clear Open action. Opening an item should take the user directly to the relevant person or application and relevant section/action where feasible.

Keep at most a small number of summary counts. Remove redundant cards and duplicate lists. Preserve branch and personal-work scope behavior and all server-provided totals.

## Screen 2 — New Prospect

A short form with only:
- Full name (required).
- Email or phone/contact (required according to existing backend validation).
- Destination.
- Inquiry source.
- Branch only where existing role/branch rules require it.

Save using the existing LeadCaptured command and validation. Do not add new mandatory fields unless the backend contract requires them. After saving, open the newly created person/lead workspace so staff can continue without searching.

Do not lose duplicate detection, branch assignment, audit events, or existing permission checks.

## Screen 3 — People

One searchable list containing both prospects and clients, with a simple filter:
- All
- Prospects
- Clients

Keep search, relevant status filters, branch scope, pagination, and authorized import/export. Avoid separate Leads and Clients destinations.

Opening a person should use one unified person workspace:
- Header: name, prospect/client state, contact, branch, owner.
- Primary actions based on record type and existing permissions.
- For prospects: log follow-up, qualify, mark lost, convert to client.
- For clients: edit profile, open application, view existing applications.
- Related information in one readable page: contact/profile, follow-up history, applications, dependents/family, documents, tasks/appointments, agreements, invoices/payments, activity/audit history.
- Show sections progressively; do not render every complex form at once.
- Do not require staff to re-enter person/client details when opening an application or related record.

Preserve duplicate-contact confirmation and National ID duplicate blocking.

## Screen 4 — Applications

Combine current Cases, Documents, and application inbox operational journeys into one workspace.

List:
- Client/person.
- Service/pathway and destination.
- Application status.
- Assigned processor.
- Next due date or attention indicator.

Provide useful filters without overwhelming the default view.

Opening an application should show:
- Client identity and case summary.
- Current status and progress.
- Required-document checklist and uploaded documents.
- Milestones and tasks.
- Processing/review/handover state.
- Lodgement and decision information.
- Related invoices/payment gates.
- Activity history.

Put common actions directly in context: upload document, verify/reject document, request missing items where supported, add task/appointment, assign handler, submit for review, record lodgement, record decision, close/re-lodge/transfer where permitted.

Do not weaken any existing business preconditions: required documents, payment gates, review approval, processor handover acceptance, branch isolation, case version checks, or authorization.

## Screen 5 — Finance

One finance workspace for:
- Invoices and balances.
- Payments and receipts.
- Refunds and voids.
- Instalments.
- Agreements and signing status.

Provide a compact default list with search and status filters. Opening a finance record should show its client/application context and related transactions. Keep monetary values in integer minor units and preserve currency separation. Do not combine balances across currencies.

Preserve existing finance permissions, immutable receipt/audit evidence, refund rules, and agreement signing protections. Agreements may be a contextual section or filter within Finance, not a separate top-level destination.

## Interaction and visual rules

- Use one consistent page layout and one consistent detail workspace pattern.
- Prefer inline sections and contextual actions over nested modals.
- Use short forms with progressive disclosure.
- Prefill known relationships (person, application, branch, assigned processor) when safe and authorized.
- Never ask for information already present unless confirmation is required.
- Use clear labels and plain language; avoid internal CRM jargon.
- Keep the default screen calm: one primary action per context, minimal summary cards, no duplicate navigation.
- Maintain responsive desktop and mobile behavior, keyboard accessibility, focus states, loading, empty, error, and confirmation states.
- Do not use color alone to convey status.
- Keep global search accessible.

## Non-negotiable preservation requirements

Do not:
- Add AI features or AI-based automation.
- Remove backend endpoints, commands, entity types, workflow states, audit records, or role permissions.
- Change database schema or migrations solely to accommodate the UI redesign.
- Replace real data with mock/demo data.
- duplicate business rules in the frontend.
- bypass branch access, role authorization, version conflict handling, or financial controls.
- remove the separate public intake form or client portal.
- hide an existing feature without providing an authorized route to it.

## Implementation and verification plan

1. Inspect all frontend components, routes, API usage, command definitions, role permissions, and existing UI tests before editing.
2. Map each existing navigation destination and action to one of the five screens or Administration.
3. Implement the new navigation and screen composition incrementally. Prefer extracting focused components over making `main.tsx` larger.
4. Keep existing commands, API payloads, record IDs, version handling, and permission checks.
5. Add/update UI tests for:
   - Five primary navigation destinations.
   - Prospect creation and post-save navigation.
   - People list filtering across prospects and clients.
   - Prospect qualification/conversion and client-to-application navigation.
   - Application document upload/verification/rejection and processing actions.
   - Finance invoice/payment/refund/agreement access.
   - Role and branch visibility.
   - Admin-only secondary administration.
   - Responsive navigation and direct opening of related records.
6. Run frontend TypeScript build, UI tests, live UI tests where environment permits, and the full repository test suite.
7. Fix regressions rather than weakening assertions. Report tests that could not run and why.

## Acceptance criteria

- Staff can reach the five primary screens without seeing the old 16-item primary menu.
- A prospect can be created with the short form and is immediately available in People.
- Prospects and clients can be found and managed in one People workspace.
- A client can be opened into an application without re-entering their identity/contact data.
- Application processing, documents, tasks, milestones, review, handover, lodgement, and decisions remain available in Applications.
- Invoices, payments, refunds, instalments, and agreements remain available in Finance.
- Existing admin functions remain available to authorized users under Administration.
- Existing intake and client portal remain functional.
- Backend permissions, branch isolation, audit, validation, and workflow rules are unchanged.
- TypeScript build and relevant regression tests pass.
