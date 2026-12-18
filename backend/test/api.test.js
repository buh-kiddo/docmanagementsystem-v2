/* End-to-end check of the API. Run with:  npm test   (inside backend/)
 * Uses a throw-away database in a temp folder, so your real data is untouched. */
const os = require('os');
const path = require('path');
const fs = require('fs');
const assert = require('assert/strict');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dms-test-'));
process.env.DB_PATH = path.join(tmp, 'test.db');
process.env.PORT = '0';
process.env.UPLOADS_DIR = path.join(tmp, 'uploads');
process.env.ADMIN_PASSWORD = 'AdminPass123';
process.env.JWT_SECRET = 'x'.repeat(48);

const { start } = require('../server');

let base;
const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (err) {
    results.push(['FAIL', name, err.message]);
  }
};

const api = async (method, url, { token, body, form } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(`${base}${url}`, { method, headers, body: payload });
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, headers: res.headers };
};

const login = async (username, password) => {
  const r = await api('POST', '/api/login', { body: { username, password } });
  assert.equal(r.status, 200, `login ${username}: ${JSON.stringify(r.data)}`);
  return r.data.token;
};

(async () => {
  const server = await start();
  base = `http://127.0.0.1:${server.address().port}`;
  let admin; let manager; let user; let other;
  let companyA; let companyB; let doc1; let doc2; let client;

  await check('wrong password is refused', async () => {
    const r = await api('POST', '/api/login', { body: { username: 'admin', password: 'admin123' } });
    assert.equal(r.status, 401);
  });

  await check('admin logs in', async () => { admin = await login('admin', 'AdminPass123'); });

  await check('no token is refused', async () => {
    assert.equal((await api('GET', '/api/companies')).status, 401);
  });

  await check('create companies (with logo)', async () => {
    const form = new FormData();
    form.append('name', 'Galana Test');
    form.append('phone', '+254700000000');
    form.append('logo', new Blob([Buffer.from('89504e47', 'hex')]), 'logo.png');
    let r = await api('POST', '/api/companies', { token: admin, form });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    companyA = r.data;
    assert.ok(companyA.createdAt.endsWith('Z'));
    const logo = await fetch(`${base}/uploads/logos/${companyA.logo}`);
    assert.equal(logo.status, 200);

    const form2 = new FormData();
    form2.append('name', 'Eco-Flow Test');
    r = await api('POST', '/api/companies', { token: admin, form: form2 });
    assert.equal(r.status, 201);
    companyB = r.data;
  });

  await check('logo upload rejects non-images', async () => {
    const form = new FormData();
    form.append('name', 'Bad');
    form.append('logo', new Blob(['<script>']), 'evil.html');
    const r = await api('POST', '/api/companies', { token: admin, form });
    assert.equal(r.status, 400);
  });

  await check('edit company', async () => {
    const form = new FormData();
    form.append('name', 'Galana Electricals');
    form.append('address', 'Utawala, Nairobi');
    const r = await api('PUT', `/api/companies/${companyA.id}`, { token: admin, form });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.name, 'Galana Electricals');
    assert.equal(r.data.logo, companyA.logo, 'logo kept');
  });

  await check('weak password is refused', async () => {
    const r = await api('POST', '/api/users', { token: admin, body: { username: 'weak', password: 'abc', role: 'user', companyId: companyA.id } });
    assert.equal(r.status, 400);
  });

  await check('create users', async () => {
    let r = await api('POST', '/api/users', { token: admin, body: { username: 'mary', password: 'Manager123', role: 'manager', companyId: companyA.id } });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.companyId, companyA.id);
    r = await api('POST', '/api/users', { token: admin, body: { username: 'other', password: 'Other1234', role: 'manager', companyId: companyB.id } });
    assert.equal(r.status, 201);
    manager = await login('mary', 'Manager123');
    other = await login('other', 'Other1234');
    // manager adds a user; role and company are forced
    r = await api('POST', '/api/users', { token: manager, body: { username: 'john', password: 'User12345', role: 'manager', companyId: companyB.id } });
    assert.equal(r.status, 201);
    assert.equal(r.data.role, 'user');
    assert.equal(r.data.companyId, companyA.id);
    user = await login('john', 'User12345');
  });

  await check('users only see their own company', async () => {
    const r = await api('GET', '/api/users', { token: user });
    assert.equal(r.status, 200);
    assert.ok(r.data.every((u) => u.companyId === companyA.id));
    assert.ok(r.data.every((u) => u.password === undefined));
  });

  await check('my-company', async () => {
    const r = await api('GET', '/api/my-company', { token: user });
    assert.equal(r.data.name, 'Galana Electricals');
  });

  await check('company cannot be deleted while it has users', async () => {
    const r = await api('DELETE', `/api/companies/${companyA.id}`, { token: admin });
    assert.equal(r.status, 400);
  });

  await check('create client', async () => {
    const r = await api('POST', '/api/clients', { token: user, body: { name: 'JW Test Client', phone: '0700' } });
    assert.equal(r.status, 201);
    client = r.data;
  });

  await check('create documents with line items and numbering', async () => {
    const form = new FormData();
    form.append('title', 'Chandelier quote');
    form.append('type', 'Quotation');
    form.append('client_id', client.id);
    form.append('items', JSON.stringify([
      { description: 'Chandelier <b>', quantity: 2, unit_price: 1000, tax_rate: 16, discount_rate: 10 },
      { description: '', quantity: 1, unit_price: 5 }
    ]));
    form.append('template_fields', JSON.stringify({ terms: 'Pay in 30 days\n<script>alert(1)</script>' }));
    form.append('file', new Blob(['hello']), 'spec sheet.pdf');
    let r = await api('POST', '/api/documents', { token: user, form });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    doc1 = r.data;
    assert.match(doc1.document_number, /^QUO-\d{6}-001$/);
    assert.equal(doc1.items.length, 1, 'blank line dropped');
    assert.equal(doc1.total_amount, 2088); // 2000 -10% = 1800, +16% tax = 2088
    assert.equal(doc1.tax_amount, 288);
    assert.equal(doc1.fileName, 'spec sheet.pdf');
    assert.equal(doc1.file_path, undefined, 'server path hidden');
    assert.equal(doc1.createdBy, 'john');

    // Several at once must still get different numbers
    const many = await Promise.all([1, 2, 3].map(() => {
      const f = new FormData();
      f.append('title', 'Batch'); f.append('type', 'Quotation');
      return api('POST', '/api/documents', { token: user, form: f });
    }));
    const numbers = many.map((m) => m.data.document_number);
    assert.equal(new Set(numbers).size, 3, numbers.join(','));
    doc2 = many[0].data;

    // Another company starts its own count
    const f = new FormData();
    f.append('title', 'Other co'); f.append('type', 'Quotation');
    r = await api('POST', '/api/documents', { token: other, form: f });
    assert.match(r.data.document_number, /-001$/);
  });

  await check('date part of number is DDMMYY (Nairobi)', async () => {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', day: '2-digit', month: '2-digit', year: '2-digit' })
      .formatToParts(new Date());
    const ddmmyy = ['day', 'month', 'year'].map((t) => parts.find((p) => p.type === t).value).join('');
    assert.ok(doc1.document_number.includes(`-${ddmmyy}-`));
  });

  await check('unknown document type is refused', async () => {
    const f = new FormData(); f.append('title', 'x'); f.append('type', 'Banana');
    assert.equal((await api('POST', '/api/documents', { token: user, form: f })).status, 400);
  });

  await check('other company cannot see or touch the document', async () => {
    assert.equal((await api('GET', `/api/documents/${doc1.id}`, { token: other })).status, 404);
    assert.equal((await api('GET', `/api/documents/${doc1.id}/file`, { token: other })).status, 404);
    assert.equal((await api('GET', `/api/documents/${doc1.id}/pdf`, { token: other })).status, 404);
    const list = await api('GET', '/api/documents', { token: other });
    assert.ok(list.data.every((d) => d.companyId === companyB.id));
  });

  await check('uploaded files are not public', async () => {
    const r = await fetch(`${base}/uploads/files/whatever.pdf`);
    assert.notEqual(r.status, 200);
  });

  await check('attached file downloads for the right company', async () => {
    const r = await api('GET', `/api/documents/${doc1.id}/file`, { token: manager });
    assert.equal(r.status, 200);
    assert.equal(r.data.toString(), 'hello');
  });

  await check('PDF needs a login and escapes text', async () => {
    assert.equal((await api('GET', `/api/documents/${doc1.id}/pdf?token=${user}`)).status, 401);
    const r = await api('GET', `/api/documents/${doc1.id}/pdf`, { token: user });
    assert.equal(r.status, 200, r.data.toString());
    assert.equal(r.headers.get('content-type'), 'application/pdf');
    if (global.__lastPdfHtml) {
      assert.ok(!global.__lastPdfHtml.includes('<script>alert'), 'script was escaped');
      assert.ok(global.__lastPdfHtml.includes('Chandelier &lt;b&gt;'));
    }
  });

  await check('comments', async () => {
    const r = await api('POST', `/api/documents/${doc1.id}/comments`, { token: user, body: { comment: 'Looks good' } });
    assert.equal(r.status, 201);
    assert.equal(r.data.text, 'Looks good');
    assert.equal(r.data.username, 'john');
  });

  await check('favourite on and off', async () => {
    let r = await api('POST', `/api/documents/${doc1.id}/favorite`, { token: user });
    assert.equal(r.data.isFavorite, true);
    let list = await api('GET', '/api/documents', { token: user });
    assert.ok(list.data.find((d) => d.id === doc1.id).isFavorite);
    list = await api('GET', '/api/documents', { token: manager });
    assert.ok(!list.data.find((d) => d.id === doc1.id).isFavorite, 'favourites are per person');
    r = await api('POST', `/api/documents/${doc1.id}/favorite`, { token: user });
    assert.equal(r.data.isFavorite, false);
  });

  await check('sharing only within the company', async () => {
    const users = (await api('GET', '/api/users', { token: manager })).data;
    const mary = users.find((u) => u.username === 'mary');
    let r = await api('POST', `/api/documents/${doc1.id}/share`, { token: user, body: { userIds: [mary.id] } });
    assert.equal(r.status, 200);
    const all = (await api('GET', '/api/users', { token: admin })).data;
    const outsider = all.find((u) => u.username === 'other');
    r = await api('POST', `/api/documents/${doc1.id}/share`, { token: user, body: { userIds: [outsider.id] } });
    assert.equal(r.status, 400);
  });

  await check('versions keep history', async () => {
    const form = new FormData();
    form.append('title', 'Chandelier quote v2');
    const r = await api('POST', `/api/documents/${doc1.id}/version`, { token: user, form });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.version, 2);
    assert.equal(r.data.title, 'Chandelier quote v2');
    assert.equal(r.data.updatedBy, 'john');
    const v = await api('GET', `/api/documents/${doc1.id}/versions`, { token: user });
    assert.equal(v.data.length, 1);
    assert.equal(v.data[0].title, 'Chandelier quote');
  });

  await check('workflow, assignment and due date', async () => {
    const users = (await api('GET', '/api/users', { token: manager })).data;
    const john = users.find((u) => u.username === 'john');
    let r = await api('PUT', `/api/documents/${doc1.id}/workflow`, { token: user, body: { workflow: 'approved' } });
    assert.equal(r.status, 403, 'regular user cannot approve');
    r = await api('PUT', `/api/documents/${doc1.id}/workflow`, {
      token: manager, body: { workflow: 'pending', assignedTo: john.id, dueDate: '2026-12-31' }
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.workflow, 'pending');
    assert.equal(r.data.assignedTo, john.id);
    assert.ok(r.data.dueDate.startsWith('2026-12-31'));
    r = await api('PUT', `/api/documents/${doc1.id}/workflow`, { token: manager, body: { workflow: 'approved' } });
    assert.equal(r.data.workflow, 'approved');
    assert.equal(r.data.assignedTo, john.id, 'assignment kept');
    r = await api('PUT', `/api/documents/${doc1.id}/workflow`, { token: manager, body: { workflow: 'nonsense' } });
    assert.equal(r.status, 400);
  });

  await check('only a manager can delete documents', async () => {
    assert.equal((await api('DELETE', `/api/documents/${doc2.id}`, { token: user })).status, 403);
    assert.equal((await api('DELETE', `/api/documents/${doc2.id}`, { token: other })).status, 404);
    const r = await api('DELETE', `/api/documents/${doc2.id}`, { token: manager });
    assert.equal(r.status, 200);
    assert.equal((await api('GET', `/api/documents/${doc2.id}`, { token: manager })).status, 404);
  });

  await check('user who created documents cannot be deleted (deactivate instead)', async () => {
    const all = (await api('GET', '/api/users', { token: admin })).data;
    const john = all.find((u) => u.username === 'john');
    assert.equal((await api('DELETE', `/api/users/${john.id}`, { token: admin })).status, 400);
  });

  await check('admin screens: audit log, attempts, sessions, stats', async () => {
    const logs = await api('GET', '/api/audit-logs', { token: admin });
    assert.ok(logs.data.length > 5);
    assert.ok(logs.data.some((l) => l.action === 'CREATE_DOCUMENT' && l.username === 'john'));
    assert.ok(logs.data[0].timestamp.endsWith('Z'));
    const attempts = await api('GET', '/api/login-attempts', { token: admin });
    assert.ok(attempts.data.some((a) => a.success === false));
    const sessions = await api('GET', '/api/active-sessions', { token: admin });
    assert.ok(sessions.data.length >= 4);
    const stats = await api('GET', '/api/system-stats', { token: admin });
    assert.equal(stats.data.companies, 2);
    assert.equal(stats.data.users, 3);
    assert.ok(stats.data.failedLogins >= 1);
    assert.equal((await api('GET', '/api/system-stats', { token: manager })).status, 403);
  });

  await check('ending a session logs that person out', async () => {
    const sessions = (await api('GET', '/api/active-sessions', { token: admin })).data;
    const s = sessions.find((x) => x.username === 'other');
    await api('DELETE', `/api/sessions/${s.id}`, { token: admin });
    assert.equal((await api('GET', '/api/documents', { token: other })).status, 401);
    other = await login('other', 'Other1234');
  });

  await check('deactivated user is logged out and cannot log in', async () => {
    const all = (await api('GET', '/api/users', { token: admin })).data;
    const o = all.find((u) => u.username === 'other');
    await api('PUT', `/api/users/${o.id}/toggle-status`, { token: admin });
    assert.equal((await api('GET', '/api/documents', { token: other })).status, 401);
    assert.equal((await api('POST', '/api/login', { body: { username: 'other', password: 'Other1234' } })).status, 401);
    await api('PUT', `/api/users/${o.id}/toggle-status`, { token: admin });
    other = await login('other', 'Other1234');
  });

  await check('settings are saved and validated', async () => {
    let r = await api('PUT', '/api/system-settings', {
      token: admin,
      body: { maxFileSize: 5, allowedFileTypes: ['.pdf', '.html', '.xlsx'], emailSettings: { smtpPassword: 'secret' } }
    });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.allowedFileTypes, ['.pdf', '.xlsx'], '.html removed');
    assert.equal(r.data.emailSettings.smtpPassword, '********');
    r = await api('GET', '/api/system-settings', { token: admin });
    assert.equal(r.data.maxFileSize, 5);
  });

  await check('maintenance mode blocks everyone but admin', async () => {
    await api('PUT', '/api/system-settings', { token: admin, body: { maintenanceMode: true } });
    assert.equal((await api('GET', '/api/documents', { token: user })).status, 503);
    assert.equal((await api('GET', '/api/system-stats', { token: admin })).status, 200);
    await api('PUT', '/api/system-settings', { token: admin, body: { maintenanceMode: false } });
    assert.equal((await api('GET', '/api/documents', { token: user })).status, 200);
  });

  await check('change own password', async () => {
    let r = await api('PUT', '/api/me/password', { token: user, body: { currentPassword: 'wrong', newPassword: 'NewPass123' } });
    assert.equal(r.status, 400);
    r = await api('PUT', '/api/me/password', { token: user, body: { currentPassword: 'User12345', newPassword: 'NewPass123' } });
    assert.equal(r.status, 200);
    user = await login('john', 'NewPass123');
  });

  let backup;
  await check('backup and restore', async () => {
    const b = await api('POST', '/api/system-backup', { token: admin });
    assert.equal(b.status, 200);
    backup = b.data;
    assert.equal(backup.format, 'dms-backup');
    // change something, then restore
    const f = new FormData(); f.append('title', 'After backup'); f.append('type', 'Invoice');
    await api('POST', '/api/documents', { token: user, form: f });
    const r = await api('POST', '/api/system-restore', { token: admin, body: { backup } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal((await api('GET', '/api/system-stats', { token: admin })).status, 200, 'admin still logged in');
    user = await login('john', 'NewPass123');
    const docs = (await api('GET', '/api/documents', { token: user })).data;
    assert.ok(!docs.some((d) => d.title === 'After backup'));
    assert.ok(docs.some((d) => d.id === doc1.id));
    assert.equal((await api('POST', '/api/system-restore', { token: admin, body: { backup: { nope: 1 } } })).status, 400);
  });

  await check('export', async () => {
    const r = await api('GET', '/api/export-data', { token: admin });
    assert.equal(r.status, 200);
    assert.ok(r.data.documents.length >= 1);
    assert.ok(r.data.users.every((u) => u.password === undefined));
  });

  await check('cleanup', async () => {
    const r = await api('POST', '/api/cleanup-data', { token: admin, body: { type: 'old-attempts' } });
    assert.equal(r.status, 200);
    assert.equal(typeof r.data.count, 'number');
  });

  await check('health', async () => {
    const r = await api('GET', '/api/system-health', { token: admin });
    assert.equal(r.data.status, 'healthy');
  });

  await check('logout ends the session', async () => {
    await api('POST', '/api/logout', { token: user });
    assert.equal((await api('GET', '/api/documents', { token: user })).status, 401);
  });

  await check('delete empty company', async () => {
    const form = new FormData(); form.append('name', 'Temp Co');
    const c = (await api('POST', '/api/companies', { token: admin, form })).data;
    assert.equal((await api('DELETE', `/api/companies/${c.id}`, { token: admin })).status, 200);
  });

  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });

  const failed = results.filter((r) => r[0] === 'FAIL');
  results.forEach((r) => console.log(`${r[0]}  ${r[1]}${r[2] ? `\n      ${r[2]}` : ''}`));
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
