const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { get, all, run } = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, badRequest, notFound, clientIp } = require('../lib/http');
const { logActivity } = require('../lib/audit');
const { clientJSON } = require('../lib/serializers');
const { trimmed, isValidEmail } = require('../lib/values');

const router = express.Router();
router.use(authenticate, requireRole('manager', 'user'));

function readClientForm(body) {
  const client = {
    name: trimmed(body.name).slice(0, 200),
    email: trimmed(body.email).slice(0, 200),
    phone: trimmed(body.phone).slice(0, 50),
    address: trimmed(body.address).slice(0, 1000),
    tax_pin: trimmed(body.tax_pin).toUpperCase().slice(0, 30)
  };
  if (!client.name) throw badRequest('Client name is required');
  if (client.email && !isValidEmail(client.email)) throw badRequest('Client email is not valid');
  return client;
}

async function findClient(id, companyId) {
  const client = await get(
    `SELECT c.*, (SELECT COUNT(*) FROM documents d WHERE d.client_id = c.id) AS document_count
     FROM clients c WHERE c.id = ? AND c.company_id = ?`,
    [id, companyId]
  );
  if (!client) throw notFound('Client not found');
  return client;
}

router.get('/', asyncHandler(async (req, res) => {
  const search = trimmed(req.query.search);
  const params = [req.user.companyId];
  let filter = '';
  if (search) {
    const like = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    filter = "AND (c.name LIKE ? ESCAPE '\\' OR c.email LIKE ? ESCAPE '\\' OR c.phone LIKE ? ESCAPE '\\')";
    params.push(like, like, like);
  }

  const clients = await all(
    `SELECT c.*, (SELECT COUNT(*) FROM documents d WHERE d.client_id = c.id) AS document_count
     FROM clients c WHERE c.company_id = ? ${filter}
     ORDER BY c.name COLLATE NOCASE`,
    params
  );
  res.json(clients.map(clientJSON));
}));

router.get('/:id', asyncHandler(async (req, res) => {
  res.json(clientJSON(await findClient(req.params.id, req.user.companyId)));
}));

router.post('/', asyncHandler(async (req, res) => {
  const client = readClientForm(req.body);
  const duplicate = await get('SELECT id FROM clients WHERE company_id = ? AND name = ? COLLATE NOCASE',
    [req.user.companyId, client.name]);
  if (duplicate) throw badRequest(`A client named "${client.name}" already exists`);

  const id = uuidv4();
  await run(
    'INSERT INTO clients (id, name, email, phone, address, tax_pin, company_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, client.name, client.email, client.phone, client.address, client.tax_pin, req.user.companyId]
  );
  await logActivity(req.user.id, 'CREATE_CLIENT', `Created client: ${client.name}`, clientIp(req));
  res.status(201).json(clientJSON(await findClient(id, req.user.companyId)));
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const existing = await findClient(req.params.id, req.user.companyId);
  const client = readClientForm({ ...existing, ...req.body });
  const duplicate = await get('SELECT id FROM clients WHERE company_id = ? AND name = ? COLLATE NOCASE AND id != ?',
    [req.user.companyId, client.name, existing.id]);
  if (duplicate) throw badRequest(`A client named "${client.name}" already exists`);

  await run('UPDATE clients SET name = ?, email = ?, phone = ?, address = ?, tax_pin = ? WHERE id = ?',
    [client.name, client.email, client.phone, client.address, client.tax_pin, existing.id]);
  await logActivity(req.user.id, 'UPDATE_CLIENT', `Updated client: ${client.name}`, clientIp(req));
  res.json(clientJSON(await findClient(existing.id, req.user.companyId)));
}));

router.delete('/:id', requireRole('manager'), asyncHandler(async (req, res) => {
  const client = await findClient(req.params.id, req.user.companyId);
  if (client.document_count > 0) {
    throw badRequest(`${client.name} is on ${client.document_count} document(s) and cannot be deleted`);
  }
  await run('DELETE FROM clients WHERE id = ?', [client.id]);
  await logActivity(req.user.id, 'DELETE_CLIENT', `Deleted client: ${client.name}`, clientIp(req));
  res.json({ message: 'Client deleted' });
}));

module.exports = router;
