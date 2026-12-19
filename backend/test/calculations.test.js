const { test } = require('node:test');
const assert = require('node:assert/strict');
const { calculateTotals, cleanTemplateFields, documentTotals } = require('../src/documents/calculations');

test('line totals apply discount before tax', () => {
  const totals = calculateTotals([{ description: 'Cable', quantity: 2, unit_price: 1000, tax_rate: 16, discount_rate: 10 }]);
  assert.equal(totals.subtotal, 1800);
  assert.equal(totals.tax_amount, 288);
  assert.equal(totals.total_amount, 2088);
  assert.equal(totals.items[0].line_total, 2088);
});

test('shipping is added once and not taxed', () => {
  const totals = calculateTotals([{ description: 'Pump', quantity: 1, unit_price: 500, tax_rate: 16 }], { shipping: 300 });
  assert.equal(totals.shipping_amount, 300);
  assert.equal(totals.total_amount, 500 + 80 + 300);
});

test('blank lines are dropped and amounts are rounded to cents', () => {
  const totals = calculateTotals([
    { description: '  ', quantity: 5, unit_price: 5 },
    { description: 'Bolt', quantity: 3, unit_price: 0.335 }
  ]);
  assert.equal(totals.items.length, 1);
  assert.equal(totals.total_amount, 1.01);
});

test('negative and out-of-range values are refused', () => {
  assert.throws(() => calculateTotals([{ description: 'x', quantity: -1, unit_price: 1 }]), /negative/);
  assert.throws(() => calculateTotals([{ description: 'x', quantity: 1, unit_price: 1, tax_rate: 150 }]), /between 0 and 100/);
});

test('delivery notes keep quantities only', () => {
  const totals = documentTotals('Delivery Note', [{ description: 'Pipes', quantity: 4, unit_price: 99 }], {}, 50);
  assert.equal(totals.items[0].unit_price, 0);
  assert.equal(totals.total_amount, 0);
});

test('a receipt without items totals the amount received', () => {
  const fields = cleanTemplateFields('Receipt', { amount_received: '15,000', payment_method: 'M-Pesa' });
  assert.equal(fields.amount_received, 15000);
  assert.equal(documentTotals('Receipt', [], fields, 0).total_amount, 15000);
});

test('template fields are filtered and validated', () => {
  const fields = cleanTemplateFields('Quotation', { reference: ' R-1 ', unknown: 'x', notes: 'Thanks' });
  assert.deepEqual(fields, { reference: 'R-1', notes: 'Thanks' });
  assert.throws(() => cleanTemplateFields('Quotation', { valid_until: 'soon' }), /not a valid date/);
  assert.throws(() => cleanTemplateFields('Receipt', { amount_received: '10', payment_method: 'Barter' }), /must be one of/);
  assert.throws(() => cleanTemplateFields('Receipt', { payment_method: 'Cash' }), /Amount received is required/);
});

test('documents with prices need at least one line', () => {
  assert.throws(() => documentTotals('Invoice', [], {}, 0), /at least one line item/);
});
