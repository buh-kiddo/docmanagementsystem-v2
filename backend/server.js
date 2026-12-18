require('./utils/loadEnv')(require('path').join(__dirname, '.env'));

const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const { initDatabase, dbHelpers, dbPath } = require('./database');
const { DOCUMENT_TYPES, generateDocumentNumber, calculateTotals } = require('./utils/documentNumber');
const { generateDocumentPDF } = require('./utils/pdfGenerator');

const { get, all, run, withTransaction } = dbHelpers;

const app = express();
const PORT = process.env.PORT !== undefined && process.env.PORT !== '' ? parseInt(process.env.PORT, 10) : 5000;
const DATA_DIR = path.dirname(dbPath);
const UPLOADS_DIR = process.env.UPLOADS_DIR ? path.resolve(__dirname, process.env.UPLOADS_DIR) : path.join(__dirname, 'uploads');
const LOGOS_DIR = path.join(UPLOADS_DIR, 'logos');
const FILES_DIR = path.join(UPLOADS_DIR, 'files');
[DATA_DIR, LOGOS_DIR, FILES_DIR].forEach((dir) => fs.mkdirSync(dir, { recursive: true }));

// ---------------------------------------------------------------------------
// Secret used to sign logins. Set JWT_SECRET in backend/.env; if it is missing
// a random one is created once and kept in backend/data/.jwt-secret.
// ---------------------------------------------------------------------------
const loadJwtSecret = () => {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32) return process.env.JWT_SECRET;
  const secretFile = path.join(DATA_DIR, '.jwt-secret');
  if (fs.existsSync(secretFile)) return fs.readFileSync(secretFile, 'utf8').trim();
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, secret, { mode: 0o600 });
  return secret;
};
const JWT_SECRET = loadJwtSecret();

const WORKFLOW_STATES = ['draft', 'pending', 'approved', 'rejected', 'archived'];
const ROLES = ['admin', 'manager', 'user'];

// ---------------------------------------------------------------------------
// System settings (kept in the database so they survive restarts)
// ---------------------------------------------------------------------------
const DEFAULT_SETTINGS = {
  appName: 'Document Management System',
  appVersion: '2.0.0',
  maintenanceMode: false,
  maxFileSize: 10, // MB
  allowedFileTypes: ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.jpg', '.jpeg', '.png'],
  sessionTimeout: 24, // hours
  passwordPolicy: {
    minLength: 8,
    requireUppercase: false,
    requireNumbers: true,
    requireSpecialChars: false
  },
  emailSettings: {
    smtpHost: '',
    smtpPort: 587,
    smtpUser: '',
    smtpPassword: '',
    fromEmail: ''
  }
};
let systemSettings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));

const loadSettings = async () => {
  const rows = await all('SELECT key, value FROM system_settings');
  rows.forEach(({ key, value }) => {
    if (key in DEFAULT_SETTINGS) {
      try { systemSettings[key] = JSON.parse(value); } catch (_) { /* ignore bad row */ }
    }
  });
};

const saveSettings = async (settings) => {
  await withTransaction(async () => {
    for (const [key, value] of Object.entries(settings)) {
      await run(
        'INSERT INTO system_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [key, JSON.stringify(value)]
      );
    }
  });
};

const maskedSettings = () => ({
  ...systemSettings,
  emailSettings: {
    ...systemSettings.emailSettings,
    smtpPassword: systemSettings.emailSettings?.smtpPassword ? '********' : ''
  }
});

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

// SQLite stores "2026-12-18 20:15:00" in UTC with no zone. Browsers read that
// as local time, so send proper ISO strings ("...Z") instead.
const toIso = (value) => {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const s = String(value);
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(s)) return `${s.replace(' ', 'T')}Z`;
  return s;
};

const parseJSON = (value, fallback) => {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch (_) { return fallback; }
};

const clientIp = (req) => req.ip || req.socket?.remoteAddress || '';

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const checkPassword = (password) => {
  const policy = systemSettings.passwordPolicy || {};
  const p = String(password || '');
  if (p.length < (policy.minLength || 6)) return `Password must be at least ${policy.minLength || 6} characters`;
  if (policy.requireUppercase && !/[A-Z]/.test(p)) return 'Password must contain an uppercase letter';
  if (policy.requireNumbers && !/[0-9]/.test(p)) return 'Password must contain a number';
  if (policy.requireSpecialChars && !/[^A-Za-z0-9]/.test(p)) return 'Password must contain a special character';
  return null;
};

const logActivity = async (userId, action, details, ip) => {
  try {
    await run(
      'INSERT INTO audit_logs (id, user_id, action, details, ip_address) VALUES (?, ?, ?, ?, ?)',
      [uuidv4(), userId || null, action, details, ip || null]
    );
  } catch (error) {
    console.error('Failed to log activity:', error.message);
  }
};

const removeFile = (filePath) => {
  if (!filePath) return;
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(UPLOADS_DIR)) return; // never delete outside uploads
  fs.unlink(resolved, () => {});
};

// Shapes sent to the browser. Both the database names (created_at) and the
// names the screens use (createdAt) are included.
const serializeUser = (u) => u && ({
  id: u.id,
  username: u.username,
  role: u.role,
  status: u.status,
  company_id: u.company_id,
  companyId: u.company_id,
  company_name: u.company_name,
  created_at: toIso(u.created_at),
  createdAt: toIso(u.created_at)
});

const serializeCompany = (c) => c && ({
  ...c,
  document_types: parseJSON(c.document_types, DOCUMENT_TYPES),
  settings: parseJSON(c.settings, {}),
  created_at: toIso(c.created_at),
  createdAt: toIso(c.created_at)
});

const serializeComment = (c) => ({
  id: c.id,
  document_id: c.document_id,
  user_id: c.user_id,
  userId: c.user_id,
  username: c.username,
  comment: c.comment,
  text: c.comment,
  created_at: toIso(c.created_at),
  createdAt: toIso(c.created_at)
});

const serializeDocument = (d, extra = {}) => ({
  ...d,
  description: d.description || '',
  tags: parseJSON(d.tags, []),
  template_fields: parseJSON(d.template_fields, {}),
  total_amount: Number(d.total_amount) || 0,
  tax_amount: Number(d.tax_amount) || 0,
  created_at: toIso(d.created_at),
  updated_at: toIso(d.updated_at),
  due_date: toIso(d.due_date),
  file_path: undefined,
  // camelCase names used by the React screens
  companyId: d.company_id,
  clientId: d.client_id,
  createdById: d.created_by,
  createdBy: d.created_by_name || d.created_by,
  updatedBy: d.updated_by_name || d.updated_by || null,
  assignedTo: d.assigned_to,
  assignedToName: d.assigned_to_name || null,
  dueDate: toIso(d.due_date),
  fileName: d.file_name,
  createdAt: toIso(d.created_at),
  updatedAt: toIso(d.updated_at),
  ...extra
});

