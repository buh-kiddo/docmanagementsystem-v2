const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, seed, startServer, stopServer, createDocument, quotation } = require('./helpers');

let ctx;
before(async () => {
  await startServer();
  ctx = await seed();
});
after(stopServer);

test('document types come from the server with company defaults', async () => {
  const res = await api('GET', '/api/documents/types', { token: ctx.user });
  assert.equal(res.data.currency, 'KES');
  const receipt = res.data.types.find((t) => t.name === 'Receipt');
  assert.ok(receipt.fields.some((f) => f.key === 'payment_method' && f.options.includes('M-Pesa')));
});

test('quotation: numbering, totals with shipping, currency and attachment', async () => {
  const res = await createDocument(ctx.user, quotation({
    shipping_amount: 500,
    template_fields: { reference: 'Site visit 12', valid_until: '2027-01-31', terms: 'Valid 30 days' }
  }), { field: 'file', name: 'spec sheet.pdf', content: 'hello' });

  assert.equal(res.status, 201, JSON.stringify(res.data));
  const doc = res.data;
  assert.match(doc.document_number, /^QUO-\d{6}-001$/);
  assert.equal(doc.currency, 'KES');
  assert.equal(doc.subtotal, 1800);
  assert.equal(doc.tax_amount, 288);
  assert.equal(doc.shipping_amount, 500);
  assert.equal(doc.total_amount, 2588);
  assert.equal(doc.file_name, 'spec sheet.pdf');
  assert.equal(doc.file_path, undefined, 'server paths are never sent');
  assert.equal(doc.createdBy, 'john');
  assert.deepEqual(doc.template_fields, { reference: 'Site visit 12', valid_until: '2027-01-31', terms: 'Valid 30 days' });

  const file = await api('GET', `/api/documents/${doc.id}/file`, { token: ctx.manager });
  assert.equal(file.data.toString(), 'hello');
  ctx.quote = doc;
});

test('documents saved at the same moment get different numbers', async () => {
  const results = await Promise.all([1, 2, 3, 4].map(() => createDocument(ctx.user, quotation())));
  const numbers = results.map((r) => r.data.document_number);
  assert.equal(new Set(numbers).size, 4, numbers.join(', '));
});

test('each company has its own number series', async () => {
  const res = await createDocument(ctx.outsider, quotation());
  assert.match(res.data.document_number, /-001$/);
});

test('receipt without items, delivery note without prices', async () => {
  const receipt = await createDocument(ctx.user, {
    title: 'Deposit', type: 'Receipt',
    template_fields: { amount_received: '15000', payment_method: 'M-Pesa', payment_reference: 'SLK4H7XYZ' }
  });
  assert.equal(receipt.status, 201, JSON.stringify(receipt.data));
  assert.match(receipt.data.document_number, /^REC-/);
  assert.equal(receipt.data.total_amount, 15000);

  const missingMethod = await createDocument(ctx.user, { title: 'x', type: 'Receipt', template_fields: { amount_received: 5 } });
  assert.equal(missingMethod.status, 400);

  const delivery = await createDocument(ctx.user, {
    title: 'Pipes to site', type: 'Delivery Note',
    items: [{ description: 'PVC pipe 4"', quantity: 12, unit_price: 800 }]
  });
  assert.equal(delivery.status, 201);
  assert.equal(delivery.data.items[0].unit_price, 0);
  assert.equal(delivery.data.total_amount, 0);
});

test('bad input is refused', async () => {
  assert.equal((await createDocument(ctx.user, quotation({ type: 'Banana' }))).status, 400);
  assert.equal((await createDocument(ctx.user, quotation({ title: '' }))).status, 400);
  assert.equal((await createDocument(ctx.user, quotation({ items: [] }))).status, 400);
  assert.equal((await createDocument(ctx.user, quotation({ client_id: 'nope' }))).status, 400);
  const exe = await createDocument(ctx.user, quotation(), { field: 'file', name: 'virus.exe', content: 'MZ' });
  assert.equal(exe.status, 400);
});

test('editing keeps the number, recalculates totals and saves the old version', async () => {
  const res = await api('PUT', `/api/documents/${ctx.quote.id}`, {
    token: ctx.user,
    form: (() => {
      const f = new FormData();
      f.append('title', 'Lighting quote (revised)');
      f.append('items', JSON.stringify([{ description: 'Chandelier', quantity: 3, unit_price: 1000 }]));
      f.append('template_fields', JSON.stringify(ctx.quote.template_fields));
      return f;
    })()
  });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.document_number, ctx.quote.document_number);
  assert.equal(res.data.total_amount, 3000);
  assert.equal(res.data.version, 2);
  assert.equal(res.data.updatedBy, 'john');
  assert.equal(res.data.file_name, 'spec sheet.pdf', 'attachment kept');

  const versions = await api('GET', `/api/documents/${ctx.quote.id}/versions`, { token: ctx.user });
  assert.equal(versions.data[0].title, 'Lighting quote');
});

