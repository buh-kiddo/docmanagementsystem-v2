const { toNumber, round2, trimmed, isValidDate } = require('../lib/values');
const { badRequest } = require('../lib/http');
const { getType, fieldsFor } = require('./types');

/**
 * Line total = qty × price, less the line discount, plus tax on the
 * discounted amount. Shipping is added once and is not taxed.
 * Types without pricing (delivery notes) keep quantities only.
 */
function calculateTotals(rawItems, { pricing = true, shipping = 0 } = {}) {
  let subtotal = 0;
  let taxAmount = 0;

  const items = rawItems
    .filter((item) => trimmed(item.description))
    .map((item, position) => {
      const quantity = toNumber(item.quantity);
      if (quantity < 0) throw badRequest('Quantities cannot be negative');

      if (!pricing) {
        return { position, description: trimmed(item.description), quantity, unit_price: 0, tax_rate: 0, discount_rate: 0, line_total: 0 };
      }

      const unitPrice = toNumber(item.unit_price);
      const taxRate = toNumber(item.tax_rate);
      const discountRate = toNumber(item.discount_rate);
      if (unitPrice < 0) throw badRequest('Prices cannot be negative');
      if (taxRate < 0 || taxRate > 100 || discountRate < 0 || discountRate > 100) {
        throw badRequest('Tax and discount must be between 0 and 100%');
      }

      const net = quantity * unitPrice * (1 - discountRate / 100);
      const tax = net * (taxRate / 100);
      subtotal += net;
      taxAmount += tax;

      return {
        position,
        description: trimmed(item.description),
        quantity,
        unit_price: unitPrice,
        tax_rate: taxRate,
        discount_rate: discountRate,
        line_total: round2(net + tax)
      };
    });

  const shippingAmount = pricing ? round2(Math.max(toNumber(shipping), 0)) : 0;

  return {
    items,
    subtotal: round2(subtotal),
    tax_amount: round2(taxAmount),
    shipping_amount: shippingAmount,
    total_amount: round2(subtotal + taxAmount + shippingAmount)
  };
}

/**
 * Keeps only the fields defined for the type, trims them and checks
 * required fields, dates, numbers and select options.
 */
function cleanTemplateFields(typeName, input = {}) {
  const cleaned = {};

  for (const field of fieldsFor(typeName)) {
    const value = trimmed(input[field.key]);

    if (!value) {
      if (field.required) throw badRequest(`${field.label} is required`);
      continue;
    }
    if (field.type === 'date' && !isValidDate(value)) throw badRequest(`${field.label} is not a valid date`);
    if (field.type === 'number' && !Number.isFinite(Number(value.replace(/,/g, '')))) {
      throw badRequest(`${field.label} must be a number`);
    }
    if (field.type === 'select' && !field.options.includes(value)) {
      throw badRequest(`${field.label} must be one of: ${field.options.join(', ')}`);
    }

    cleaned[field.key] = field.type === 'number' ? round2(toNumber(value)) : value.slice(0, 5000);
  }

  return cleaned;
}

/** Totals for a document of the given type, including the receipt rules. */
function documentTotals(typeName, items, templateFields, shipping) {
  const type = getType(typeName);
  const totals = calculateTotals(items, { pricing: type.pricing, shipping: type.shipping ? shipping : 0 });

  if (!type.itemsOptional && type.pricing && totals.items.length === 0) {
    throw badRequest('Add at least one line item');
  }
  if (!type.pricing && totals.items.length === 0) {
    throw badRequest('Add at least one item being delivered');
  }

  // A receipt without line items is for the amount received.
  if (typeName === 'Receipt' && totals.items.length === 0) {
    const amount = toNumber(templateFields.amount_received);
    if (amount <= 0) throw badRequest('Amount received must be more than zero');
    totals.subtotal = amount;
    totals.total_amount = amount;
  }

  return totals;
}

module.exports = { calculateTotals, cleanTemplateFields, documentTotals };