const DOCUMENT_SELECT = `
  SELECT d.*, c.name AS client_name, c.email AS client_email, c.phone AS client_phone,
         c.address AS client_address,
         u.username AS created_by_name, ub.username AS updated_by_name, ua.username AS assigned_to_name
  FROM documents d
  LEFT JOIN clients c ON d.client_id = c.id
  LEFT JOIN users u ON d.created_by = u.id
  LEFT JOIN users ub ON d.updated_by = ub.id
  LEFT JOIN users ua ON d.assigned_to = ua.id`;

const groupBy = (rows, key) => rows.reduce((acc, row) => {
  (acc[row[key]] = acc[row[key]] || []).push(row);
  return acc;
}, {});

// Load documents with their items, comments, favourites and shares in a few
// queries (instead of one query per document).
const loadDocuments = async (where, params, userId) => {
  const docs = await all(`${DOCUMENT_SELECT} WHERE ${where} ORDER BY d.created_at DESC`, params);
  if (docs.length === 0) return [];
  const ids = docs.map((d) => d.id);
  const marks = ids.map(() => '?').join(',');

  const [items, comments, favorites, shares] = await Promise.all([
    all(`SELECT * FROM document_items WHERE document_id IN (${marks}) ORDER BY position, created_at`, ids),
    all(`SELECT dc.*, u.username FROM document_comments dc LEFT JOIN users u ON dc.user_id = u.id
         WHERE dc.document_id IN (${marks}) ORDER BY dc.created_at DESC`, ids),
    all(`SELECT document_id, user_id FROM document_favorites WHERE document_id IN (${marks})`, ids),
    all(`SELECT ds.document_id, ds.user_id, u.username FROM document_shares ds
         LEFT JOIN users u ON ds.user_id = u.id WHERE ds.document_id IN (${marks})`, ids)
  ]);
  const itemsBy = groupBy(items, 'document_id');
  const commentsBy = groupBy(comments, 'document_id');
  const favBy = groupBy(favorites, 'document_id');
  const sharesBy = groupBy(shares, 'document_id');

  return docs.map((d) => {
    const favUsers = (favBy[d.id] || []).map((f) => f.user_id);
    return serializeDocument(d, {
      items: (itemsBy[d.id] || []).map((i) => ({
        ...i,
        quantity: Number(i.quantity),
        unit_price: Number(i.unit_price),
        tax_rate: Number(i.tax_rate),
        discount_rate: Number(i.discount_rate),
        line_total: Number(i.line_total)
      })),
      comments: (commentsBy[d.id] || []).map(serializeComment),
      favorites: favUsers.includes(userId) ? [userId] : [],
      isFavorite: favUsers.includes(userId),
      sharedWith: (sharesBy[d.id] || []).map((s) => ({ id: s.user_id, username: s.username }))
    });
  });
};

// Fetch one document that belongs to the user's company, or fail with 404.
const findCompanyDocument = async (id, companyId) => {
  const doc = await get('SELECT * FROM documents WHERE id = ? AND company_id = ?', [id, companyId]);
  if (!doc) throw new HttpError(404, 'Document not found');
  return doc;
};

// ---------------------------------------------------------------------------
// File uploads
// ---------------------------------------------------------------------------
const safeName = (original) => {
  const ext = path.extname(original || '').toLowerCase().replace(/[^.a-z0-9]/g, '');
  const base = path.basename(original || 'file', path.extname(original || ''))
    .replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'file';
  return `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${base}${ext}`;
};

const LOGO_TYPES = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];

const makeUpload = (dir, allowed) => multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, dir),
    filename: (req, file, cb) => cb(null, safeName(file.originalname))
  }),
  limits: { fileSize: (Number(systemSettings.maxFileSize) || 10) * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const list = typeof allowed === 'function' ? allowed() : allowed;
    if (list.includes(ext)) cb(null, true);
    else cb(new HttpError(400, `File type ${ext || '(none)'} is not allowed. Allowed: ${list.join(', ')}`));
  }
});

// Size limit is read when each request arrives, so a changed setting applies at once.
const uploadLogo = (req, res, next) => makeUpload(LOGOS_DIR, LOGO_TYPES).single('logo')(req, res, next);
const uploadFile = (req, res, next) => makeUpload(FILES_DIR, () => systemSettings.allowedFileTypes || []).single('file')(req, res, next);

// ---------------------------------------------------------------------------
// App setup
// ---------------------------------------------------------------------------
app.set('trust proxy', 'loopback');
const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:3000')
  .split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: '25mb' }));

// Company logos are public (they appear on screens and printed documents).
// Uploaded document files are NOT public: they go through /api/documents/:id/file.
app.use('/uploads/logos', express.static(LOGOS_DIR, { dotfiles: 'deny' }));

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------
const authenticateToken = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Please log in' });

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ message: 'Your session has expired. Please log in again.' });
  }

  // The session must still exist (logging out or an admin ending it removes it)
  const session = await get('SELECT * FROM sessions WHERE id = ?', [decoded.sessionId]);
  const timeoutMs = (Number(systemSettings.sessionTimeout) || 24) * 3600 * 1000;
  if (!session || Date.now() - new Date(toIso(session.last_activity)).getTime() > timeoutMs) {
    if (session) await run('DELETE FROM sessions WHERE id = ?', [session.id]);
    return res.status(401).json({ message: 'Your session has expired. Please log in again.' });
  }

  // The account must still exist and be active
  const user = await get('SELECT id, username, role, company_id, status FROM users WHERE id = ?', [decoded.id]);
  if (!user || user.status !== 'active') {
    await run('DELETE FROM sessions WHERE id = ?', [session.id]);
    return res.status(401).json({ message: 'Your account is not active' });
  }

  if (systemSettings.maintenanceMode && user.role !== 'admin') {
    return res.status(503).json({ message: 'System is under maintenance' });
  }

  // Record activity at most once a minute
  if (Date.now() - new Date(toIso(session.last_activity)).getTime() > 60 * 1000) {
    await run('UPDATE sessions SET last_activity = CURRENT_TIMESTAMP WHERE id = ?', [session.id]);
  }

  req.user = {
    id: user.id,
    username: user.username,
    role: user.role,
    companyId: user.company_id,
    sessionId: session.id
  };
  return next();
});

const requireRole = (roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ message: 'Insufficient permissions' });
  }
  return next();
};

