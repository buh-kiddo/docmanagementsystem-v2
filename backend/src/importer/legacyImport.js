const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { get, run, withTransaction } = require('../db');
const { defaultCurrency } = require('../config');
const { TYPE_NAMES } = require('../documents/types');
const { cleanTemplateFields } = require('../documents/calculations');
const { round2, toNumber } = require('../lib/values');

/**
 * Turns the tables of the old PHP/MySQL system into rows for this system.
 * planImport() only builds the rows (and is what the tests check);
 * writeImport() stores them. Old numeric ids become new UUIDs.
 */

/** First non-empty value among the given column names. */
const pick = (row, ...names) => {
  for (const name of names) {
    const value = row?.[name];
    if (value !== undefined && value !== null && String(value).trim() !== '') return value;
  }
  return null;
};
const text = (value) => (value === null || value === undefined ? '' : String(value).trim());
const squash = (value) => text(value).toLowerCase().replace(/[^a-z]/g, '');

const TYPE_ALIASES = {
  quotation: 'Quotation',
  quote: 'Quotation',
  lpo: 'L.P.O',
  localpurchaseorder: 'L.P.O',
  purchaseorder: 'L.P.O',
  invoice: 'Invoice',
  taxinvoice: 'Invoice',
  receipt: 'Receipt',
  paymentreceipt: 'Receipt',
  deliverynote: 'Delivery Note',
  delivery: 'Delivery Note'
};

const STATUS_MAP = {
  draft: 'draft',
  approved: 'approved',
  sent: 'approved',
  paid: 'approved',
  completed: 'approved',
  rejected: 'rejected',
  cancelled: 'rejected',
  canceled: 'rejected',
  archived: 'archived'
};

const MANAGER_ROLES = ['manager', 'approver', 'supervisor', 'director'];
const ADMIN_ROLES = ['admin', 'superadmin', 'administrator'];

/** "2025-06-17" or "2025-06-17 10:20:00" → "2025-06-17 10:20:00" (SQLite's format). */
function timestamp(value) {
  const raw = text(value);
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(raw)) return raw.slice(0, 19);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return `${raw} 09:00:00`;
  return null;
}
const dateOnly = (value) => (timestamp(value) ? timestamp(value).slice(0, 10) : null);

const randomPassword = () => crypto.randomBytes(12).toString('base64url');

function roleNamesByUser(tables) {
  const roleNames = Object.fromEntries((tables.roles || []).map((r) => [String(r.id), squash(pick(r, 'name', 'role_name', 'slug'))]));
  const byUser = {};
  for (const link of tables.user_roles || []) {
    (byUser[String(link.user_id)] ||= []).push(roleNames[String(link.role_id)]);
  }
  return byUser;
}

