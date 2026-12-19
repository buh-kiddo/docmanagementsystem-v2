# Document Management System (v2)

A multi-company system for business documents: **Quotations, LPOs, Invoices, Receipts and Delivery Notes**, with line items, automatic numbering, comments, favourites, sharing, version history and PDF download.

Built with React + Material-UI + Vite (frontend) and Node.js + Express + SQLite (backend).

## Roles

| Role | Can do |
|---|---|
| **Admin** | Set up companies and users, view security logs, settings, backups. No access to documents. |
| **Manager** | Everything in their own company: documents, clients, users, approving and deleting documents. |
| **User** | Create and view documents and clients in their own company. |

Every company's data is kept separate: people only ever see their own company.

## Getting started

You need [Node.js](https://nodejs.org) 22.12 or newer (22, 24 and 26 LTS work).

1. **Install** (once, and again after updating to a new version):
   ```bash
   install-dependencies.bat        # Windows
   # or
   npm run install-all
   ```
2. **Optional settings:** copy `backend/.env.example` to `backend/.env` and fill it in.
3. **Start** (development):
   ```bash
   npm run dev
   ```
   The app opens at http://localhost:3000 (the API runs on port 5000).
4. **First login:** on the very first start the server creates the admin account and prints the password in the console. It's also saved in `backend/data/initial-admin-password.txt`.
   Log in at http://localhost:3000/admin-login, open **My account** in the top bar to change the password, then delete that file.
   To choose the password yourself, set `ADMIN_PASSWORD` in `backend/.env` before the first start.

### Running it for real (production)

```bash
npm run build     # builds the React app into frontend/build
npm start         # one server on port 5000 serves both the app and the API
```

To put it online with HTTPS (Docker + Caddy), on an office PC, or on a hosting platform, see [DEPLOYMENT.md](DEPLOYMENT.md). Once online it can be installed on phones like an app.

### Test data from the old PHP system

Export the old database from phpMyAdmin (your database → **Export** → Quick, SQL), then:
```bash
cd backend
npm run import-legacy -- path/to/export.sql --password Test1234
```
This creates a separate database, `backend/data/legacy-test.db`, with the old companies, users, clients and documents; your real data is not touched. Add `--dry-run` to only see what would be imported. To open the app on it, set `DB_PATH=./data/legacy-test.db` in `backend/.env` and restart (remove the line to go back).

## Tests

```bash
npm test          # backend (about 80 tests, temporary database) and frontend (Vitest)
npm run lint      # frontend code checks
```
The backend tests never touch your real data. The PDF tests need Chrome, which Puppeteer installs automatically. GitHub Actions runs all of this, and a Docker build, on every push.

## Documents

| Type | Prefix | Prices | Notes |
|---|---|---|---|
| Quotation | QUO | Yes | Reference, valid until, shipping |
| L.P.O | LPO | Yes | Supplier quotation no., delivery date and address, signature line |
| Invoice | INV | Yes | Payment due date, client LPO no., the company's payment details |
| Receipt | REC | Optional | Amount received, payment method (Cash, M-Pesa, bank, cheque, card), reference |
| Delivery Note | DEL | No | Quantities only, delivery details, signature lines |

Every type also has notes and terms. Each company sets its own currency (KES by default), KRA PIN, payment details, default terms and which types it uses.

### Approvals

Documents start as drafts. **Send for approval** starts the company's approval workflow for that document type: a list of steps, each approved by any manager or by a named person. A workflow can apply only from a certain amount, e.g. invoices over KES 100,000 also need the director. Without a workflow, any manager approves in one step. Rejections need a reason. Editing a pending document returns it to draft. Approved documents print the preparer's and approver's names and signatures.

### Also included

- **Tasks** for follow-ups, optionally linked to a document, with assignee, due date and priority.
- **Notifications** (bell in the top bar) for approval requests, decisions, comments, sharing and tasks; optionally also by email.
- **Email** documents to clients with the PDF attached, once an admin has entered the SMTP details under System.
- **Version history**: every edit keeps the previous revision, and any revision can be compared with the current document.
- **Reports** (managers): invoiced, received and outstanding amounts, monthly totals, top clients and overdue invoices, with CSV download. A receipt counts towards an invoice when its "Payment for invoice no." matches the invoice number.
- **Phones**: the layout adapts to small screens. On the same Wi-Fi, open `http://<computer's IP>:3000` on the phone.

Numbers follow `PREFIX-DDMMYY-NNN`, counted per company and restarting each day, e.g. `QUO-181226-001`. The date uses `APP_TIMEZONE` (default `Africa/Nairobi`). Approved and archived documents are locked; a manager can move them back to draft. Every edit keeps the previous version.

## Where things are kept

| What | Where | In git? |
|---|---|---|
| Database | `backend/data/dms.db` | No |
| Automatic backups | `backend/data/backups/` | No |
| Company logos | `backend/uploads/logos/` (public, used on documents) | No |
| Attached files | `backend/uploads/files/` (only through a logged-in download) | No |
| Secrets | `backend/.env`, `backend/data/.jwt-secret` | No |

The database is copied automatically (every 24 hours by default, under **Database → Automatic backups**); also back up `backend/uploads`. The admin **System → Backup** button downloads a full backup file, which includes password hashes, so store it safely.

## Project structure

```
backend/
  server.js                 starts the server
  src/
    app.js                  Express setup and routing
    config.js               settings from backend/.env
    db.js                   SQLite schema and upgrades of older databases
    settings.js             system settings (stored in the database)
    bootstrap.js            first-run admin account
    middleware/auth.js      login check and roles
    routes/                 auth, companies, users, clients, documents, approvals, tasks, notifications, reports, admin
    documents/              types, totals, numbering, approvals, payments, version comparison, queries
    pdf/                    PDF layout (template.js) and rendering
    importer/               reading the old PHP/MySQL data
    backups.js              automatic database backups
    lib/                    shared helpers
  scripts/import-legacy.js  import command
  test/                     automated tests
frontend/
  index.html, vite.config.js, public/ (app icons, phone install files)
frontend/src/
  pages/                    login pages and the main layout
  components/documents/     documents list, form, details
  components/clients/       clients list and form
  components/companies/     companies list and settings (admin)
  components/approvals/     approvals waiting for you and workflow setup
  components/tasks/         tasks list and form
  components/reports/       sales report
  components/layout/        notification bell
  components/account/       own email, signature and password
  components/               dashboards, users, calendar, activity, admin screens
  utils/api.js              every call to the backend
  utils/format.js           money and date formatting
```

## API overview

All routes except `/api/login` and `/api` need the header `Authorization: Bearer <token>`.

- **Auth and account:** `POST /api/login`, `POST /api/logout`, `GET/PUT /api/me`, `PUT /api/me/password`, `GET/POST/DELETE /api/me/signature`, `GET /api/my-company`
- **Companies (admin):** `GET/POST /api/companies`, `PUT/DELETE /api/companies/:id`, `GET /api/companies/currencies`
- **Users:** `GET/POST /api/users`, `PUT/DELETE /api/users/:id`, `PUT /api/users/:id/reset-password`, `PUT /api/users/:id/toggle-status`
- **Clients:** `GET/POST /api/clients` (`?search=`), `GET/PUT/DELETE /api/clients/:id`
- **Documents:** `GET /api/documents/types`, `GET/POST /api/documents`, `GET/PUT/DELETE /api/documents/:id`, `GET /api/documents/:id/pdf`, `GET /api/documents/:id/file`, `GET /api/documents/:id/versions`, `PUT /api/documents/:id/workflow`, `POST /api/documents/:id/comments`, `POST /api/documents/:id/favorite`, `POST /api/documents/:id/share`, `POST /api/documents/:id/version`, `GET /api/documents/:id/versions/:version/compare`, `POST /api/documents/:id/submit`, `POST /api/documents/:id/approve`, `POST /api/documents/:id/reject`, `POST /api/documents/:id/email`, `GET /api/documents/:id/emails`
- **Approvals:** `GET /api/approvals/pending`, `GET/POST /api/approvals/workflows`, `PUT/DELETE /api/approvals/workflows/:id`
- **Tasks:** `GET/POST /api/tasks` (`?scope=mine&status=&documentId=`), `PUT/DELETE /api/tasks/:id`
- **Notifications:** `GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`
- **Reports:** `GET /api/reports/summary?from=&to=`
- **Admin:** under `/api/admin`: `audit-logs`, `login-attempts`, `active-sessions`, `sessions/:id`, `system-stats`, `cleanup-data`, `export-data`, `system-settings`, `system-backup`, `system-restore`, `system-health`, `test-email`, `backups` (list/create), `backups/:name` (download)
- **Health (public):** `GET /api/health`

## Roadmap

- [x] **Stage 1:** everything stored in the database, security fixes, tests
- [x] **Stage 2:** currency per company (KES), logo and KRA PIN on PDFs, Clients screen, shipping/notes/terms, Receipt and Delivery Note forms, editing with version history
- [x] **Stage 3:** multi-step approval workflows, tasks, version comparison, signatures, reports, notifications, email, phone layout
- [x] **Stage 4:** import of test data from the older PHP/MySQL version
- [x] **Stage 5:** Vite, frontend tests and linting, GitHub Actions, automatic backups
- [x] **Stage 6:** Docker, HTTPS deployment guide, security headers, login limits, installable on phones
- [ ] **Next:** KRA eTIMS, M-Pesa (Daraja) payments, SMS/WhatsApp

## License

MIT