app.post('/api/login', asyncHandler(async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const ip = clientIp(req);

  const user = username ? await get('SELECT * FROM users WHERE username = ?', [username]) : null;
  const passwordOk = !!user && bcrypt.compareSync(password, user.password);

  await run('INSERT INTO login_attempts (id, username, ip_address, success) VALUES (?, ?, ?, ?)',
    [uuidv4(), username, ip, passwordOk && user.status === 'active' ? 1 : 0]);

  if (!passwordOk) {
    await logActivity(null, 'FAILED_LOGIN', `Failed login attempt for ${username}`, ip);
    return res.status(401).json({ message: 'Invalid credentials' });
  }
  if (user.status !== 'active') {
    await logActivity(user.id, 'BLOCKED_LOGIN', 'Login blocked - account inactive', ip);
    return res.status(401).json({ message: 'Account is disabled' });
  }

  const sessionId = uuidv4();
  await run('INSERT INTO sessions (id, user_id, username, ip_address) VALUES (?, ?, ?, ?)',
    [sessionId, user.id, user.username, ip]);

  const token = jwt.sign(
    { id: user.id, username: user.username, role: user.role, companyId: user.company_id, sessionId },
    JWT_SECRET,
    { expiresIn: `${Number(systemSettings.sessionTimeout) || 24}h` }
  );

  await logActivity(user.id, 'LOGIN', 'User logged in successfully', ip);

  return res.json({
    token,
    user: { id: user.id, username: user.username, role: user.role, companyId: user.company_id }
  });
}));

app.post('/api/logout', authenticateToken, asyncHandler(async (req, res) => {
  await run('DELETE FROM sessions WHERE id = ?', [req.user.sessionId]);
  await logActivity(req.user.id, 'LOGOUT', 'User logged out', clientIp(req));
  res.json({ message: 'Logged out' });
}));

app.get('/api/me', authenticateToken, (req, res) => {
  res.json({ id: req.user.id, username: req.user.username, role: req.user.role, companyId: req.user.companyId });
});

// Any logged-in user can change their own password
app.put('/api/me/password', authenticateToken, asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await get('SELECT * FROM users WHERE id = ?', [req.user.id]);
  if (!user || !bcrypt.compareSync(String(currentPassword || ''), user.password)) {
    throw new HttpError(400, 'Current password is incorrect');
  }
  const problem = checkPassword(newPassword);
  if (problem) throw new HttpError(400, problem);

  await run('UPDATE users SET password = ? WHERE id = ?', [bcrypt.hashSync(newPassword, 10), user.id]);
  // Log out every other device
  await run('DELETE FROM sessions WHERE user_id = ? AND id != ?', [user.id, req.user.sessionId]);
  await logActivity(user.id, 'CHANGE_PASSWORD', 'Changed own password', clientIp(req));
  res.json({ message: 'Password changed' });
}));

// The company the logged-in manager or user belongs to
app.get('/api/my-company', authenticateToken, asyncHandler(async (req, res) => {
  if (!req.user.companyId) return res.json(null);
  const company = await get('SELECT * FROM companies WHERE id = ?', [req.user.companyId]);
  return res.json(serializeCompany(company) || null);
}));

// ---------------------------------------------------------------------------
// Companies (admin only)
// ---------------------------------------------------------------------------
app.get('/api/companies', authenticateToken, requireRole(['admin']), asyncHandler(async (req, res) => {
  const companies = await all('SELECT * FROM companies ORDER BY created_at DESC');
  res.json(companies.map(serializeCompany));
}));

app.post('/api/companies', authenticateToken, requireRole(['admin']), uploadLogo, asyncHandler(async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) {
    if (req.file) removeFile(req.file.path);
    throw new HttpError(400, 'Company name is required');
  }
  const company = {
    id: uuidv4(),
    name,
    address: req.body.address || '',
    phone: req.body.phone || '',
    email: req.body.email || '',
    logo: req.file ? req.file.filename : null,
    document_types: JSON.stringify(DOCUMENT_TYPES),
    settings: JSON.stringify({ maxUsers: 50, maxDocuments: 1000 })
  };
  await run(
    'INSERT INTO companies (id, name, address, phone, email, logo, document_types, settings) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [company.id, company.name, company.address, company.phone, company.email, company.logo, company.document_types, company.settings]
  );
  await logActivity(req.user.id, 'CREATE_COMPANY', `Created company: ${name}`, clientIp(req));
  res.status(201).json(serializeCompany(await get('SELECT * FROM companies WHERE id = ?', [company.id])));
}));

app.put('/api/companies/:id', authenticateToken, requireRole(['admin']), uploadLogo, asyncHandler(async (req, res) => {
  const existing = await get('SELECT * FROM companies WHERE id = ?', [req.params.id]);
  if (!existing) {
    if (req.file) removeFile(req.file.path);
    throw new HttpError(404, 'Company not found');
  }
  const name = req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
  if (!name) throw new HttpError(400, 'Company name is required');

  const logo = req.file ? req.file.filename : existing.logo;
  await run(
    'UPDATE companies SET name = ?, address = ?, phone = ?, email = ?, logo = ? WHERE id = ?',
    [
      name,
      req.body.address ?? existing.address,
      req.body.phone ?? existing.phone,
      req.body.email ?? existing.email,
      logo,
      existing.id
    ]
  );
  if (req.file && existing.logo) removeFile(path.join(LOGOS_DIR, existing.logo));

  await logActivity(req.user.id, 'UPDATE_COMPANY', `Updated company: ${name}`, clientIp(req));
  res.json(serializeCompany(await get('SELECT * FROM companies WHERE id = ?', [existing.id])));
}));

app.delete('/api/companies/:id', authenticateToken, requireRole(['admin']), asyncHandler(async (req, res) => {
  const company = await get('SELECT * FROM companies WHERE id = ?', [req.params.id]);
  if (!company) throw new HttpError(404, 'Company not found');

  const { users } = await get('SELECT COUNT(*) AS users FROM users WHERE company_id = ?', [company.id]);
  const { docs } = await get('SELECT COUNT(*) AS docs FROM documents WHERE company_id = ?', [company.id]);
  if (users > 0 || docs > 0) {
    throw new HttpError(400,
      `"${company.name}" still has ${users} user(s) and ${docs} document(s). ` +
      'Remove or move them first, so no records are lost by accident.');
  }

  await withTransaction(async () => {
    await run('DELETE FROM clients WHERE company_id = ?', [company.id]);
    await run('DELETE FROM companies WHERE id = ?', [company.id]);
  });
  if (company.logo) removeFile(path.join(LOGOS_DIR, company.logo));

  await logActivity(req.user.id, 'DELETE_COMPANY', `Deleted company: ${company.name}`, clientIp(req));
  res.json({ message: 'Company deleted successfully' });
}));

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------
app.get('/api/users', authenticateToken, asyncHandler(async (req, res) => {
  let rows;
  if (req.user.role === 'admin') {
    rows = await all(`SELECT u.*, c.name AS company_name FROM users u
      LEFT JOIN companies c ON u.company_id = c.id
      WHERE u.role != 'admin' ORDER BY u.created_at DESC`);
  } else {
    // Managers and users only ever see people in their own company
    rows = await all(`SELECT u.*, c.name AS company_name FROM users u
      LEFT JOIN companies c ON u.company_id = c.id
      WHERE u.role != 'admin' AND u.company_id = ? ORDER BY u.created_at DESC`, [req.user.companyId]);
  }
  res.json(rows.map(serializeUser));
}));