function planImport(tables, { password = null } = {}) {
  const warnings = [];
  const ids = { companies: {}, users: {}, clients: {}, documents: {} };
  const plan = { companies: [], users: [], clients: [], documents: [], items: [], warnings };
  const fallbackHash = password ? bcrypt.hashSync(password, 10) : null;

  // Companies
  for (const row of tables.companies || []) {
    const name = text(pick(row, 'name', 'company_name'));
    if (!name) { warnings.push(`Company ${row.id}: no name, skipped`); continue; }
    const id = uuidv4();
    ids.companies[String(row.id)] = id;
    plan.companies.push({
      id,
      name,
      address: text(pick(row, 'address', 'physical_address', 'location')),
      phone: text(pick(row, 'phone', 'phone_number', 'telephone')),
      email: text(pick(row, 'email', 'email_address')),
      document_types: JSON.stringify(TYPE_NAMES),
      settings: JSON.stringify({
        currency: text(pick(row, 'currency')).toUpperCase() || defaultCurrency,
        taxPin: text(pick(row, 'kra_pin', 'tax_pin', 'pin', 'tax_number')).toUpperCase()
      }),
      created_at: timestamp(pick(row, 'created_at'))
    });
    if (pick(row, 'logo', 'logo_path')) {
      warnings.push(`${name}: logo files are not in the database export; upload the logo again under Companies`);
    }
  }

  // Users (admins are skipped: this system has its own admin account)
  const rolesByUser = roleNamesByUser(tables);
  const usernames = new Set();
  for (const row of tables.users || []) {
    const roles = [squash(pick(row, 'role', 'user_role')), ...(rolesByUser[String(row.id)] || [])].filter(Boolean);
    const companyId = ids.companies[String(pick(row, 'company_id'))];
    const label = text(pick(row, 'username', 'email')) || `user ${row.id}`;

    if (roles.some((r) => ADMIN_ROLES.includes(r)) && !companyId) { warnings.push(`${label}: admin account, skipped`); continue; }
    if (!companyId) { warnings.push(`${label}: no company, skipped`); continue; }

    let username = text(pick(row, 'username')) || text(pick(row, 'email')).split('@')[0] || `user${row.id}`;
    username = username.replace(/[^A-Za-z0-9._@-]/g, '').slice(0, 50) || `user${row.id}`;
    while (usernames.has(username.toLowerCase())) username = `${username}-${row.id}`;
    usernames.add(username.toLowerCase());

    const oldHash = text(pick(row, 'password', 'password_hash'));
    let hash = fallbackHash;
    if (!hash && /^\$2[aby]\$\d{2}\$/.test(oldHash)) hash = oldHash;
    if (!hash) {
      hash = bcrypt.hashSync(randomPassword(), 10);
      warnings.push(`${username}: old password could not be kept; use "Reset password" or import with --password`);
    }

    const id = uuidv4();
    ids.users[String(row.id)] = id;
    const active = pick(row, 'status', 'is_active');
    plan.users.push({
      id,
      username,
      password: hash,
      role: roles.some((r) => MANAGER_ROLES.includes(r) || ADMIN_ROLES.includes(r)) ? 'manager' : 'user',
      company_id: companyId,
      status: active === null || ['active', '1', 'true'].includes(String(active).toLowerCase()) ? 'active' : 'inactive',
      email: text(pick(row, 'email')),
      created_at: timestamp(pick(row, 'created_at'))
    });
  }

  // Clients
  for (const row of tables.clients || []) {
    const companyId = ids.companies[String(pick(row, 'company_id'))];
    const name = text(pick(row, 'name', 'client_name', 'company_name'));
    if (!companyId || !name) { warnings.push(`Client ${row.id}: no company or name, skipped`); continue; }
    const id = uuidv4();
    ids.clients[String(row.id)] = id;
    plan.clients.push({
      id,
      name,
      email: text(pick(row, 'email')),
      phone: text(pick(row, 'phone', 'phone_number')),
      address: text(pick(row, 'address')),
      tax_pin: text(pick(row, 'kra_pin', 'tax_pin', 'pin')).toUpperCase(),
      company_id: companyId,
      created_at: timestamp(pick(row, 'created_at'))
    });
  }

  // Documents
  const typeNames = Object.fromEntries((tables.document_types || []).map((t) => [String(t.id), squash(pick(t, 'name', 'type_name'))]));
  const fallbackAuthor = {};
  const numbersUsed = new Set();
  const ensureAuthor = (companyId) => {
    const existing = plan.users.find((u) => u.company_id === companyId);
    if (existing) return existing.id;
    if (!fallbackAuthor[companyId]) {
      fallbackAuthor[companyId] = uuidv4();
      plan.users.push({
        id: fallbackAuthor[companyId],
        username: `imported-${plan.users.length + 1}`,
        password: bcrypt.hashSync(randomPassword(), 10),
        role: 'user',
        company_id: companyId,
        status: 'inactive',
        email: '',
        created_at: null
      });
      warnings.push(`A placeholder author (inactive) was created for documents whose author was not imported`);
    }
    return fallbackAuthor[companyId];
  };

  for (const row of tables.documents || []) {
    const companyId = ids.companies[String(pick(row, 'company_id'))];
    const rawType = typeNames[String(pick(row, 'document_type_id'))] || squash(pick(row, 'type', 'document_type'));
    const type = TYPE_ALIASES[rawType];
    const number = text(pick(row, 'document_number', 'number')) || `IMP-${row.id}`;
    if (!companyId) { warnings.push(`${number}: no company, skipped`); continue; }
    if (!type) { warnings.push(`${number}: unknown document type "${rawType}", skipped`); continue; }

    let documentNumber = number;
    while (numbersUsed.has(`${companyId}:${documentNumber}`)) documentNumber = `${number}-${row.id}`;
    numbersUsed.add(`${companyId}:${documentNumber}`);

    const total = round2(toNumber(pick(row, 'total_amount', 'total')));
    const tax = round2(toNumber(pick(row, 'tax_amount', 'tax')));
    const shipping = round2(toNumber(pick(row, 'shipping_amount', 'shipping', 'shipping_cost')));
    const subtotal = pick(row, 'subtotal') !== null ? round2(toNumber(row.subtotal)) : round2(total - tax - shipping);
    if (toNumber(pick(row, 'discount_amount')) > 0) {
      warnings.push(`${documentNumber}: document-level discount kept in the total, not as a separate line`);
    }

    const rawStatus = squash(pick(row, 'status'));
    const workflow = STATUS_MAP[rawStatus] || 'draft';
    if (rawStatus && !STATUS_MAP[rawStatus]) warnings.push(`${documentNumber}: status "${row.status}" imported as draft`);

    const fields = {
      notes: pick(row, 'notes'),
      terms: pick(row, 'terms_conditions', 'terms'),
      reference: pick(row, 'reference', 'reference_number'),
      valid_until: type === 'Quotation' ? dateOnly(pick(row, 'valid_until', 'due_date')) : null,
      due_date: type === 'Invoice' ? dateOnly(pick(row, 'due_date')) : null,
      lpo_number: pick(row, 'lpo_number', 'po_number'),
      delivery_date: dateOnly(pick(row, 'delivery_date')),
      delivery_address: pick(row, 'delivery_address', 'shipping_address'),
      amount_received: type === 'Receipt' ? pick(row, 'amount_received', 'amount_paid') ?? total : null,
      payment_method: type === 'Receipt' ? 'Cash' : null,
      payment_reference: pick(row, 'payment_reference', 'transaction_reference')
    };
    if (type === 'Receipt') {
      const method = Object.entries({ mpesa: 'M-Pesa', bank: 'Bank transfer', cheque: 'Cheque', check: 'Cheque', card: 'Card' })
        .find(([key]) => squash(pick(row, 'payment_method')).includes(key));
      if (method) fields.payment_method = method[1];
    }
    let templateFields;
    try {
      templateFields = cleanTemplateFields(type, fields);
    } catch (error) {
      templateFields = cleanTemplateFields(type, { ...fields, valid_until: null, due_date: null, delivery_date: null });
      warnings.push(`${documentNumber}: ${error.message}; that field was left out`);
    }

    const id = uuidv4();
    ids.documents[String(row.id)] = id;
    const createdAt = timestamp(pick(row, 'issue_date', 'document_date', 'created_at')) || timestamp(new Date().toISOString().replace('T', ' '));
    plan.documents.push({
      id,
      title: text(pick(row, 'title', 'subject')) || `${type} ${documentNumber}`,
      type,
      description: text(pick(row, 'description')),
      document_number: documentNumber,
      workflow,
      client_id: ids.clients[String(pick(row, 'client_id'))] || null,
      company_id: companyId,
      created_by: ids.users[String(pick(row, 'user_id', 'created_by'))] || ensureAuthor(companyId),
      template_fields: JSON.stringify(templateFields),
      currency: JSON.parse(plan.companies.find((c) => c.id === companyId).settings).currency,
      subtotal,
      tax_amount: tax,
      shipping_amount: shipping,
      total_amount: total,
      created_at: createdAt,
      updated_at: timestamp(pick(row, 'updated_at')) || createdAt
    });
  }

  // Line items
  const positions = {};
  for (const row of tables.document_items || []) {
    const documentId = ids.documents[String(row.document_id)];
    if (!documentId || !text(row.description)) continue;
    const quantity = toNumber(row.quantity);
    const unitPrice = toNumber(row.unit_price);
    const taxRate = toNumber(row.tax_rate);
    const discountRate = toNumber(row.discount_rate);
    const computed = quantity * unitPrice * (1 - discountRate / 100) * (1 + taxRate / 100);
    positions[documentId] = (positions[documentId] ?? -1) + 1;
    plan.items.push({
      id: uuidv4(),
      document_id: documentId,
      position: positions[documentId],
      description: text(row.description),
      quantity,
      unit_price: unitPrice,
      tax_rate: taxRate,
      discount_rate: discountRate,
      line_total: round2(pick(row, 'amount', 'line_total', 'total') !== null ? toNumber(pick(row, 'amount', 'line_total', 'total')) : computed)
    });
  }

  return plan;
}

async function insertRow(table, row) {
  const columns = Object.keys(row).filter((key) => row[key] !== null && row[key] !== undefined);
  await run(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    columns.map((key) => row[key])
  );
}

/** Stores a plan in one transaction; nothing is written if any row fails. */
async function writeImport(plan) {
  await withTransaction(async () => {
    for (const user of plan.users) {
      if (await get('SELECT id FROM users WHERE username = ?', [user.username])) {
        user.username = `${user.username}-legacy`.slice(0, 50);
        plan.warnings.push(`Username taken; imported as ${user.username}`);
      }
    }
    for (const [table, rows] of [['companies', plan.companies], ['users', plan.users], ['clients', plan.clients],
      ['documents', plan.documents], ['document_items', plan.items]]) {
      for (const row of rows) await insertRow(table, row);
    }
  });
}

module.exports = { planImport, writeImport };
