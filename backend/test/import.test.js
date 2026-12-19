const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { api, login, startServer, stopServer } = require('./helpers');
const { parseDump } = require('../src/importer/sqlDump');
const { planImport, writeImport } = require('../src/importer/legacyImport');

const dump = fs.readFileSync(path.join(__dirname, 'fixtures', 'legacy-export.sql'), 'utf8');

before(startServer);
after(stopServer);

test('the dump reader handles phpMyAdmin and mysqldump styles', () => {
  const tables = parseDump(dump);
  assert.equal(tables.companies.length, 2);
  assert.equal(tables.users[1].username, 'peter', 'column order taken from CREATE TABLE');
  assert.equal(tables.clients[1].name, "O'Brien & Sons");
  assert.equal(tables.document_items[0].description, 'Crystal chandelier; 12-arm', 'semicolons inside strings');
  assert.equal(tables.companies[1].address, null);
});

test('the plan maps companies, people, clients and documents', () => {
  const plan = planImport(parseDump(dump));
  assert.deepEqual(plan.companies.map((c) => c.name), ['Galana Electricals', 'Eco-Flow Ltd']);
  assert.deepEqual(plan.users.map((u) => [u.username, u.role, u.status]), [['peter', 'manager', 'active'], ['jane', 'user', 'inactive']]);
  assert.ok(plan.users[0].password.startsWith('$2y$'), 'bcrypt hashes from PHP are kept');
  assert.equal(plan.clients[0].tax_pin, 'P000111222Q');

  const byNumber = Object.fromEntries(plan.documents.map((d) => [d.document_number, d]));
  assert.equal(byNumber['QUO-170625-001'].workflow, 'approved');
  assert.equal(JSON.parse(byNumber['QUO-170625-001'].template_fields).valid_until, '2025-07-17');
  assert.equal(byNumber['INV-180625-001'].workflow, 'draft', 'pending approval comes in as draft');
  assert.equal(byNumber['INV-180625-001'].total_amount, 285000);
  assert.deepEqual(JSON.parse(byNumber['REC-190625-001'].template_fields), { amount_received: 100000, payment_method: 'Cash' });
  assert.ok(byNumber['QUO-170625-001-5'], 'duplicate numbers get a suffix');
  assert.ok(!plan.documents.some((d) => d.title === 'Internal memo'), 'unknown types are skipped');
  assert.equal(plan.items.length, 2, 'items of skipped documents are dropped');

  const notes = plan.warnings.join('\n');
  assert.match(notes, /superadmin: admin account, skipped/);
  assert.match(notes, /logo/);
  assert.match(notes, /jane: old password could not be kept/);
  assert.match(notes, /unknown document type "memo"/);
  assert.match(notes, /document-level discount/);
});

test('a new password can be given to every imported user', () => {
  const plan = planImport(parseDump(dump), { password: 'Imported123' });
  assert.ok(plan.users.every((u) => require('bcryptjs').compareSync('Imported123', u.password)));
});

test('imported data works in the app', async () => {
  const plan = planImport(parseDump(dump), { password: 'Imported123' });
  await writeImport(plan);

  const peter = await login('peter', 'Imported123');
  const docs = (await api('GET', '/api/documents', { token: peter })).data;
  assert.equal(docs.length, 4);
  const quote = docs.find((d) => d.document_number === 'QUO-170625-001');
  assert.equal(quote.client_name, 'JW-Mariot');
  assert.equal(quote.items[0].line_total, 290000);
  assert.equal(quote.createdBy, 'peter');
  assert.equal(quote.createdAt, '2025-06-17T09:00:00Z');

  const pdf = await api('GET', `/api/documents/${quote.id}/pdf`, { token: peter });
  assert.equal(pdf.status, 200);
});
