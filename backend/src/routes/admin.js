const express = require('express');
const fs = require('fs');
const { get, all, run, withTransaction } = require('../db');
const { uploadsDir } = require('../config');
const { publicSettings, updateSettings, loadSettings, sessionTimeoutHours } = require('../settings');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, badRequest, clientIp } = require('../lib/http');
const { logActivity } = require('../lib/audit');
const { toIso, trimmed, isValidEmail } = require('../lib/values');
const { sendMail } = require('../lib/mailer');
const { companyJSON, userJSON, clientJSON } = require('../lib/serializers');
const { findDocuments } = require('../documents/repository');
const { createBackup, listBackups, backupPath } = require('../backups');

const BACKUP_FORMAT = 'dms-backup';
const BACKUP_TABLES = ['companies', 'users', 'clients', 'documents', 'document_items', 'document_comments',
  'document_favorites', 'document_shares', 'document_versions', 'approval_workflows', 'approval_workflow_steps',
  'document_approval_steps', 'tasks', 'notifications', 'document_emails', 'audit_logs', 'system_settings'];

const router = express.Router();
router.use(authenticate, requireRole('admin'));

const count = async (sql, params = []) => (await get(sql, params)).n;
const sessionWindow = () => `-${sessionTimeoutHours()} hours`;

router.get('/audit-logs', asyncHandler(async (req, res) => {
  const logs = await all(
    `SELECT a.*, u.username FROM audit_logs a LEFT JOIN users u ON a.user_id = u.id
     ORDER BY a.created_at DESC LIMIT 200`
  );
  res.json(logs.map((log) => ({
    id: log.id,
    userId: log.user_id,
    username: log.username,
    action: log.action,
    details: log.details,
    ip: log.ip_address,
    timestamp: toIso(log.created_at)
  })));
}));

router.get('/login-attempts', asyncHandler(async (req, res) => {
  const attempts = await all('SELECT * FROM login_attempts ORDER BY created_at DESC LIMIT 100');
  res.json(attempts.map((a) => ({
    id: a.id, username: a.username, ip: a.ip_address, success: Boolean(a.success), timestamp: toIso(a.created_at)
  })));
}));

router.get('/active-sessions', asyncHandler(async (req, res) => {
  const sessions = await all(
    "SELECT * FROM sessions WHERE last_activity >= datetime('now', ?) ORDER BY last_activity DESC",
    [sessionWindow()]
  );
  res.json(sessions.map((s) => ({
    id: s.id,
    userId: s.user_id,
    username: s.username,
    ip: s.ip_address,
    loginTime: toIso(s.login_time),
    lastActivity: toIso(s.last_activity),
    current: s.id === req.user.sessionId
  })));
}));

router.delete('/sessions/:sessionId', asyncHandler(async (req, res) => {
  const session = await get('SELECT * FROM sessions WHERE id = ?', [req.params.sessionId]);
  if (session) {
    await run('DELETE FROM sessions WHERE id = ?', [session.id]);
    await logActivity(req.user.id, 'TERMINATE_SESSION', `Ended session of ${session.username}`, clientIp(req));
  }
  res.json({ message: 'Session ended' });
}));

router.get('/system-stats', asyncHandler(async (req, res) => {
  res.json({
    companies: await count('SELECT COUNT(*) AS n FROM companies'),
    users: await count("SELECT COUNT(*) AS n FROM users WHERE role != 'admin'"),
    documents: await count('SELECT COUNT(*) AS n FROM documents'),
    clients: await count('SELECT COUNT(*) AS n FROM clients'),
    auditLogs: await count('SELECT COUNT(*) AS n FROM audit_logs'),
    activeSessions: await count("SELECT COUNT(*) AS n FROM sessions WHERE last_activity >= datetime('now', ?)", [sessionWindow()]),
    failedLogins: await count('SELECT COUNT(*) AS n FROM login_attempts WHERE success = 0')
  });
}));

const CLEANUPS = {
  'old-logs': () => run("DELETE FROM audit_logs WHERE created_at < datetime('now', '-7 days')"),
  'old-attempts': () => run("DELETE FROM login_attempts WHERE created_at < datetime('now', '-1 day')"),
  'inactive-sessions': () => run("DELETE FROM sessions WHERE last_activity < datetime('now', ?)", [sessionWindow()])
};

router.post('/cleanup-data', asyncHandler(async (req, res) => {
  const cleanup = CLEANUPS[req.body.type];
  if (!cleanup) throw badRequest('Unknown cleanup type');
  const { changes } = await cleanup();
  await logActivity(req.user.id, 'DATA_CLEANUP', `Removed ${changes} ${req.body.type} records`, clientIp(req));
  res.json({ message: `Removed ${changes} records`, count: changes });
}));