app.post('/api/users', authenticateToken, requireRole(['admin', 'manager']), asyncHandler(async (req, res) => {
  const username = String(req.body.username || '').trim();
  const { password } = req.body;
  if (!/^[A-Za-z0-9._@-]{3,50}$/.test(username)) {
    throw new HttpError(400, 'Username must be 3-50 characters: letters, numbers, . _ @ -');
  }
  const problem = checkPassword(password);
  if (problem) throw new HttpError(400, problem);

  let role = req.body.role || 'user';
  let companyId = req.body.companyId || req.body.company_id;
  if (req.user.role === 'manager') {
    // Managers can only add regular users to their own company
    role = 'user';
    companyId = req.user.companyId;
  }
  if (!['manager', 'user'].includes(role)) throw new HttpError(400, 'Role must be manager or user');
  if (!companyId || !(await get('SELECT id FROM companies WHERE id = ?', [companyId]))) {
    throw new HttpError(400, 'Please choose a valid company');
  }
  if (await get('SELECT id FROM users WHERE username = ?', [username])) {
    throw new HttpError(400, 'Username already exists');
  }

  const userId = uuidv4();
  await run(
    'INSERT INTO users (id, username, password, role, company_id, status) VALUES (?, ?, ?, ?, ?, ?)',
    [userId, username, bcrypt.hashSync(password, 10), role, companyId, 'active']
  );
  await logActivity(req.user.id, 'CREATE_USER', `Created user: ${username} (${role})`, clientIp(req));
  res.status(201).json(serializeUser(await get('SELECT * FROM users WHERE id = ?', [userId])));
}));

app.put('/api/users/:id', authenticateToken, requireRole(['admin', 'manager']), asyncHandler(async (req, res) => {
  const user = await get("SELECT * FROM users WHERE id = ? AND role != 'admin'", [req.params.id]);
  if (!user) throw new HttpError(404, 'User not found');

  if (req.user.role === 'manager') {
    if (user.company_id !== req.user.companyId) throw new HttpError(403, 'Can only update users in your company');
    if (user.role !== 'user') throw new HttpError(403, 'Managers can only edit regular users');
  }

  const username = req.body.username !== undefined ? String(req.body.username).trim() : user.username;
  if (!/^[A-Za-z0-9._@-]{3,50}$/.test(username)) {
    throw new HttpError(400, 'Username must be 3-50 characters: letters, numbers, . _ @ -');
  }
  if (username !== user.username && await get('SELECT id FROM users WHERE username = ?', [username])) {
    throw new HttpError(400, 'Username already exists');
  }
  const status = req.body.status || user.status;
  if (!['active', 'inactive'].includes(status)) throw new HttpError(400, 'Status must be active or inactive');

  let { role } = user;
  let companyId = user.company_id;
  if (req.user.role === 'admin') {
    role = req.body.role || user.role;
    companyId = req.body.companyId || req.body.company_id || user.company_id;
    if (!['manager', 'user'].includes(role)) throw new HttpError(400, 'Role must be manager or user');
    if (!(await get('SELECT id FROM companies WHERE id = ?', [companyId]))) throw new HttpError(400, 'Please choose a valid company');
  }

  await run('UPDATE users SET username = ?, role = ?, company_id = ?, status = ? WHERE id = ?',
    [username, role, companyId, status, user.id]);
  if (status === 'inactive') await run('DELETE FROM sessions WHERE user_id = ?', [user.id]);

  await logActivity(req.user.id, 'UPDATE_USER', `Updated user: ${username}`, clientIp(req));
  res.json(serializeUser(await get('SELECT * FROM users WHERE id = ?', [user.id])));
}));

app.put('/api/users/:id/reset-password', authenticateToken, requireRole(['admin', 'manager']), asyncHandler(async (req, res) => {
  const user = await get("SELECT * FROM users WHERE id = ? AND role != 'admin'", [req.params.id]);
  if (!user) throw new HttpError(404, 'User not found');
  if (req.user.role === 'manager' && (user.company_id !== req.user.companyId || user.role !== 'user')) {
    throw new HttpError(403, 'Managers can only reset passwords for users in their company');
  }
  const problem = checkPassword(req.body.newPassword);
  if (problem) throw new HttpError(400, problem);

  await run('UPDATE users SET password = ? WHERE id = ?', [bcrypt.hashSync(req.body.newPassword, 10), user.id]);
  await run('DELETE FROM sessions WHERE user_id = ?', [user.id]);
  await logActivity(req.user.id, 'RESET_PASSWORD', `Reset password for ${user.username}`, clientIp(req));
  res.json({ message: 'Password reset successfully' });
}));

app.put('/api/users/:id/toggle-status', authenticateToken, requireRole(['admin', 'manager']), asyncHandler(async (req, res) => {
  const user = await get("SELECT * FROM users WHERE id = ? AND role != 'admin'", [req.params.id]);
  if (!user) throw new HttpError(404, 'User not found');
  if (req.user.role === 'manager' && (user.company_id !== req.user.companyId || user.role !== 'user')) {
    throw new HttpError(403, 'Managers can only change users in their company');
  }
  const newStatus = user.status === 'active' ? 'inactive' : 'active';
  await run('UPDATE users SET status = ? WHERE id = ?', [newStatus, user.id]);
  if (newStatus === 'inactive') await run('DELETE FROM sessions WHERE user_id = ?', [user.id]);

  await logActivity(req.user.id, 'UPDATE_USER', `Set ${user.username} to ${newStatus}`, clientIp(req));
  res.json(serializeUser(await get('SELECT * FROM users WHERE id = ?', [user.id])));
}));

