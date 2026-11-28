# ECC CRM

The application is in [ecc-crm](ecc-crm/README.md): TypeScript CRM and Application Processing services, React/TypeScript staff and prospect intake, and SQLite.

```bash
cd ecc-crm
npm ci
cp .env.example .env
# Set ADMIN_PASSWORD, INTAKE_API_KEY and PROCESSING_ADMIN_KEY.
npm run build
npm start
```

Open http://localhost:8080 for staff and http://localhost:8080/apply/ for prospect intake. The supplied agreement drafts and workflow PDFs are retained as business references.

Application Processing runs separately on localhost:8090, durably queues submissions, and retries delivery to CRM. See [its operator guide](ecc-crm/processing/README.md).
