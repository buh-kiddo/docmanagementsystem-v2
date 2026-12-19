const sqlite3 = require('sqlite3');
const { dbPath } = require('./config');

let connection;

/** Opens the database on first use, so importing this module has no side effects. */
function db() {
  if (!connection) {
    connection = new sqlite3.Database(dbPath);
    connection.configure('busyTimeout', 5000);
  }
  return connection;
}

const get = (sql, params = []) => new Promise((resolve, reject) => {
  db().get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
});

const all = (sql, params = []) => new Promise((resolve, reject) => {
  db().all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
});

const run = (sql, params = []) => new Promise((resolve, reject) => {
  db().run(sql, params, function onRun(err) {
    if (err) reject(err);
    else resolve({ id: this.lastID, changes: this.changes });
  });
});

const exec = (sql) => new Promise((resolve, reject) => {
  db().exec(sql, (err) => (err ? reject(err) : resolve()));
});

// node-sqlite3 uses one connection, so concurrent BEGINs would collide.
// Transactions are queued and run one after another.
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
  currency TEXT,
  subtotal DECIMAL(12,2) DEFAULT 0,
  tax_amount DECIMAL(12,2) DEFAULT 0,
  shipping_amount DECIMAL(12,2) DEFAULT 0,
  total_amount DECIMAL(12,2) DEFAULT 0,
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
    email TEXT,
    signature_file TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    address TEXT,
    tax_pin TEXT,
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
  `CREATE TABLE IF NOT EXISTS approval_workflows (
    id TEXT PRIMARY KEY,
    company_id TEXT NOT NULL,
    name TEXT NOT NULL,
    document_type TEXT NOT NULL,
    min_amount DECIMAL(12,2) DEFAULT 0,
    active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS approval_workflow_steps (
    id TEXT PRIMARY KEY,
    workflow_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    approver_role TEXT,
    approver_user_id TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS document_approval_steps (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    run_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    approver_role TEXT,
    approver_user_id TEXT,
    status TEXT NOT NULL,
    acted_by TEXT,
    acted_at DATETIME,
    comment TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    company_id TEXT NOT NULL,
    document_id TEXT,
    title TEXT NOT NULL,
    description TEXT,
    assigned_to TEXT,
    created_by TEXT NOT NULL,
    due_date DATE,
    priority TEXT DEFAULT 'normal',
    status TEXT DEFAULT 'open',
    completed_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    message TEXT NOT NULL,
    document_id TEXT,
    task_id TEXT,
    read_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS document_emails (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    sent_by TEXT NOT NULL,
    recipients TEXT NOT NULL,
    subject TEXT,
    status TEXT NOT NULL,
    error TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT
  )`
];

const INDEXES = [
  'CREATE INDEX IF NOT EXISTS idx_clients_company ON clients (company_id, name)',
  'CREATE INDEX IF NOT EXISTS idx_documents_company ON documents (company_id, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_items_document ON document_items (document_id)',
  'CREATE INDEX IF NOT EXISTS idx_comments_document ON document_comments (document_id)',
  'CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs (created_at)',
  'CREATE INDEX IF NOT EXISTS idx_attempts_created ON login_attempts (created_at)',
  'CREATE INDEX IF NOT EXISTS idx_approval_steps_document ON document_approval_steps (document_id, run_id, position)',
  'CREATE INDEX IF NOT EXISTS idx_tasks_company ON tasks (company_id, status)',
  'CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, read_at, created_at)'
];

const columnExists = async (table, column) => {
  const cols = await all(`PRAGMA table_info(${table})`);
  return cols.some((c) => c.name === column);
};

// Upgrades databases created by version 1.
const migrate = async () => {
  // v1 made document_number unique across all companies; it is now unique per company.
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
  const addedColumns = [
    ['documents', 'updated_by', 'TEXT'],
    ['clients', 'tax_pin', 'TEXT'],
    ['users', 'email', 'TEXT'],
    ['users', 'signature_file', 'TEXT'],
    ['documents', 'currency', 'TEXT'],
    ['documents', 'subtotal', 'DECIMAL(12,2) DEFAULT 0'],
    ['documents', 'shipping_amount', 'DECIMAL(12,2) DEFAULT 0'],
    ['document_items', 'position', 'INTEGER DEFAULT 0']
  ];
  for (const [table, column, type] of addedColumns) {
    if (!(await columnExists(table, column))) {
      await run(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
  }
  await run('UPDATE documents SET subtotal = total_amount - tax_amount WHERE subtotal IS NULL OR subtotal = 0');
};

const initDatabase = async () => {
  await exec('PRAGMA journal_mode = WAL');
  for (const sql of TABLES) await run(sql);
  await migrate();
  for (const sql of INDEXES) await run(sql);
};

/** Closes the connection (it reopens on next use). Windows keeps the file locked until then. */
const closeDatabase = () => new Promise((resolve, reject) => {
  if (!connection) return resolve();
  const closing = connection;
  connection = undefined;
  closing.close((err) => (err ? reject(err) : resolve()));
});

module.exports = { initDatabase, closeDatabase, get, all, run, exec, withTransaction };