app.delete('/api/users/:id', authenticateToken, requireRole(['admin']), asyncHandler(async (req, res) => {
  const user = await get("SELECT * FROM users WHERE id = ? AND role != 'admin'", [req.params.id]);
  if (!user) throw new HttpError(404, 'User not found');

  const { docs } = await get('SELECT COUNT(*) AS docs FROM documents WHERE created_by = ?', [user.id]);
  if (docs > 0) {
    throw new HttpError(400,
      `${user.username} created ${docs} document(s). Deactivate the account instead, so those records keep their author.`);
  }

  await withTransaction(async () => {
    await run('DELETE FROM sessions WHERE user_id = ?', [user.id]);
    await run('DELETE FROM document_favorites WHERE user_id = ?', [user.id]);
    await run('DELETE FROM document_shares WHERE user_id = ?', [user.id]);
    await run('UPDATE documents SET assigned_to = NULL WHERE assigned_to = ?', [user.id]);
    await run('DELETE FROM users WHERE id = ?', [user.id]);
  });
  await logActivity(req.user.id, 'DELETE_USER', `Deleted user: ${user.username}`, clientIp(req));
  res.json({ message: 'User deleted successfully' });
}));

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------
app.get('/api/clients', authenticateToken, requireRole(['manager', 'user']), asyncHandler(async (req, res) => {
  const clients = await all('SELECT * FROM clients WHERE company_id = ? ORDER BY name', [req.user.companyId]);
  res.json(clients.map((c) => ({ ...c, created_at: toIso(c.created_at), createdAt: toIso(c.created_at) })));
}));

app.post('/api/clients', authenticateToken, requireRole(['manager', 'user']), asyncHandler(async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) throw new HttpError(400, 'Client name is required');
  const clientId = uuidv4();
  await run(
    'INSERT INTO clients (id, name, email, phone, address, company_id) VALUES (?, ?, ?, ?, ?, ?)',
    [clientId, name, req.body.email || '', req.body.phone || '', req.body.address || '', req.user.companyId]
  );
  await logActivity(req.user.id, 'CREATE_CLIENT', `Created client: ${name}`, clientIp(req));
  res.status(201).json(await get('SELECT * FROM clients WHERE id = ?', [clientId]));
}));

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------
app.get('/api/documents', authenticateToken, requireRole(['manager', 'user']), asyncHandler(async (req, res) => {
  res.json(await loadDocuments('d.company_id = ?', [req.user.companyId], req.user.id));
}));

app.get('/api/documents/:id', authenticateToken, requireRole(['manager', 'user']), asyncHandler(async (req, res) => {
  const [doc] = await loadDocuments('d.id = ? AND d.company_id = ?', [req.params.id, req.user.companyId], req.user.id);
  if (!doc) throw new HttpError(404, 'Document not found');
  res.json(doc);
}));

app.post('/api/documents', authenticateToken, requireRole(['manager', 'user']), uploadFile, asyncHandler(async (req, res) => {
  const cleanup = () => { if (req.file) removeFile(req.file.path); };
  const title = String(req.body.title || '').trim();
  const { type } = req.body;

  try {
    if (!title) throw new HttpError(400, 'Title is required');
    if (!DOCUMENT_TYPES.includes(type)) throw new HttpError(400, 'Unknown document type');

    const parsedItems = parseJSON(req.body.items, []);
    if (!Array.isArray(parsedItems)) throw new HttpError(400, 'Items must be a list');
    const totals = calculateTotals(parsedItems.filter((i) => String(i.description || '').trim()));

    const clientId = req.body.client_id || null;
    if (clientId && !(await get('SELECT id FROM clients WHERE id = ? AND company_id = ?', [clientId, req.user.companyId]))) {
      throw new HttpError(400, 'Client not found');
    }

    const tags = parseJSON(req.body.tags, []);
    const templateFields = parseJSON(req.body.template_fields, {});
    const documentId = uuidv4();

    const documentNumber = await withTransaction(async () => {
      const number = await generateDocumentNumber(type, req.user.companyId);
      await run(`
        INSERT INTO documents (
          id, title, type, description, document_number, client_id, company_id,
          created_by, file_name, file_path, tags, category, template_fields,
          total_amount, tax_amount, status, workflow
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
        documentId, title, type, req.body.description || '', number, clientId,
        req.user.companyId, req.user.id, req.file ? req.file.originalname : null,
        req.file ? req.file.path : null, JSON.stringify(Array.isArray(tags) ? tags : []),
        req.body.category || '', JSON.stringify(templateFields || {}),
        totals.total_amount, totals.tax_amount, 'active', 'draft'
      ]);
      for (const item of totals.items) {
        await run(`
          INSERT INTO document_items (id, document_id, position, description, quantity, unit_price,
            tax_rate, discount_rate, line_total) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
          uuidv4(), documentId, item.position, item.description, item.quantity,
          item.unit_price, item.tax_rate, item.discount_rate, item.line_total
        ]);
      }
      return number;
    });

    await logActivity(req.user.id, 'CREATE_DOCUMENT', `Created ${type} ${documentNumber}: ${title}`, clientIp(req));
    const [created] = await loadDocuments('d.id = ?', [documentId], req.user.id);
    res.status(201).json(created);
  } catch (err) {
    cleanup();
    throw err;
  }
}));

app.delete('/api/documents/:id', authenticateToken, requireRole(['manager']), asyncHandler(async (req, res) => {
  const doc = await findCompanyDocument(req.params.id, req.user.companyId);
  const versions = await all('SELECT file_path FROM document_versions WHERE document_id = ?', [doc.id]);

  await withTransaction(async () => {
    for (const table of ['document_items', 'document_comments', 'document_favorites',
      'document_shares', 'document_versions', 'document_approvals']) {
      await run(`DELETE FROM ${table} WHERE document_id = ?`, [doc.id]);
    }
    await run('DELETE FROM documents WHERE id = ?', [doc.id]);
  });

  removeFile(doc.file_path);
  versions.forEach((v) => removeFile(v.file_path));
  await logActivity(req.user.id, 'DELETE_DOCUMENT', `Deleted ${doc.type} ${doc.document_number}: ${doc.title}`, clientIp(req));
  res.json({ message: 'Document deleted successfully' });
}));

// Download the file attached to a document (only for people in the same company)
app.get('/api/documents/:id/file', authenticateToken, requireRole(['manager', 'user']), asyncHandler(async (req, res) => {
  const doc = await findCompanyDocument(req.params.id, req.user.companyId);
  if (!doc.file_path || !fs.existsSync(doc.file_path)) throw new HttpError(404, 'This document has no attached file');
  res.download(path.resolve(doc.file_path), doc.file_name || path.basename(doc.file_path));
}));

