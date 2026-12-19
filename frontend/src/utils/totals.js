// Mirrors backend/src/documents/calculations.js for the live preview in the form.
// The server recalculates everything; these numbers are for display only.

const num = (value) => {
  const n = parseFloat(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};

export function lineTotal(item) {
  const net = num(item.quantity) * num(item.unit_price) * (1 - num(item.discount_rate) / 100);
  return net * (1 + num(item.tax_rate) / 100);
}

export function documentTotals(items, shipping = 0) {
  let subtotal = 0;
  let tax = 0;
  items
    .filter((item) => String(item.description || '').trim())
    .forEach((item) => {
      const net = num(item.quantity) * num(item.unit_price) * (1 - num(item.discount_rate) / 100);
      subtotal += net;
      tax += net * (num(item.tax_rate) / 100);
    });
  const shippingAmount = Math.max(num(shipping), 0);
  return { subtotal, tax, shipping: shippingAmount, total: subtotal + tax + shippingAmount };
}
