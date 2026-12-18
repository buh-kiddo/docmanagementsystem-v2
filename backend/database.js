const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

// Database location (override with DB_PATH in backend/.env)
const dbPath = process.env.DB_PATH
  ? path.resolve(__dirname, process.env.DB_PATH)
  : path.join(__dirname, 'data', 'dms.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new sqlite3.Database(dbPath);
db.configure('busyTimeout', 5000);

// ---------------------------------------------------------------------------
// Promise helpers
// ---------------------------------------------------------------------------
const get = (sql, params = []) => new Promise((resolve, reject) => {
  db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
});

const all = (sql, params = []) => new Promise((resolve, reject) => {
  db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
});

const run = (sql, params = []) => new Promise((resolve, reject) => {
  db.run(sql, params, function onRun(err) {
    if (err) reject(err);
    else resolve({ id: this.lastID, changes: this.changes });
  });
});

const exec = (sql) => new Promise((resolve, reject) => {
  db.exec(sql, (err) => (err ? reject(err) : resolve()));
});

// One transaction at a time: sqlite3 shares a single connection, so two
// requests opening BEGIN at once would fail. Transactions wait in line.
let txQueue = Promise.resolve();
const withTransaction = (fn) => {
  const result = txQueue.then(async () => {
    await run('BEGIN IMMEDIATE TRANSACTION');
    try {
      const value = await fn();
      await run('COMMIT');
      return value;
    } catch (err) {
      try { await run('ROLLBACK'); } catch (_) { /* already rolled back */ }
      throw err;
    }
  });
  txQueue = result.catch(() => {});
  return result;
};

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------
const DOCUMENTS_TABLE = `CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  type TEXT NOT NULL,
  description TEXT,
  document_number TEXT,
  status TEXT DEFAULT 'active',
  workflow TEXT DEFAULT 'draft',
  client_id TEXT,
  company_id TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_by TEXT,
  assigned_to TEXT,
  due_date DATETIME,
  file_name TEXT,
  file_path TEXT,
  tags TEXT,
  category TEXT,
  template_fields TEXT,
  version INTEGER DEFAULT 1,
  total_amount DECIMAL(10,2) DEFAULT 0,
  tax_amount DECIMAL(10,2) DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (company_id, document_number)
)`;

const TABLES = [
  `CREATE TABLE IF NOT EXISTS companies (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    address TEXT,
    phone TEXT,
    email TEXT,
    logo TEXT,
    document_types TEXT,
    settings TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT NOT NULL,
    company_id TEXT,
    status TEXT DEFAULT 'active',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    address TEXT,
    company_id TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  DOCUMENTS_TABLE,
  `CREATE TABLE IF NOT EXISTS document_items (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    position INTEGER DEFAULT 0,
    description TEXT NOT NULL,
    quantity DECIMAL(10,2) NOT NULL,
    unit_price DECIMAL(10,2) NOT NULL,
    tax_rate DECIMAL(5,2) DEFAULT 0,
    discount_rate DECIMAL(5,2) DEFAULT 0,
    line_total DECIMAL(10,2) NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS document_approvals (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    approver_id TEXT NOT NULL,
    status TEXT NOT NULL,
    comments TEXT,
    approved_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS document_comments (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    comment TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS document_favorites (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (document_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS document_shares (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    shared_by TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (document_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS document_versions (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    title TEXT,
    description TEXT,
    file_name TEXT,
    file_path TEXT,
    snapshot TEXT,
    changed_by TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    action TEXT NOT NULL,
    details TEXT,
    ip_address TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    username TEXT,
    ip_address TEXT,
    login_time DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_activity DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS login_attempts (
    id TEXT PRIMARY KEY,
    username TEXT,
    ip_address TEXT,
    success INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT
  )`
];

const INDEXES = [
  'CREATE INDEX IF NOT EXISTS idx_documents_company ON documents (company_id, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_items_document ON document_items (document_id)',
  'CREATE INDEX IF NOT EXISTS idx_comments_document ON document_comments (document_id)',
  'CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs (created_at)',
  'CREATE INDEX IF NOT EXISTS idx_attempts_created ON login_attempts (created_at)'
];

const columnExists = async (table, column) => {
  const cols = await all(`PRAGMA table_info(${table})`);
  return cols.some((c) => c.name === column);
};

// Bring a database made by the first version up to date.
const migrate = async () => {
  // Old version made document_number unique across ALL companies, so two
  // companies could not both have QUO-...-001. Rebuild with per-company rule.
  const docTable = await get("SELECT sql FROM sqlite_master WHERE type='table' AND name='documents'");
  if (docTable && /document_number TEXT UNIQUE/i.test(docTable.sql)) {
    const oldCols = (await all('PRAGMA table_info(documents)')).map((c) => c.name);
    await exec('PRAGMA foreign_keys = OFF; PRAGMA legacy_alter_table = ON');
    await withTransaction(async () => {
      await run('ALTER TABLE documents RENAME TO documents_old');
      await run(DOCUMENTS_TABLE);
      const cols = oldCols.join(', ');
      await run(`INSERT INTO documents (${cols}) SELECT ${cols} FROM documents_old`);
      await run('DROP TABLE documents_old');
    });
  }
  if (!(await columnExists('documents', 'updated_by'))) {
    await run('ALTER TABLE documents ADD COLUMN updated_by TEXT');
  }
  if (!(await columnExists('document_items', 'position'))) {
    await run('ALTER TABLE document_items ADD COLUMN position INTEGER DEFAULT 0');
  }
};

const initDatabase = async () => {
  await exec('PRAGMA journal_mode = WAL');
  for (const sql of TABLES) await run(sql);
  await migrate();
  for (const sql of INDEXES) await run(sql);
};

const dbHelpers = { get, all, run, exec, withTransaction };

module.exports = { db, dbPath, initDatabase, dbHelpers };
