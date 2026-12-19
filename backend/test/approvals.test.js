const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, login, seed, startServer, stopServer, createDocument, quotation } = require('./helpers');

let ctx;
before(async () => {
  await startServer();
  ctx = await seed();
  // A second manager so a two-step workflow can name a specific approver.
  ctx.users.director = (await api('POST', '/api/users', {
    token: ctx.admin, body: { username: 'dora', password: 'Password123', role: 'manager', companyId: ctx.galana.id }
  })).data;
  ctx.director = await login('dora', 'Password123');
});
after(stopServer);

const invoice = (amount) => ({
  title: `Invoice for ${amount}`,
  type: 'Invoice',
  items: [{ description: 'Service', quantity: 1, unit_price: amount, tax_rate: 0 }]
});

const notificationsOf = async (token) => (await api('GET', '/api/notifications', { token })).data;

test('without a workflow, any manager approves in one step', async () => {
  const doc = (await createDocument(ctx.user, quotation())).data;
  const submitted = await api('POST', `/api/documents/${doc.id}/submit`, { token: ctx.user });
  assert.equal(submitted.status, 200, JSON.stringify(submitted.data));
  assert.equal(submitted.data.workflow, 'pending');
  assert.deepEqual(submitted.data.approval.map((s) => [s.name, s.status]), [['Manager approval', 'pending']]);

  const inbox = await notificationsOf(ctx.manager);
  assert.ok(inbox.items.some((n) => n.type === 'approval_request' && n.documentId === doc.id));

  assert.equal((await api('POST', `/api/documents/${doc.id}/approve`, { token: ctx.user })).status, 403, 'users cannot approve');
  const approved = await api('POST', `/api/documents/${doc.id}/approve`, { token: ctx.manager, body: { comment: 'OK' } });
  assert.equal(approved.data.workflow, 'approved');
  assert.equal(approved.data.approval[0].actedBy, 'mary');

  assert.ok((await notificationsOf(ctx.user)).items.some((n) => n.type === 'document_approved'));
  assert.equal((await api('POST', `/api/documents/${doc.id}/submit`, { token: ctx.user })).status, 400, 'already approved');
});

test('managers set up workflows; the threshold picks the workflow', async () => {
  const twoStep = await api('POST', '/api/approvals/workflows', {
    token: ctx.manager,
    body: {
      name: 'Large invoices',
      documentType: 'Invoice',
      minAmount: 100000,
      steps: [{ name: 'Manager check' }, { name: 'Director sign-off', approverUserId: ctx.users.director.id }]
    }
  });
  assert.equal(twoStep.status, 201, JSON.stringify(twoStep.data));
  assert.equal(twoStep.data.steps[1].approverName, 'dora');

  assert.equal((await api('POST', '/api/approvals/workflows', {
    token: ctx.user, body: { name: 'x', documentType: 'Invoice', steps: [{ name: 'a' }] }
  })).status, 403);
  assert.equal((await api('POST', '/api/approvals/workflows', {
    token: ctx.manager, body: { name: 'x', documentType: 'Invoice', steps: [{ approverUserId: ctx.users.outsider.id }] }
  })).status, 400, 'approver must be in the company');

  const small = (await createDocument(ctx.user, invoice(5000))).data;
  const smallRun = (await api('POST', `/api/documents/${small.id}/submit`, { token: ctx.user })).data;
  assert.equal(smallRun.approval.length, 1, 'below the threshold: default single step');

  const large = (await createDocument(ctx.user, invoice(250000))).data;
  const largeRun = (await api('POST', `/api/documents/${large.id}/submit`, { token: ctx.user })).data;
  assert.deepEqual(largeRun.approval.map((s) => s.status), ['pending', 'waiting']);
  ctx.large = large;
});

test('steps run in order and only the named person approves a named step', async () => {
  const id = ctx.large.id;
  const pendingForMary = (await api('GET', '/api/approvals/pending', { token: ctx.manager })).data.map((d) => d.id);
  assert.ok(pendingForMary.includes(id));

  const first = await api('POST', `/api/documents/${id}/approve`, { token: ctx.manager });
  assert.deepEqual(first.data.approval.map((s) => s.status), ['approved', 'pending']);
  assert.equal(first.data.workflow, 'pending');

  assert.equal((await api('POST', `/api/documents/${id}/approve`, { token: ctx.manager })).status, 403, 'mary is not the director');
  assert.ok((await notificationsOf(ctx.director)).items.some((n) => n.documentId === id && n.type === 'approval_request'));

  const done = await api('POST', `/api/documents/${id}/approve`, { token: ctx.director });
  assert.equal(done.data.workflow, 'approved');
});

test('rejection needs a reason and can be resubmitted after changes', async () => {
  const doc = (await createDocument(ctx.user, quotation())).data;
  await api('POST', `/api/documents/${doc.id}/submit`, { token: ctx.user });

  assert.equal((await api('POST', `/api/documents/${doc.id}/reject`, { token: ctx.manager })).status, 400);
  const rejected = await api('POST', `/api/documents/${doc.id}/reject`, { token: ctx.manager, body: { comment: 'Wrong price' } });
  assert.equal(rejected.data.workflow, 'rejected');
  assert.ok((await notificationsOf(ctx.user)).items.some((n) => n.message.includes('Wrong price')));

  const again = await api('POST', `/api/documents/${doc.id}/submit`, { token: ctx.user });
  assert.equal(again.data.workflow, 'pending');
  assert.deepEqual(again.data.approval.map((s) => s.status), ['pending'], 'only the new run is shown');
});

test('editing a pending document returns it to draft', async () => {
  const doc = (await createDocument(ctx.user, quotation())).data;
  await api('POST', `/api/documents/${doc.id}/submit`, { token: ctx.user });
  const form = new FormData();
  form.append('title', 'Changed while pending');
  form.append('items', JSON.stringify(doc.items));
  const edited = await api('PUT', `/api/documents/${doc.id}`, { token: ctx.user, form });
  assert.equal(edited.data.workflow, 'draft');
  assert.ok(edited.data.approval.every((s) => s.status !== 'pending'));
});

test('a manager can reopen an approved document', async () => {
  const reopened = await api('PUT', `/api/documents/${ctx.large.id}/workflow`, { token: ctx.manager, body: { workflow: 'draft' } });
  assert.equal(reopened.status, 200);
  assert.equal(reopened.data.workflow, 'draft');
});

test('notifications can be marked read', async () => {
  const before = await notificationsOf(ctx.user);
  assert.ok(before.unread > 0);
  await api('POST', `/api/notifications/${before.items[0].id}/read`, { token: ctx.user });
  assert.equal((await notificationsOf(ctx.user)).unread, before.unread - 1);
  await api('POST', '/api/notifications/read-all', { token: ctx.user });
  assert.equal((await notificationsOf(ctx.user)).unread, 0);
});
