const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, formData, seed, startServer, stopServer, createDocument, quotation } = require('./helpers');

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'
);

let ctx;
before(async () => {
  await startServer();
  ctx = await seed();
});
after(stopServer);

test('people can set their own email', async () => {
  assert.equal((await api('PUT', '/api/me', { token: ctx.user, body: { email: 'not-an-email' } })).status, 400);
  const res = await api('PUT', '/api/me', { token: ctx.user, body: { email: 'john@example.co.ke' } });
  assert.equal(res.data.email, 'john@example.co.ke');
  assert.equal((await api('GET', '/api/me', { token: ctx.user })).data.email, 'john@example.co.ke');
});

test('signature upload is private and replaces the old one', async () => {
  assert.equal((await api('GET', '/api/me/signature', { token: ctx.manager })).status, 404);
  const bad = formData({}, { field: 'signature', name: 'sig.pdf', content: '%PDF' });
  assert.equal((await api('POST', '/api/me/signature', { token: ctx.manager, form: bad })).status, 400);

  const res = await api('POST', '/api/me/signature', {
    token: ctx.manager, form: formData({}, { field: 'signature', name: 'sig.png', content: PNG })
  });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  assert.equal(res.data.hasSignature, true);
  const image = await api('GET', '/api/me/signature', { token: ctx.manager });
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.notEqual((await api('GET', '/uploads/signatures/x.png')).status, 200, 'not served publicly');
});

test('approved documents print the approver\'s signature', async () => {
  const doc = (await createDocument(ctx.user, quotation())).data;
  await api('POST', `/api/documents/${doc.id}/submit`, { token: ctx.user });
  await api('POST', `/api/documents/${doc.id}/approve`, { token: ctx.manager });

  process.env.KEEP_PDF_HTML = require('path').join(require('os').tmpdir(), `dms-sig-${process.pid}.html`);
  const pdf = await api('GET', `/api/documents/${doc.id}/pdf`, { token: ctx.user });
  assert.equal(pdf.status, 200);
  // The test build of puppeteer saves the HTML it printed; real puppeteer does not.
  const fs = require('fs');
  if (fs.existsSync(process.env.KEEP_PDF_HTML)) {
    const html = fs.readFileSync(process.env.KEEP_PDF_HTML, 'utf8');
    assert.match(html, /Approved by/);
    assert.match(html, /data:image\/png;base64/);
    assert.match(html, /Prepared by/);
  }
});

test('versions can be compared with the current document', async () => {
  const doc = (await createDocument(ctx.user, quotation({ template_fields: { reference: 'R1' } }))).data;
  const form = new FormData();
  form.append('title', 'Lighting quote v2');
  form.append('template_fields', JSON.stringify({ reference: 'R2' }));
  form.append('items', JSON.stringify([
    { description: 'Chandelier', quantity: 3, unit_price: 1000 },
    { description: 'Installation', quantity: 1, unit_price: 500 }
  ]));
  await api('PUT', `/api/documents/${doc.id}`, { token: ctx.user, form });

  const diff = (await api('GET', `/api/documents/${doc.id}/versions/1/compare`, { token: ctx.user })).data;
  assert.equal(diff.from, 1);
  assert.equal(diff.to, 2);
  const labels = diff.fields.map((f) => f.label);
  assert.ok(labels.includes('Title') && labels.includes('Your reference') && labels.includes('Total'));
  assert.deepEqual(diff.items.added.map((i) => i.description), ['Installation']);
  assert.equal(diff.items.changed[0].after.quantity, 3);
  assert.equal((await api('GET', `/api/documents/${doc.id}/versions/9/compare`, { token: ctx.user })).status, 404);
});
