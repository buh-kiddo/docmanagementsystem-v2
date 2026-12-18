# Document Management System (v2)

A multi-company system for business documents: **Quotations, LPOs, Invoices, Receipts and Delivery Notes**, with line items, automatic numbering, comments, favourites, sharing, version history and PDF download.

Built with React + Material-UI (frontend) and Node.js + Express + SQLite (backend).

## Roles

| Role | Can do |
|---|---|
| **Admin** | Set up companies and users, view security logs, settings, backups. No access to documents. |
| **Manager** | Everything in their own company: documents, clients, users, approving and deleting documents. |
| **User** | Create and view documents and clients in their own company. |

Every company's data is kept separate: people only ever see their own company.

## Getting started

You need [Node.js](https://nodejs.org) 18 or newer.

1. **Install** (once):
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
   Log in at http://localhost:3000/admin-login, click **Change password** in the top bar, then delete that file.
   To choose the password yourself, set `ADMIN_PASSWORD` in `backend/.env` before the first start.

### Running it for real (production)

```bash
npm run build     # builds the React app into frontend/build
npm start         # one server on port 5000 serves both the app and the API
```

## Tests

```bash
npm test
```
This runs about 40 checks against the whole API, using a temporary database, so your real data is never touched.

## Document numbers

`PREFIX-DDMMYY-NNN`, counted per company and restarting each day, e.g. `QUO-181226-001`.

| Type | Prefix |
|---|---|
| Quotation | QUO |
| L.P.O | LPO |
| Invoice | INV |
| Receipt | REC |
| Delivery Note | DEL |

The date uses the `APP_TIMEZONE` setting (default `Africa/Nairobi`).

## Where things are kept

| What | Where | In git? |
|---|---|---|
| Database | `backend/data/dms.db` | No |
| Company logos | `backend/uploads/logos/` (public, used on documents) | No |
| Attached files | `backend/uploads/files/` (only through a logged-in download) | No |
| Secrets | `backend/.env`, `backend/data/.jwt-secret` | No |

Back these up. The admin **System → Backup** button also downloads a full backup file, which includes password hashes, so store it safely.

## Project structure

```
backend/
  server.js              API routes
  database.js            tables, upgrades of older databases
  utils/documentNumber.js numbering and totals
  utils/pdfGenerator.js  PDF layout
  test/api.test.js       automated checks
  .env.example           settings template
frontend/
  src/pages/             login pages, main dashboard
  src/components/        screens (documents, users, companies, ...)
  src/utils/auth.js      all calls to the API
```

## API overview

All routes except `/api/login` need the header `Authorization: Bearer <token>`.

- **Auth:** `POST /api/login`, `POST /api/logout`, `GET /api/me`, `PUT /api/me/password`, `GET /api/my-company`
- **Companies (admin):** `GET/POST /api/companies`, `PUT/DELETE /api/companies/:id`
- **Users:** `GET/POST /api/users`, `PUT/DELETE /api/users/:id`, `PUT /api/users/:id/reset-password`, `PUT /api/users/:id/toggle-status`
- **Clients:** `GET/POST /api/clients`
- **Documents:** `GET/POST /api/documents`, `GET/DELETE /api/documents/:id`, `GET /api/documents/:id/pdf`, `GET /api/documents/:id/file`, `POST /api/documents/:id/comments`, `POST /api/documents/:id/favorite`, `POST /api/documents/:id/share`, `POST /api/documents/:id/version`, `GET /api/documents/:id/versions`, `PUT /api/documents/:id/workflow`
- **Admin:** `GET /api/audit-logs`, `GET /api/login-attempts`, `GET /api/active-sessions`, `DELETE /api/sessions/:id`, `GET /api/system-stats`, `POST /api/cleanup-data`, `GET /api/export-data`, `GET/PUT /api/system-settings`, `POST /api/system-backup`, `POST /api/system-restore`, `GET /api/system-health`

## Roadmap

- [x] **Stage 1:** everything stored in the database, security fixes, tests
- [ ] **Stage 2:** KES currency, company logo on PDFs, Clients screen, shipping/notes/terms, full Receipt form
- [ ] **Stage 3:** approval workflows, tasks, version comparison, signatures, reports, notifications, real email
- [ ] **Stage 4:** optional import of test data from the older PHP/MySQL version

## License

MIT
