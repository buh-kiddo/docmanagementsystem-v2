const { toIso, parseJSON } = require('./values');
const { TYPE_NAMES } = require('../documents/types');
const { defaultCurrency } = require('../config');

// Responses carry both the column names and the camelCase names the React
// screens use (created_at and createdAt), so either style works.

const userJSON = (u) => u && ({
  id: u.id,
  username: u.username,
  role: u.role,
  status: u.status,
  email: u.email || '',
  hasSignature: Boolean(u.signature_file),
  company_id: u.company_id,
  companyId: u.company_id,
  company_name: u.company_name,
  created_at: toIso(u.created_at),
  createdAt: toIso(u.created_at)
});

const companySettings = (company) => {
  const settings = parseJSON(company?.settings, {});
  return {
    currency: settings.currency || defaultCurrency,
    taxPin: settings.taxPin || '',
    paymentDetails: settings.paymentDetails || '',
    defaultTerms: settings.defaultTerms || {}
  };
};

const companyJSON = (c) => c && ({
  id: c.id,
  name: c.name,
  address: c.address,
  phone: c.phone,
  email: c.email,
  logo: c.logo,
  document_types: parseJSON(c.document_types, TYPE_NAMES).filter((t) => TYPE_NAMES.includes(t)),
  settings: companySettings(c),
  created_at: toIso(c.created_at),
  createdAt: toIso(c.created_at)
});

const clientJSON = (c) => c && ({
  id: c.id,
  name: c.name,
  email: c.email || '',
  phone: c.phone || '',
  address: c.address || '',
  tax_pin: c.tax_pin || '',
  document_count: c.document_count,
  created_at: toIso(c.created_at),
  createdAt: toIso(c.created_at)
});

const commentJSON = (c) => ({
  id: c.id,
  document_id: c.document_id,
  userId: c.user_id,
  username: c.username,
  text: c.comment,
  createdAt: toIso(c.created_at)
});

const itemJSON = (i) => ({
  id: i.id,
  position: i.position,
  description: i.description,
  quantity: Number(i.quantity),
  unit_price: Number(i.unit_price),
  tax_rate: Number(i.tax_rate),
  discount_rate: Number(i.discount_rate),
  line_total: Number(i.line_total)
});

const documentJSON = (d, extra = {}) => ({
  id: d.id,
  title: d.title,
  type: d.type,
  description: d.description || '',
  document_number: d.document_number,
  workflow: d.workflow,
  category: d.category || '',
  tags: parseJSON(d.tags, []),
  template_fields: parseJSON(d.template_fields, {}),
  version: d.version || 1,
  currency: d.currency || defaultCurrency,
  subtotal: Number(d.subtotal) || 0,
  tax_amount: Number(d.tax_amount) || 0,
  shipping_amount: Number(d.shipping_amount) || 0,
  total_amount: Number(d.total_amount) || 0,
  client_id: d.client_id,
  client_name: d.client_name || null,
  file_name: d.file_name,
  companyId: d.company_id,
  createdById: d.created_by,
  createdBy: d.created_by_name || d.created_by,
  updatedBy: d.updated_by_name || null,
  assignedTo: d.assigned_to,
  assignedToName: d.assigned_to_name || null,
  dueDate: toIso(d.due_date),
  createdAt: toIso(d.created_at),
  updatedAt: toIso(d.updated_at),
  ...extra
});

module.exports = { userJSON, companyJSON, companySettings, clientJSON, commentJSON, itemJSON, documentJSON };
