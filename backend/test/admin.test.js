const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, login, seed, startServer, stopServer, createDocument, quotation } = require('./helpers');

let ctx;
before(async () => {
  await startServer();
  ctx = await seed();
  await api('POST', '/api/login', { body: { username: 'admin', password: 'wrong' } });
  ctx.doc = (await createDocument(ctx.user, quotation())).data;
});
after(stopServer);

test('admin routes are admin-only', async () => {
  assert.equal((await api('GET', '/api/admin/system-stats', { token: ctx.manager })).status, 403);
  assert.equal((await api('GET', '/api/admin/audit-logs', { token: ctx.user })).status, 403);
});

test('audit log, login attempts, sessions and stats', async () => {
  const logs = (await api('GET', '/api/admin/audit-logs', { token: ctx.admin })).data;
  assert.ok(logs.some((l) => l.action === 'CREATE_DOCUMENT' && l.username === 'john'));
  assert.ok(logs[0].timestamp.endsWith('Z'));

  const attempts = (await api('GET', '/api/admin/login-attempts', { token: ctx.admin })).data;
  assert.ok(attempts.some((a) => a.username === 'admin' && a.success === false));

  const sessions = (await api('GET', '/api/admin/active-sessions', { token: ctx.admin })).data;
  assert.ok(sessions.some((s) => s.current));

  const stats = (await api('GET', '/api/admin/system-stats', { token: ctx.admin })).data;
  assert.deepEqual(
    { companies: stats.companies, users: stats.users, documents: stats.documents },
    { companies: 2, users: 3, documents: 1 }
  );
});

test('ending a session logs that person out', async () => {
  const sessions = (await api('GET', '/api/admin/active-sessions', { token: ctx.admin })).data;
  const target = sessions.find((s) => s.username === 'otto');
  await api('DELETE', `/api/admin/sessions/${target.id}`, { token: ctx.admin });
  assert.equal((await api('GET', '/api/documents', { token: ctx.outsider })).status, 401);
});

test('settings are validated, stored and the SMTP password is masked', async () => {
  const res = await api('PUT', '/api/admin/system-settings', {
    token: ctx.admin,
    body: { maxFileSize: 5, allowedFileTypes: ['.pdf', '.HTML', '.xlsx', 'bad'], emailSettings: { smtpPassword: 'secret' } }
  });
  assert.deepEqual(res.data.allowedFileTypes, ['.pdf', '.xlsx']);
  assert.equal(res.data.emailSettings.smtpPassword, '********');

  await api('PUT', '/api/admin/system-settings', { token: ctx.admin, body: { emailSettings: { smtpPassword: '********' } } });
  const reread = (await api('GET', '/api/admin/system-settings', { token: ctx.admin })).data;
  assert.equal(reread.maxFileSize, 5);
  assert.equal(reread.emailSettings.smtpPassword, '********', 'masked value does not overwrite the stored password');
});

test('maintenance mode blocks everyone except the admin', async () => {
  await api('PUT', '/api/admin/system-settings', { token: ctx.admin, body: { maintenanceMode: true } });
  assert.equal((await api('GET', '/api/documents', { token: ctx.user })).status, 503);
  assert.equal((await api('GET', '/api/admin/system-stats', { token: ctx.admin })).status, 200);
  await api('PUT', '/api/admin/system-settings', { token: ctx.admin, body: { maintenanceMode: false } });
});

test('backup and restore round-trip', async () => {
  const backup = (await api('POST', '/api/admin/system-backup', { token: ctx.admin })).data;
  assert.equal(backup.format, 'dms-backup');

  const later = (await createDocument(ctx.user, quotation({ title: 'After backup' }))).data;
  const restored = await api('POST', '/api/admin/system-restore', { token: ctx.admin, body: { backup } });
  assert.equal(restored.status, 200, JSON.stringify(restored.data));
  assert.equal((await api('GET', '/api/admin/system-stats', { token: ctx.admin })).status, 200, 'admin stays logged in');

  const john = await login('john', 'Password123');
  const ids = (await api('GET', '/api/documents', { token: john })).data.map((d) => d.id);
  assert.ok(ids.includes(ctx.doc.id));
  assert.ok(!ids.includes(later.id));

  assert.equal((await api('POST', '/api/admin/system-restore', { token: ctx.admin, body: { backup: { nope: 1 } } })).status, 400);
});

test('export, cleanup and health', async () => {
  const exported = (await api('GET', '/api/admin/export-data', { token: ctx.admin })).data;
  assert.ok(exported.documents.length >= 1);
  assert.ok(exported.users.every((u) => u.password === undefined));

  const cleaned = await api('POST', '/api/admin/cleanup-data', { token: ctx.admin, body: { type: 'old-attempts' } });
  assert.equal(typeof cleaned.data.count, 'number');
  assert.equal((await api('POST', '/api/admin/cleanup-data', { token: ctx.admin, body: { type: 'everything' } })).status, 400);

  assert.equal((await api('GET', '/api/admin/system-health', { token: ctx.admin })).data.status, 'healthy');
});

test('database backups: create, list, download, keep only the newest', async () => {
  await api('PUT', '/api/admin/system-settings', { token: ctx.admin, body: { autoBackup: { keep: 2 } } });
  const first = await api('POST', '/api/admin/backups', { token: ctx.admin });
  assert.equal(first.status, 201, JSON.stringify(first.data));
  assert.match(first.data.name, /^dms-\d{8}-\d{6}\.db$/);

  const file = await api('GET', `/api/admin/backups/${first.data.name}`, { token: ctx.admin });
  assert.equal(file.status, 200);
  assert.equal(file.data.subarray(0, 15).toString(), 'SQLite format 3');

  // Several in the same second get their own names instead of clashing.
  assert.equal((await api('POST', '/api/admin/backups', { token: ctx.admin })).status, 201);
  const newest = await api('POST', '/api/admin/backups', { token: ctx.admin });
  assert.equal(newest.status, 201);
  const list = (await api('GET', '/api/admin/backups', { token: ctx.admin })).data;
  assert.equal(list.length, 2);
  assert.equal(list[0].name, newest.data.name);

  assert.equal((await api('GET', '/api/admin/backups/..%2Fdms.db', { token: ctx.admin })).status, 404);
  const manager = await login('mary', 'Password123');
  assert.equal((await api('GET', '/api/admin/backups', { token: manager })).status, 403);
  const saved = (await api('GET', '/api/admin/system-settings', { token: ctx.admin })).data.autoBackup;
  assert.deepEqual(saved, { enabled: true, intervalHours: 24, keep: 2 });
});