app.post('/api/documents/:id/comments', authenticateToken, requireRole(['manager', 'user']), asyncHandler(async (req, res) => {
  const doc = await findCompanyDocument(req.params.id, req.user.companyId);
  const comment = String(req.body.comment || '').trim();
  if (!comment) throw new HttpError(400, 'Comment cannot be empty');

  const commentId = uuidv4();
  await run('INSERT INTO document_comments (id, document_id, user_id, comment) VALUES (?, ?, ?, ?)',
    [commentId, doc.id, req.user.id, comment]);
  const row = await get(`SELECT dc.*, u.username FROM document_comments dc
    LEFT JOIN users u ON dc.user_id = u.id WHERE dc.id = ?`, [commentId]);
  res.status(201).json(serializeComment(row));
}));

app.post('/api/documents/:id/favorite', authenticateToken, requireRole(['manager', 'user']), asyncHandler(async (req, res) => {
  const doc = await findCompanyDocument(req.params.id, req.user.companyId);
  const existing = await get('SELECT id FROM document_favorites WHERE document_id = ? AND user_id = ?', [doc.id, req.user.id]);
  if (existing) {
    await run('DELETE FROM document_favorites WHERE id = ?', [existing.id]);
  } else {
    await run('INSERT INTO document_favorites (id, document_id, user_id) VALUES (?, ?, ?)', [uuidv4(), doc.id, req.user.id]);
  }
  res.json({ isFavorite: !existing });
}));

app.post('/api/documents/:id/share', authenticateToken, requireRole(['manager', 'user']), asyncHandler(async (req, res) => {
  const doc = await findCompanyDocument(req.params.id, req.user.companyId);
  const userIds = Array.isArray(req.body.userIds) ? [...new Set(req.body.userIds)] : [];

  // Only people in the same company can be shared with
  const valid = userIds.length
    ? await all(`SELECT id, username FROM users WHERE company_id = ? AND id IN (${userIds.map(() => '?').join(',')})`,
      [req.user.companyId, ...userIds])
    : [];
  if (valid.length !== userIds.length) throw new HttpError(400, 'You can only share with people in your company');

  await withTransaction(async () => {
    await run('DELETE FROM document_shares WHERE document_id = ?', [doc.id]);
    for (const u of valid) {
      await run('INSERT INTO document_shares (id, document_id, user_id, shared_by) VALUES (?, ?, ?, ?)',
        [uuidv4(), doc.id, u.id, req.user.id]);
    }
  });
  await logActivity(req.user.id, 'SHARE_DOCUMENT',
    `Shared ${doc.document_number} with ${valid.map((u) => u.username).join(', ') || 'nobody'}`, clientIp(req));
  res.json({ message: 'Document shared successfully', sharedWith: valid });
}));

// Save a new version: the current state is kept in the history first
app.post('/api/documents/:id/version', authenticateToken, requireRole(['manager', 'user']), uploadFile, asyncHandler(async (req, res) => {
  let doc;
  try {
    doc = await findCompanyDocument(req.params.id, req.user.companyId);
  } catch (err) {
    if (req.file) removeFile(req.file.path);
    throw err;
  }
  const items = await all('SELECT * FROM document_items WHERE document_id = ? ORDER BY position', [doc.id]);

  await withTransaction(async () => {
    await run(`INSERT INTO document_versions (id, document_id, version, title, description, file_name, file_path, snapshot, changed_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
      uuidv4(), doc.id, doc.version || 1, doc.title, doc.description, doc.file_name, doc.file_path,
      JSON.stringify({ ...doc, items }), doc.updated_by || doc.created_by
    ]);
    await run(`UPDATE documents SET version = ?, title = ?, description = ?, file_name = ?, file_path = ?,
      updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [
      (doc.version || 1) + 1,
      String(req.body.title || '').trim() || doc.title,
      req.body.description !== undefined ? req.body.description : doc.description,
      req.file ? req.file.originalname : doc.file_name,
      req.file ? req.file.path : doc.file_path,
      req.user.id,
      doc.id
    ]);
  });

  await logActivity(req.user.id, 'NEW_VERSION', `Saved version ${(doc.version || 1) + 1} of ${doc.document_number}`, clientIp(req));
  const [updated] = await loadDocuments('d.id = ?', [doc.id], req.user.id);
  res.json(updated);
}));

app.get('/api/documents/:id/versions', authenticateToken, requireRole(['manager', 'user']), asyncHandler(async (req, res) => {
  const doc = await findCompanyDocument(req.params.id, req.user.companyId);
  const rows = await all(`SELECT v.id, v.version, v.title, v.description, v.file_name, v.created_at, u.username AS changed_by_name
    FROM document_versions v LEFT JOIN users u ON v.changed_by = u.id
    WHERE v.document_id = ? ORDER BY v.version DESC`, [doc.id]);
  res.json(rows.map((v) => ({ ...v, created_at: toIso(v.created_at), createdAt: toIso(v.created_at) })));
}));

app.put('/api/documents/:id/workflow', authenticateToken, requireRole(['manager', 'user']), asyncHandler(async (req, res) => {
  const doc = await findCompanyDocument(req.params.id, req.user.companyId);
  const workflow = req.body.workflow || doc.workflow;
  if (!WORKFLOW_STATES.includes(workflow)) throw new HttpError(400, `Workflow must be one of: ${WORKFLOW_STATES.join(', ')}`);
  if (workflow === 'approved' && req.user.role !== 'manager' && doc.workflow !== 'approved') {
    throw new HttpError(403, 'Only a manager can approve a document');
  }

  let assignedTo = doc.assigned_to;
  if (req.body.assignedTo !== undefined) {
    assignedTo = req.body.assignedTo || null;
    if (assignedTo && !(await get('SELECT id FROM users WHERE id = ? AND company_id = ?', [assignedTo, req.user.companyId]))) {
      throw new HttpError(400, 'Can only assign to someone in your company');
    }
  }
  let dueDate = doc.due_date;
  if (req.body.dueDate !== undefined) {
    dueDate = req.body.dueDate || null;
    if (dueDate && Number.isNaN(new Date(dueDate).getTime())) throw new HttpError(400, 'Invalid due date');
  }

  await run(`UPDATE documents SET workflow = ?, assigned_to = ?, due_date = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?`, [workflow, assignedTo, dueDate, req.user.id, doc.id]);
  if (workflow !== doc.workflow) {
    await logActivity(req.user.id, 'UPDATE_WORKFLOW', `${doc.document_number}: ${doc.workflow} → ${workflow}`, clientIp(req));
  }
  const [updated] = await loadDocuments('d.id = ?', [doc.id], req.user.id);
  res.json(updated);
}));