test('assignment and due date; status changes go through approvals', async () => {
  const id = ctx.quote.id;
  const assigned = await api('PUT', `/api/documents/${id}/workflow`, {
    token: ctx.user, body: { assignedTo: ctx.users.manager.id, dueDate: '2026-12-31' }
  });
  assert.equal(assigned.status, 200, JSON.stringify(assigned.data));
  assert.equal(assigned.data.assignedToName, 'mary');
  assert.ok(assigned.data.dueDate.startsWith('2026-12-31'));

  const direct = await api('PUT', `/api/documents/${id}/workflow`, { token: ctx.manager, body: { workflow: 'approved' } });
  assert.equal(direct.status, 400, 'approval cannot be set directly');
  assert.equal((await api('PUT', `/api/documents/${id}/workflow`, { token: ctx.user, body: { workflow: 'archived' } })).status, 403);
});

test('comments, favourites and sharing', async () => {
  const id = ctx.quote.id;
  const comment = await api('POST', `/api/documents/${id}/comments`, { token: ctx.user, body: { comment: 'Sent to client' } });
  assert.equal(comment.data.text, 'Sent to client');

  assert.equal((await api('POST', `/api/documents/${id}/favorite`, { token: ctx.user })).data.isFavorite, true);
  const mine = (await api('GET', `/api/documents/${id}`, { token: ctx.user })).data;
  const theirs = (await api('GET', `/api/documents/${id}`, { token: ctx.manager })).data;
  assert.equal(mine.isFavorite, true);
  assert.equal(theirs.isFavorite, false, 'favourites are personal');
  assert.equal(mine.comments[0].username, 'john');

  assert.equal((await api('POST', `/api/documents/${id}/share`, { token: ctx.user, body: { userIds: [ctx.users.manager.id] } })).status, 200);
  assert.equal((await api('POST', `/api/documents/${id}/share`, { token: ctx.user, body: { userIds: [ctx.users.outsider.id] } })).status, 400);
});

test('another company cannot reach the document, its file or its PDF', async () => {
  const id = ctx.quote.id;
  assert.equal((await api('GET', `/api/documents/${id}`, { token: ctx.outsider })).status, 404);
  assert.equal((await api('GET', `/api/documents/${id}/file`, { token: ctx.outsider })).status, 404);
  assert.equal((await api('GET', `/api/documents/${id}/pdf`, { token: ctx.outsider })).status, 404);
  assert.notEqual((await api('GET', '/uploads/files/anything.pdf')).status, 200);
});

test('PDF download needs the login header, not a URL token', async () => {
  const id = ctx.quote.id;
  assert.equal((await api('GET', `/api/documents/${id}/pdf?token=${ctx.user}`)).status, 401);
  const pdf = await api('GET', `/api/documents/${id}/pdf`, { token: ctx.user });
  assert.equal(pdf.status, 200, pdf.data.toString());
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal(pdf.data.subarray(0, 4).toString(), '%PDF');
});

test('only managers delete, and only in their company', async () => {
  const doc = (await createDocument(ctx.user, quotation())).data;
  assert.equal((await api('DELETE', `/api/documents/${doc.id}`, { token: ctx.user })).status, 403);
  assert.equal((await api('DELETE', `/api/documents/${doc.id}`, { token: ctx.outsider })).status, 404);
  assert.equal((await api('DELETE', `/api/documents/${doc.id}`, { token: ctx.manager })).status, 200);
  assert.equal((await api('GET', `/api/documents/${doc.id}`, { token: ctx.manager })).status, 404);
});

test('a document type switched off for the company cannot be created', async () => {
  await api('PUT', `/api/companies/${ctx.galana.id}`, {
    token: ctx.admin,
    form: (() => { const f = new FormData(); f.append('document_types', JSON.stringify(['Quotation'])); return f; })()
  });
  const res = await createDocument(ctx.user, { title: 'x', type: 'Invoice', items: [{ description: 'a', quantity: 1, unit_price: 1 }] });
  assert.equal(res.status, 400);
  assert.match(res.data.message, /not enabled/);
});
