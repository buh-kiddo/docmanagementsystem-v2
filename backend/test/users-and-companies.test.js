const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, login, formData, seed, startServer, stopServer } = require('./helpers');

let ctx;
before(async () => {
  await startServer();
  ctx = await seed();
});
after(stopServer);

test('login rejects wrong passwords and requests without a token', async () => {
  assert.equal((await api('POST', '/api/login', { body: { username: 'admin', password: 'admin123' } })).status, 401);
  assert.equal((await api('GET', '/api/companies')).status, 401);
});

test('company logo upload accepts images only', async () => {
  const good = formData({ name: 'Logo Co' }, { field: 'logo', name: 'logo.png', content: Buffer.from('89504e47', 'hex') });
  const created = await api('POST', '/api/companies', { token: ctx.admin, form: good });
  assert.equal(created.status, 201);
  const logo = await api('GET', `/uploads/logos/${created.data.logo}`);
  assert.equal(logo.status, 200);

  const bad = formData({ name: 'Bad Co' }, { field: 'logo', name: 'evil.html', content: '<script>' });
  assert.equal((await api('POST', '/api/companies', { token: ctx.admin, form: bad })).status, 400);
});

test('company settings: currency, KRA PIN, payment details and enabled types', async () => {
  const res = await api('PUT', `/api/companies/${ctx.galana.id}`, {
    token: ctx.admin,
    form: formData({
      settings: { currency: 'KES', paymentDetails: 'Paybill 123456', defaultTerms: { Invoice: 'Pay within 14 days' } },
      document_types: ['Quotation', 'Invoice', 'Receipt', 'Delivery Note', 'L.P.O']
    })
  });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.name, 'Galana Test', 'unchanged fields are kept');
  assert.equal(res.data.settings.taxPin, 'P051234567X', 'PIN kept and upper-cased');
  assert.equal(res.data.settings.paymentDetails, 'Paybill 123456');

  const bad = await api('PUT', `/api/companies/${ctx.galana.id}`, { token: ctx.admin, form: formData({ settings: { currency: 'XYZ' } }) });
  assert.equal(bad.status, 400);
});

test('passwords must meet the policy', async () => {
  const res = await api('POST', '/api/users', {
    token: ctx.admin, body: { username: 'weak', password: 'abc', role: 'user', companyId: ctx.galana.id }
  });
  assert.equal(res.status, 400);
});

test('managers can only add regular users to their own company', async () => {
  const res = await api('POST', '/api/users', {
    token: ctx.manager, body: { username: 'sam', password: 'Password123', role: 'manager', companyId: ctx.ecoflow.id }
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.role, 'user');
  assert.equal(res.data.companyId, ctx.galana.id);
});

test('people only see users of their own company, without passwords', async () => {
  const res = await api('GET', '/api/users', { token: ctx.user });
  assert.ok(res.data.length > 0);
  assert.ok(res.data.every((u) => u.companyId === ctx.galana.id && u.password === undefined));
});

test('my-company returns the logged-in user\'s company', async () => {
  const res = await api('GET', '/api/my-company', { token: ctx.user });
  assert.equal(res.data.id, ctx.galana.id);
  assert.equal(res.data.settings.currency, 'KES');
});

test('a company with users cannot be deleted; an empty one can', async () => {
  assert.equal((await api('DELETE', `/api/companies/${ctx.galana.id}`, { token: ctx.admin })).status, 400);
  const empty = await api('POST', '/api/companies', { token: ctx.admin, form: formData({ name: 'Temp Co' }) });
  assert.equal((await api('DELETE', `/api/companies/${empty.data.id}`, { token: ctx.admin })).status, 200);
});

test('deactivating a user ends their session and blocks login', async () => {
  const outsider = ctx.users.outsider;
  await api('PUT', `/api/users/${outsider.id}/toggle-status`, { token: ctx.admin });
  assert.equal((await api('GET', '/api/documents', { token: ctx.outsider })).status, 401);
  assert.equal((await api('POST', '/api/login', { body: { username: 'otto', password: 'Password123' } })).status, 401);
  await api('PUT', `/api/users/${outsider.id}/toggle-status`, { token: ctx.admin });
  ctx.outsider = await login('otto', 'Password123');
});

test('changing your own password logs out other sessions', async () => {
  const otherDevice = await login('john', 'Password123');
  assert.equal((await api('PUT', '/api/me/password', {
    token: ctx.user, body: { currentPassword: 'wrong', newPassword: 'NewPass123' }
  })).status, 400);
  assert.equal((await api('PUT', '/api/me/password', {
    token: ctx.user, body: { currentPassword: 'Password123', newPassword: 'NewPass123' }
  })).status, 200);
  assert.equal((await api('GET', '/api/documents', { token: otherDevice })).status, 401);
  assert.equal((await api('GET', '/api/documents', { token: ctx.user })).status, 200);
});

test('logout ends the session', async () => {
  const token = await login('mary', 'Password123');
  await api('POST', '/api/logout', { token });
  assert.equal((await api('GET', '/api/me', { token })).status, 401);
});

test('API info is public and unknown routes return 404', async () => {
  assert.equal((await api('GET', '/api')).status, 200);
  assert.equal((await api('GET', '/api/does-not-exist')).status, 404);
});

test('responses carry security headers; health check is public', async () => {
  const res = await api('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { status: 'ok' });
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('repeated failed logins are blocked for a while', async () => {
  for (let i = 0; i < 10; i += 1) {
    await api('POST', '/api/login', { body: { username: 'guessme', password: `wrong${i}` } });
  }
  const blocked = await api('POST', '/api/login', { body: { username: 'guessme', password: 'another' } });
  assert.equal(blocked.status, 429);
  assert.match(blocked.data.message, /Too many failed attempts/);
  // Others on the same network can still log in.
  assert.equal((await api('POST', '/api/login', { body: { username: 'admin', password: 'AdminPass123' } })).status, 200);
});