// PDF of a document. The login travels in the Authorization header, not the web address.
app.get('/api/documents/:id/pdf', authenticateToken, requireRole(['manager', 'user']), asyncHandler(async (req, res) => {
  const document = await get(`
    SELECT d.*, c.name AS client_name, c.email AS client_email, c.phone AS client_phone, c.address AS client_address
    FROM documents d LEFT JOIN clients c ON d.client_id = c.id
    WHERE d.id = ? AND d.company_id = ?`, [req.params.id, req.user.companyId]);
  if (!document) throw new HttpError(404, 'Document not found');

  const items = await all('SELECT * FROM document_items WHERE document_id = ? ORDER BY position, created_at', [document.id]);
  const company = await get('SELECT * FROM companies WHERE id = ?', [req.user.companyId]);
  const client = document.client_name ? {
    name: document.client_name,
    email: document.client_email,
    phone: document.client_phone,
    address: document.client_address
  } : null;

  const pdf = await generateDocumentPDF(document, items, client, company);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${String(document.document_number).replace(/[^A-Za-z0-9-]/g, '')}.pdf"`);
  res.send(Buffer.from(pdf));
}));

// ---------------------------------------------------------------------------
// Security & monitoring (admin only)
// ---------------------------------------------------------------------------
app.get('/api/audit-logs', authenticateToken, requireRole(['admin']), asyncHandler(async (req, res) => {
  const rows = await all(`SELECT a.*, u.username FROM audit_logs a LEFT JOIN users u ON a.user_id = u.id
    ORDER BY a.created_at DESC LIMIT 200`);
  res.json(rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    username: r.username,
    action: r.action,
    details: r.details,
    ip: r.ip_address,
    timestamp: toIso(r.created_at)
  })));
}));

app.get('/api/login-attempts', authenticateToken, requireRole(['admin']), asyncHandler(async (req, res) => {
  const rows = await all('SELECT * FROM login_attempts ORDER BY created_at DESC LIMIT 100');
  res.json(rows.map((r) => ({
    id: r.id, username: r.username, ip: r.ip_address, success: !!r.success, timestamp: toIso(r.created_at)
  })));
}));

const activeSessionCutoff = () => `-${Number(systemSettings.sessionTimeout) || 24} hours`;

app.get('/api/active-sessions', authenticateToken, requireRole(['admin']), asyncHandler(async (req, res) => {
  const rows = await all(`SELECT * FROM sessions WHERE last_activity >= datetime('now', ?)
    ORDER BY last_activity DESC`, [activeSessionCutoff()]);
  res.json(rows.map((s) => ({
    id: s.id,
    userId: s.user_id,
    username: s.username,
    ip: s.ip_address,
    loginTime: toIso(s.login_time),
    lastActivity: toIso(s.last_activity),
    current: s.id === req.user.sessionId
  })));
}));

app.delete('/api/sessions/:sessionId', authenticateToken, requireRole(['admin']), asyncHandler(async (req, res) => {
  const session = await get('SELECT * FROM sessions WHERE id = ?', [req.params.sessionId]);
  if (session) {
    await run('DELETE FROM sessions WHERE id = ?', [session.id]);
    await logActivity(req.user.id, 'TERMINATE_SESSION', `Terminated session for ${session.username}`, clientIp(req));
  }
  res.json({ message: 'Session terminated' });
}));

// ---------------------------------------------------------------------------
// Database management (admin only)
// ---------------------------------------------------------------------------
const count = async (sql, params = []) => (await get(sql, params)).n;

app.get('/api/system-stats', authenticateToken, requireRole(['admin']), asyncHandler(async (req, res) => {
  res.json({
    companies: await count('SELECT COUNT(*) AS n FROM companies'),
    users: await count("SELECT COUNT(*) AS n FROM users WHERE role != 'admin'"),
    documents: await count('SELECT COUNT(*) AS n FROM documents'),
    clients: await count('SELECT COUNT(*) AS n FROM clients'),
    auditLogs: await count('SELECT COUNT(*) AS n FROM audit_logs'),
    activeSessions: await count("SELECT COUNT(*) AS n FROM sessions WHERE last_activity >= datetime('now', ?)", [activeSessionCutoff()]),
    failedLogins: await count('SELECT COUNT(*) AS n FROM login_attempts WHERE success = 0')
  });
}));

app.post('/api/cleanup-data', authenticateToken, requireRole(['admin']), asyncHandler(async (req, res) => {
  const { type } = req.body;
  let result;
  switch (type) {
    case 'old-logs':
      result = await run("DELETE FROM audit_logs WHERE created_at < datetime('now', '-7 days')");
      break;
    case 'old-attempts':
      result = await run("DELETE FROM login_attempts WHERE created_at < datetime('now', '-1 day')");
      break;
    case 'inactive-sessions':
      result = await run("DELETE FROM sessions WHERE last_activity < datetime('now', ?)", [activeSessionCutoff()]);
      break;
    default:
      throw new HttpError(400, 'Unknown cleanup type');
  }
  await logActivity(req.user.id, 'DATA_CLEANUP', `Cleaned ${result.changes} ${type} records`, clientIp(req));
  res.json({ message: `Cleaned ${result.changes} records`, count: result.changes });
}));

app.get('/api/export-data', authenticateToken, requireRole(['admin']), asyncHandler(async (req, res) => {
  const exportData = {
    companies: (await all('SELECT * FROM companies')).map(serializeCompany),
    users: (await all("SELECT * FROM users WHERE role != 'admin'")).map(serializeUser),
    clients: await all('SELECT * FROM clients'),
    documents: await loadDocuments('1 = 1', [], req.user.id),
    exportDate: new Date().toISOString()
  };
  await logActivity(req.user.id, 'DATA_EXPORT', 'Exported system data', clientIp(req));
  res.json(exportData);
}));

// ---------------------------------------------------------------------------
// System management (admin only)
// ---------------------------------------------------------------------------
app.get('/api/system-settings', authenticateToken, requireRole(['admin']), (req, res) => {
  res.json(maskedSettings());
});

app.put('/api/system-settings', authenticateToken, requireRole(['admin']), asyncHandler(async (req, res) => {
  const incoming = req.body || {};
  const next = { ...systemSettings };
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (key === 'appVersion' || incoming[key] === undefined) continue;
    next[key] = incoming[key];
  }
  // Keep the stored mail password if the masked value comes back unchanged
  if (incoming.emailSettings) {
    next.emailSettings = { ...systemSettings.emailSettings, ...incoming.emailSettings };
    if (incoming.emailSettings.smtpPassword === '********') {
      next.emailSettings.smtpPassword = systemSettings.emailSettings.smtpPassword;
    }
  }
  next.maintenanceMode = !!next.maintenanceMode;
  next.maxFileSize = Math.min(Math.max(Number(next.maxFileSize) || 10, 1), 200);
  next.sessionTimeout = Math.min(Math.max(Number(next.sessionTimeout) || 24, 1), 720);
  if (!Array.isArray(next.allowedFileTypes)) next.allowedFileTypes = DEFAULT_SETTINGS.allowedFileTypes;
  next.allowedFileTypes = next.allowedFileTypes
    .map((e) => String(e).trim().toLowerCase())
    .filter((e) => /^\.[a-z0-9]{1,8}$/.test(e) && !['.html', '.htm', '.js', '.svg', '.exe', '.bat'].includes(e));

  await saveSettings(next);
  systemSettings = next;
  await logActivity(req.user.id, 'UPDATE_SETTINGS', 'Updated system settings', clientIp(req));
  res.json(maskedSettings());
}));

