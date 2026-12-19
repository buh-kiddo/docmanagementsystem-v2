const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, seed, startServer, stopServer, createDocument, quotation } = require('./helpers');

let ctx;
before(async () => {
  await startServer();
  ctx = await seed();
});
after(stopServer);

test('create, search, edit and delete a client', async () => {
  const created = await api('POST', '/api/clients', {
    token: ctx.user, body: { name: 'JW Hotels', email: 'accounts@jw.example', phone: '0712 345678', tax_pin: 'p000111222q' }
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.tax_pin, 'P000111222Q');

  const found = await api('GET', '/api/clients?search=hotel', { token: ctx.user });
  assert.deepEqual(found.data.map((c) => c.name), ['JW Hotels']);
  assert.equal((await api('GET', '/api/clients?search=100%25', { token: ctx.user })).data.length, 0, '% is matched literally');

  const edited = await api('PUT', `/api/clients/${created.data.id}`, { token: ctx.user, body: { phone: '0700 000000' } });
  assert.equal(edited.data.phone, '0700 000000');
  assert.equal(edited.data.email, 'accounts@jw.example', 'other fields kept');

  assert.equal((await api('DELETE', `/api/clients/${created.data.id}`, { token: ctx.user })).status, 403, 'users cannot delete');
  assert.equal((await api('DELETE', `/api/clients/${created.data.id}`, { token: ctx.manager })).status, 200);
});

test('duplicate names and bad emails are refused', async () => {
  await api('POST', '/api/clients', { token: ctx.user, body: { name: 'Acme Ltd' } });
  assert.equal((await api('POST', '/api/clients', { token: ctx.user, body: { name: 'acme ltd' } })).status, 400);
  assert.equal((await api('POST', '/api/clients', { token: ctx.user, body: { name: 'B', email: 'nope' } })).status, 400);
});

test('a client on a document cannot be deleted', async () => {
  const client = (await api('POST', '/api/clients', { token: ctx.user, body: { name: 'Busy Client' } })).data;
  await createDocument(ctx.user, quotation({ client_id: client.id }));
  const res = await api('DELETE', `/api/clients/${client.id}`, { token: ctx.manager });
  assert.equal(res.status, 400);
  assert.match(res.data.message, /1 document/);
});

test('clients are private to their company', async () => {
  const client = (await api('POST', '/api/clients', { token: ctx.user, body: { name: 'Private Client' } })).data;
  assert.equal((await api('GET', `/api/clients/${client.id}`, { token: ctx.outsider })).status, 404);
  assert.ok(!(await api('GET', '/api/clients', { token: ctx.outsider })).data.some((c) => c.id === client.id));
});
