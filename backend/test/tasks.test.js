const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, seed, startServer, stopServer, createDocument, quotation } = require('./helpers');

let ctx;
before(async () => {
  await startServer();
  ctx = await seed();
  ctx.doc = (await createDocument(ctx.user, quotation())).data;
});
after(stopServer);

test('create a task linked to a document and notify the assignee', async () => {
  const res = await api('POST', '/api/tasks', {
    token: ctx.manager,
    body: { title: 'Call client about quote', assignedTo: ctx.users.user.id, documentId: ctx.doc.id, dueDate: '2027-01-10', priority: 'high' }
  });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  assert.equal(res.data.documentNumber, ctx.doc.document_number);
  assert.equal(res.data.assignedToName, 'john');
  ctx.task = res.data;

  const inbox = (await api('GET', '/api/notifications', { token: ctx.user })).data;
  assert.ok(inbox.items.some((n) => n.type === 'task_assigned' && n.taskId === ctx.task.id));
});

test('lists can be filtered by person, status and document', async () => {
  assert.equal((await api('GET', '/api/tasks?scope=mine', { token: ctx.user })).data.length, 1);
  assert.equal((await api('GET', '/api/tasks?status=done', { token: ctx.user })).data.length, 0);
  assert.equal((await api('GET', `/api/tasks?documentId=${ctx.doc.id}`, { token: ctx.user })).data.length, 1);
  assert.equal((await api('GET', '/api/tasks', { token: ctx.outsider })).data.length, 0, 'other companies see nothing');
});

test('completing a task records the time and tells the creator', async () => {
  const done = await api('PUT', `/api/tasks/${ctx.task.id}`, { token: ctx.user, body: { status: 'done' } });
  assert.equal(done.data.status, 'done');
  assert.ok(done.data.completedAt);
  assert.equal(done.data.title, 'Call client about quote', 'other fields kept');
  const inbox = (await api('GET', '/api/notifications', { token: ctx.manager })).data;
  assert.ok(inbox.items.some((n) => n.type === 'task_done'));
});

test('validation and permissions', async () => {
  assert.equal((await api('POST', '/api/tasks', { token: ctx.user, body: { title: '' } })).status, 400);
  assert.equal((await api('POST', '/api/tasks', { token: ctx.user, body: { title: 'x', assignedTo: ctx.users.outsider.id } })).status, 400);
  assert.equal((await api('POST', '/api/tasks', { token: ctx.user, body: { title: 'x', priority: 'urgent!!' } })).status, 400);
  assert.equal((await api('PUT', `/api/tasks/${ctx.task.id}`, { token: ctx.outsider, body: { status: 'open' } })).status, 404);
  assert.equal((await api('DELETE', `/api/tasks/${ctx.task.id}`, { token: ctx.user })).status, 403, 'only creator or manager');
  assert.equal((await api('DELETE', `/api/tasks/${ctx.task.id}`, { token: ctx.manager })).status, 200);
});

test('deleting a document unlinks its tasks', async () => {
  const task = (await api('POST', '/api/tasks', { token: ctx.user, body: { title: 'Follow up', documentId: ctx.doc.id } })).data;
  await api('DELETE', `/api/documents/${ctx.doc.id}`, { token: ctx.manager });
  const [after] = (await api('GET', '/api/tasks', { token: ctx.user })).data.filter((t) => t.id === task.id);
  assert.equal(after.documentId, null);
});
