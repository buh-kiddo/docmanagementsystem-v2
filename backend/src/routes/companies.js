const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { get, all, run, withTransaction } = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, badRequest, notFound, clientIp } = require('../lib/http');
const { logActivity } = require('../lib/audit');
const { uploadLogo, removeUpload, logoPath } = require('../lib/uploads');
const { companyJSON, companySettings } = require('../lib/serializers');
const { trimmed, parseJSON, isValidEmail } = require('../lib/values');
const { TYPE_NAMES } = require('../documents/types');

const CURRENCIES = ['KES', 'UGX', 'TZS', 'RWF', 'USD', 'EUR', 'GBP'];

const router = express.Router();
router.use(authenticate, requireRole('admin'));

/** Validated company fields from a multipart form; `existing` supplies defaults on update. */
function readCompanyForm(body, existing = {}) {
  const value = (key) => (body[key] !== undefined ? trimmed(body[key]) : trimmed(existing[key]));

  const name = value('name');
  if (!name) throw badRequest('Company name is required');
  const email = value('email');
  if (email && !isValidEmail(email)) throw badRequest('Company email is not valid');

  const previous = companySettings(existing);
  const incoming = parseJSON(body.settings, {});
  const currency = String(incoming.currency || previous.currency).toUpperCase();
  if (!CURRENCIES.includes(currency)) throw badRequest(`Currency must be one of: ${CURRENCIES.join(', ')}`);

  const defaultTerms = { ...previous.defaultTerms, ...(incoming.defaultTerms || {}) };
  Object.keys(defaultTerms).forEach((type) => {
    if (!TYPE_NAMES.includes(type)) delete defaultTerms[type];
    else defaultTerms[type] = trimmed(defaultTerms[type]).slice(0, 2000);
  });

  let documentTypes = parseJSON(body.document_types, null) || parseJSON(existing.document_types, TYPE_NAMES);
  documentTypes = TYPE_NAMES.filter((t) => documentTypes.includes(t));
  if (documentTypes.length === 0) throw badRequest('Enable at least one document type');

  return {
    name,
    address: value('address'),
    phone: value('phone'),
    email,
    document_types: JSON.stringify(documentTypes),
    settings: JSON.stringify({
      currency,
      taxPin: trimmed(incoming.taxPin ?? previous.taxPin).toUpperCase(),
      paymentDetails: trimmed(incoming.paymentDetails ?? previous.paymentDetails).slice(0, 2000),
      defaultTerms
    })
  };
}

/** Wraps a handler so a just-uploaded logo is deleted if the request fails. */
const withLogoCleanup = (handler) => asyncHandler(async (req, res) => {
  try {
    await handler(req, res);
  } catch (error) {
    if (req.file) removeUpload(req.file.path);
    throw error;
  }
});

router.get('/', asyncHandler(async (req, res) => {
  const companies = await all('SELECT * FROM companies ORDER BY created_at DESC');
  res.json(companies.map(companyJSON));
}));

router.get('/currencies', (req, res) => res.json(CURRENCIES));

router.post('/', uploadLogo, withLogoCleanup(async (req, res) => {
  const company = readCompanyForm(req.body);
  const id = uuidv4();

  await run(
    `INSERT INTO companies (id, name, address, phone, email, logo, document_types, settings)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, company.name, company.address, company.phone, company.email, req.file?.filename || null,
      company.document_types, company.settings]
  );
  await logActivity(req.user.id, 'CREATE_COMPANY', `Created company: ${company.name}`, clientIp(req));
  res.status(201).json(companyJSON(await get('SELECT * FROM companies WHERE id = ?', [id])));
}));

router.put('/:id', uploadLogo, withLogoCleanup(async (req, res) => {
  const existing = await get('SELECT * FROM companies WHERE id = ?', [req.params.id]);
  if (!existing) throw notFound('Company not found');

  const company = readCompanyForm(req.body, existing);
  const logo = req.file ? req.file.filename : existing.logo;

  await run(
    `UPDATE companies SET name = ?, address = ?, phone = ?, email = ?, logo = ?, document_types = ?, settings = ?
     WHERE id = ?`,
    [company.name, company.address, company.phone, company.email, logo, company.document_types,
      company.settings, existing.id]
  );
  if (req.file && existing.logo) removeUpload(logoPath(existing.logo));

  await logActivity(req.user.id, 'UPDATE_COMPANY', `Updated company: ${company.name}`, clientIp(req));
  res.json(companyJSON(await get('SELECT * FROM companies WHERE id = ?', [existing.id])));
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const company = await get('SELECT * FROM companies WHERE id = ?', [req.params.id]);
  if (!company) throw notFound('Company not found');

  const { users } = await get('SELECT COUNT(*) AS users FROM users WHERE company_id = ?', [company.id]);
  const { docs } = await get('SELECT COUNT(*) AS docs FROM documents WHERE company_id = ?', [company.id]);
  if (users > 0 || docs > 0) {
    throw badRequest(`${company.name} still has ${users} user(s) and ${docs} document(s). Remove them first.`);
  }

  await withTransaction(async () => {
    await run('DELETE FROM clients WHERE company_id = ?', [company.id]);
    await run('DELETE FROM companies WHERE id = ?', [company.id]);
  });
  removeUpload(logoPath(company.logo));

  await logActivity(req.user.id, 'DELETE_COMPANY', `Deleted company: ${company.name}`, clientIp(req));
  res.json({ message: 'Company deleted' });
}));

module.exports = router;