// Full backup of every table, including password hashes, so it can be restored.
// Keep backup files somewhere safe.
const BACKUP_TABLES = ['companies', 'users', 'clients', 'documents', 'document_items', 'document_comments',
  'document_favorites', 'document_shares', 'document_versions', 'document_approvals', 'audit_logs', 'system_settings'];

app.post('/api/system-backup', authenticateToken, requireRole(['admin']), asyncHandler(async (req, res) => {
  const tables = {};
  for (const table of BACKUP_TABLES) tables[table] = await all(`SELECT * FROM ${table}`);
  await logActivity(req.user.id, 'SYSTEM_BACKUP', 'Created system backup', clientIp(req));
  res.json({ format: 'dms-backup', formatVersion: 2, backupDate: new Date().toISOString(), tables });
}));

app.post('/api/system-restore', authenticateToken, requireRole(['admin']), asyncHandler(async (req, res) => {
  const { backup } = req.body || {};
  if (!backup || backup.format !== 'dms-backup' || typeof backup.tables !== 'object') {
    throw new HttpError(400, 'This is not a backup file made by this system');
  }
  const backupUsers = backup.tables.users || [];
  const keepCurrentAdmin = !backupUsers.some((u) => u.role === 'admin' && u.password);

  await withTransaction(async () => {
    for (const table of BACKUP_TABLES) {
      const rows = backup.tables[table];
      if (!Array.isArray(rows)) continue;
      const columns = (await all(`PRAGMA table_info(${table})`)).map((c) => c.name);
      if (table === 'users' && keepCurrentAdmin) {
        await run("DELETE FROM users WHERE role != 'admin'");
      } else {
        await run(`DELETE FROM ${table}`);
      }
      for (const row of rows) {
        if (table === 'users' && keepCurrentAdmin && row.role === 'admin') continue;
        if (table === 'users' && !row.password) continue; // cannot restore a login without its password
        const cols = Object.keys(row).filter((c) => columns.includes(c));
        if (!cols.length) continue;
        await run(`INSERT OR REPLACE INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
          cols.map((c) => row[c]));
      }
    }
    // Everyone except the person restoring has to log in again
    await run('DELETE FROM sessions WHERE id != ?', [req.user.sessionId]);
  });
  systemSettings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  await loadSettings();

  await logActivity(req.user.id, 'SYSTEM_RESTORE', `Restored system from backup of ${backup.backupDate}`, clientIp(req));
  res.json({ message: 'System restored successfully' });
}));

app.get('/api/system-health', authenticateToken, requireRole(['admin']), asyncHandler(async (req, res) => {
  let database = 'connected';
  try { await get('SELECT 1'); } catch (_) { database = 'error'; }
  let fileSystem = 'accessible';
  try { fs.accessSync(UPLOADS_DIR, fs.constants.W_OK); } catch (_) { fileSystem = 'not writable'; }

  res.json({
    status: database === 'connected' && fileSystem === 'accessible' ? 'healthy' : 'degraded',
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    timestamp: new Date().toISOString(),
    services: { database, fileSystem, authentication: 'active' }
  });
}));

app.get('/api', (req, res) => {
  res.json({ message: 'Document Management System API', version: DEFAULT_SETTINGS.appVersion });
});

app.use('/api', (req, res) => res.status(404).json({ message: 'Not found' }));

// In production, serve the built React app (frontend/build) from the same server
const BUILD_DIR = path.join(__dirname, '..', 'frontend', 'build');
if (fs.existsSync(BUILD_DIR)) {
  app.use(express.static(BUILD_DIR));
  app.get('*', (req, res) => res.sendFile(path.join(BUILD_DIR, 'index.html')));
} else {
  app.get('/', (req, res) => res.json({ message: 'Document Management System API', version: DEFAULT_SETTINGS.appVersion }));
}

// Errors: known ones get their message, unexpected ones a generic one (details go to the console)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE'
      ? `File is too large. The limit is ${systemSettings.maxFileSize} MB.`
      : err.message;
    return res.status(400).json({ message });
  }
  if (err instanceof HttpError) return res.status(err.status).json({ message: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid request data' });
  console.error(err);
  return res.status(500).json({ message: 'Something went wrong on the server' });
});

// ---------------------------------------------------------------------------
// Start-up
// ---------------------------------------------------------------------------
const ensureAdmin = async () => {
  const admin = await get("SELECT id FROM users WHERE role = 'admin'");
  if (admin) return;

  // First run: the admin password comes from ADMIN_PASSWORD in backend/.env,
  // or a random one is made and written to backend/data/initial-admin-password.txt
  let password = process.env.ADMIN_PASSWORD;
  const generated = !password;
  if (generated) password = crypto.randomBytes(9).toString('base64url');

  await run('INSERT INTO users (id, username, password, role, company_id, status) VALUES (?, ?, ?, ?, ?, ?)',
    [uuidv4(), process.env.ADMIN_USERNAME || 'admin', bcrypt.hashSync(password, 10), 'admin', null, 'active']);

  if (generated) {
    const file = path.join(DATA_DIR, 'initial-admin-password.txt');
    fs.writeFileSync(file, `Username: ${process.env.ADMIN_USERNAME || 'admin'}\nPassword: ${password}\n\n` +
      'Log in, change this password (top bar > Change password), then delete this file.\n', { mode: 0o600 });
    console.log('\n================================================================');
    console.log(' First run: admin account created');
    console.log(`   Username: ${process.env.ADMIN_USERNAME || 'admin'}`);
    console.log(`   Password: ${password}`);
    console.log(` (also saved in ${file})`);
    console.log('================================================================\n');
  } else {
    console.log('Admin account created from ADMIN_PASSWORD in .env');
  }
};

const start = async () => {
  await initDatabase();
  await loadSettings();
  await ensureAdmin();
  return new Promise((resolve) => {
    const server = app.listen(PORT, () => {
      console.log(`Server running on port ${server.address().port}`);
      resolve(server);
    });
  });
};

if (require.main === module) {
  start().catch((err) => {
    console.error('Could not start the server:', err);
    process.exit(1);
  });
}

module.exports = { app, start };