router.get('/export-data', asyncHandler(async (req, res) => {
  const data = {
    companies: (await all('SELECT * FROM companies')).map(companyJSON),
    users: (await all("SELECT * FROM users WHERE role != 'admin'")).map(userJSON),
    clients: (await all('SELECT * FROM clients')).map(clientJSON),
    documents: await findDocuments('1 = 1', [], req.user.id),
    exportDate: new Date().toISOString()
  };
  await logActivity(req.user.id, 'DATA_EXPORT', 'Exported system data', clientIp(req));
  res.json(data);
}));

router.get('/system-settings', (req, res) => res.json(publicSettings()));

router.put('/system-settings', asyncHandler(async (req, res) => {
  await updateSettings(req.body);
  await logActivity(req.user.id, 'UPDATE_SETTINGS', 'Updated system settings', clientIp(req));
  res.json(publicSettings());
}));

// Backups include password hashes so accounts can be restored; store them safely.
router.post('/system-backup', asyncHandler(async (req, res) => {
  const tables = {};
  for (const table of BACKUP_TABLES) tables[table] = await all(`SELECT * FROM ${table}`);
  await logActivity(req.user.id, 'SYSTEM_BACKUP', 'Created a backup', clientIp(req));
  res.json({ format: BACKUP_FORMAT, formatVersion: 2, backupDate: new Date().toISOString(), tables });
}));

router.post('/system-restore', asyncHandler(async (req, res) => {
  const { backup } = req.body || {};
  if (!backup || backup.format !== BACKUP_FORMAT || typeof backup.tables !== 'object') {
    throw badRequest('This is not a backup file from this system');
  }
  const backupHasAdmin = (backup.tables.users || []).some((u) => u.role === 'admin' && u.password);

  await withTransaction(async () => {
    for (const table of BACKUP_TABLES) {
      const rows = backup.tables[table];
      if (!Array.isArray(rows)) continue;

      const columns = new Set((await all(`PRAGMA table_info(${table})`)).map((c) => c.name));
      const keepAdmins = table === 'users' && !backupHasAdmin;
      await run(keepAdmins ? "DELETE FROM users WHERE role != 'admin'" : `DELETE FROM ${table}`);

      for (const row of rows) {
        if (keepAdmins && row.role === 'admin') continue;
        if (table === 'users' && !row.password) continue;
        const cols = Object.keys(row).filter((c) => columns.has(c));
        if (cols.length === 0) continue;
        await run(
          `INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
          cols.map((c) => row[c])
        );
      }
    }
    await run('DELETE FROM sessions WHERE id != ?', [req.user.sessionId]);
  });
  await loadSettings();

  await logActivity(req.user.id, 'SYSTEM_RESTORE', `Restored backup from ${backup.backupDate}`, clientIp(req));
  res.json({ message: 'System restored' });
}));

router.get('/backups', (req, res) => res.json(listBackups()));

router.post('/backups', asyncHandler(async (req, res) => {
  const backup = await createBackup();
  await logActivity(req.user.id, 'DATABASE_BACKUP', `Saved database backup ${backup.name}`, clientIp(req));
  res.status(201).json(backup);
}));

router.get('/backups/:name', (req, res) => {
  const file = backupPath(req.params.name);
  if (!file) return res.status(404).json({ message: 'Backup not found' });
  return res.download(file, req.params.name);
});

router.post('/test-email', asyncHandler(async (req, res) => {
  const to = trimmed(req.body.to);
  if (!isValidEmail(to)) throw badRequest('Enter a valid email address');
  try {
    await sendMail({
      to,
      subject: 'Test email from the Document Management System',
      text: 'If you can read this, email is set up correctly.'
    });
  } catch (error) {
    if (error.status) throw error;
    throw badRequest(`Sending failed: ${error.message}`);
  }
  await logActivity(req.user.id, 'TEST_EMAIL', `Sent a test email to ${to}`, clientIp(req));
  res.json({ message: `Test email sent to ${to}` });
}));

router.get('/system-health', asyncHandler(async (req, res) => {
  const database = await get('SELECT 1 AS ok').then(() => 'connected', () => 'error');
  let fileSystem = 'accessible';
  try {
    fs.accessSync(uploadsDir, fs.constants.W_OK);
  } catch {
    fileSystem = 'not writable';
  }

  res.json({
    status: database === 'connected' && fileSystem === 'accessible' ? 'healthy' : 'degraded',
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    timestamp: new Date().toISOString(),
    services: { database, fileSystem, authentication: 'active' }
  });
}));

module.exports = router;
