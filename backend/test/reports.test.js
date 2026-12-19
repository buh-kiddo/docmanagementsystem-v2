const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, seed, startServer, stopServer, createDocument } = require('./helpers');

let ctx;
before(async () => {
  await startServer();
  ctx = await seed();
  const client = (await api('POST', '/api/clients', { token: ctx.user, body: { name: 'JW Hotels' } })).data;
  const invoice = (amount, dueDate) => createDocument(ctx.user, {
    title: 'Lighting', type: 'Invoice', client_id: client.id,
    items: [{ description: 'Fittings', quantity: 1, unit_price: amount, tax_rate: 0 }],
    template_fields: { due_date: dueDate }
  });
  ctx.paid = (await invoice(10000, '2099-01-01')).data;
  ctx.partly = (await invoice(20000, '2020-01-01')).data;
  ctx.unpaid = (await invoice(5000, '2099-01-01')).data;

  const receipt = (amount, invoiceNumber) => createDocument(ctx.user, {
    title: 'Payment', type: 'Receipt', client_id: client.id,
    template_fields: { amount_received: amount, payment_method: 'M-Pesa', invoice_number: invoiceNumber }
  });
  await receipt(10000, ctx.paid.document_number);
  await receipt(6000, ctx.partly.document_number.toLowerCase());
});
after(stopServer);

test('invoices show what has been paid', async () => {
  const docs = (await api('GET', '/api/documents', { token: ctx.user })).data;
  const byId = Object.fromEntries(docs.map((d) => [d.id, d]));
  assert.deepEqual(byId[ctx.paid.id].payment, { paid: 10000, balance: 0, status: 'paid' });
  assert.deepEqual(byId[ctx.partly.id].payment, { paid: 6000, balance: 14000, status: 'partly paid' });
  assert.deepEqual(byId[ctx.unpaid.id].payment, { paid: 0, balance: 5000, status: 'unpaid' });
});

test('summary totals, overdue invoices and top clients', async () => {
  const res = await api('GET', '/api/reports/summary', { token: ctx.manager });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  const report = res.data;
  assert.equal(report.currency, 'KES');
  assert.deepEqual(report.totals, { documents: 5, invoiced: 35000, received: 16000, outstanding: 19000 });
  assert.equal(report.byType.Invoice, 3);
  assert.deepEqual(report.overdue.map((o) => o.documentNumber), [ctx.partly.document_number]);
  assert.equal(report.topClients[0].client, 'JW Hotels');
  assert.equal(report.monthly.length, 1);
});

test('reports are for managers and need a sensible range', async () => {
  assert.equal((await api('GET', '/api/reports/summary', { token: ctx.user })).status, 403);
  assert.equal((await api('GET', '/api/reports/summary?from=2027-01-01&to=2026-01-01', { token: ctx.manager })).status, 400);
  const empty = await api('GET', '/api/reports/summary?from=2001-01-01&to=2001-12-31', { token: ctx.manager });
  assert.equal(empty.data.totals.documents, 0);
});
