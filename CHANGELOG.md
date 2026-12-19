# Changelog

## 2.0.0

### Stage 6
- Dockerfile (uses Debian's Chromium for PDFs) and Docker Compose with Caddy for automatic HTTPS; deployment guide in DEPLOYMENT.md.
- Security headers (Content-Security-Policy, frame and type protections, HSTS over HTTPS); `TRUST_PROXY` for running behind a proxy.
- Failed logins are limited: 10 per username or 50 per address in 15 minutes.
- Public `GET /api/health` for uptime checks.
- Installable on phones: web app manifest, icons and a service worker that caches only the app's own files.

### Stage 5
- Frontend moved from Create React App to Vite (`npm run dev` / `build` / `preview`); components are `.jsx`; `VITE_API_URL` replaces `REACT_APP_API_URL`. The dev server is reachable from phones on the same network.
- Frontend tests with Vitest and Testing Library; ESLint with React and Hooks rules.
- GitHub Actions: backend tests on Node 22 and 26, frontend lint/tests/build, Docker build.
- Automatic database backups (default every 24 hours, keeping 14) with list, download and "back up now" under Database.

### Stage 4
- `npm run import-legacy -- export.sql` reads a phpMyAdmin or mysqldump export of the old PHP system and imports companies, users, clients, documents and line items into a separate test database, with a dry-run mode and a list of anything it could not carry over.

### Stage 3
- Puppeteer upgraded to 25 so PDFs work on Node.js 26; it is now loaded only when a PDF is made. Node.js 22.12 or newer is required.
- Multi-step approval workflows per document type, optionally from an amount upwards; each step is approved by any manager or a named person. Without a workflow a manager approves in one step.
- Approve and reject (with a reason) from the document or the new Approvals page; editing a pending document returns it to draft.
- Approved PDFs show who prepared and approved the document, with uploaded signature images.
- Tasks with assignee, due date, priority and status, optionally linked to a document.
- Notifications for approval requests, decisions, comments, sharing and tasks, with an unread badge; optional email copies.
- Email documents to clients with the PDF attached (SMTP settings and a test button under System). Adds the `nodemailer` dependency.
- Compare any earlier revision with the current document.
- Invoice payment status from linked receipts; sales report with outstanding and overdue invoices and CSV export.
- My account: own email, signature and password.
- Layout adapts to phones: collapsible menu, full-screen document view.

### Stage 2
- Document types are defined once on the server (`backend/src/documents/types.js`) and drive the forms, validation and PDFs.
- Currency per company (KES by default), shown on screens and PDFs.
- New PDF layout: company logo, KRA PIN, client details, VAT and shipping totals, payment details on invoices, signature lines on LPOs, receipts and delivery notes.
- Clients screen with search, edit and delete; add a client straight from the document form.
- Shipping, notes and terms on documents; per-company default terms.
- Receipts record amount received, payment method (including M-Pesa) and reference; line items are optional.
- Delivery notes list quantities only.
- Documents can be edited until approved; every edit keeps the previous version.
- Status, assignee and due date can be changed from the document view.
- Company settings: KRA PIN, currency, payment details, default terms and enabled document types.
- Admin endpoints moved under `/api/admin`.
- Backend split into modules under `backend/src`; tests use Node's built-in test runner.
- Documents and companies screens rebuilt as smaller components; unreachable dialogs and a settings dialog that never saved were removed.
- Screens show load errors instead of failing silently.

### Stage 1
- Everything is stored in SQLite: sessions, settings, favourites, sharing, versions, workflow and audit logs survive restarts.
- Login secret and first admin password come from `backend/.env` or are generated; no default password.
- Uploaded attachments are only available to logged-in users of the same company.
- PDF downloads send the login in a header instead of the URL; text in PDFs is escaped.
- Document numbers use DDMMYY in Nairobi time and are unique per company, also when saved at the same moment.
- Ending a session, deactivating a user or changing a password logs them out.
- Companies with users or documents, and users who created documents, cannot be deleted by accident.
