const { parseJSON } = require('../lib/values');
const { fieldsFor } = require('./types');

const MONEY_FIELDS = [
  ['subtotal', 'Subtotal'],
  ['tax_amount', 'VAT'],
  ['shipping_amount', 'Shipping'],
  ['total_amount', 'Total']
];

const sameValue = (a, b) => String(a ?? '') === String(b ?? '');

const itemKey = (item) => String(item.description || '').trim().toLowerCase();

const itemSummary = (item) => ({
  description: item.description,
  quantity: Number(item.quantity),
  unit_price: Number(item.unit_price),
  line_total: Number(item.line_total)
});

/**
 * Differences between two states of a document. Each state is a documents
 * row (or snapshot of one) with an `items` array and `client_name`.
 * Items are matched by description.
 */
function compareDocuments(before, after) {
  const changes = [];
  const add = (label, from, to) => {
    if (!sameValue(from, to)) changes.push({ label, before: from ?? '', after: to ?? '' });
  };

  add('Title', before.title, after.title);
  add('Client', before.client_name, after.client_name);
  add('Attachment', before.file_name, after.file_name);

  const beforeFields = parseJSON(before.template_fields, {});
  const afterFields = parseJSON(after.template_fields, {});
  for (const field of fieldsFor(after.type)) {
    add(field.label, beforeFields[field.key], afterFields[field.key]);
  }
  for (const [key, label] of MONEY_FIELDS) add(label, Number(before[key]) || 0, Number(after[key]) || 0);

  const beforeItems = new Map((before.items || []).map((i) => [itemKey(i), itemSummary(i)]));
  const afterItems = new Map((after.items || []).map((i) => [itemKey(i), itemSummary(i)]));

  const items = { added: [], removed: [], changed: [] };
  for (const [key, item] of afterItems) {
    const old = beforeItems.get(key);
    if (!old) items.added.push(item);
    else if (old.quantity !== item.quantity || old.unit_price !== item.unit_price || old.line_total !== item.line_total) {
      items.changed.push({ description: item.description, before: old, after: item });
    }
  }
  for (const [key, item] of beforeItems) {
    if (!afterItems.has(key)) items.removed.push(item);
  }

  return { fields: changes, items };
}

module.exports = { compareDocuments };
