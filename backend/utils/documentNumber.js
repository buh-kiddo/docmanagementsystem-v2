const { dbHelpers } = require('../database');

const DOCUMENT_TYPES = ['Quotation', 'L.P.O', 'Invoice', 'Receipt', 'Delivery Note'];

const PREFIXES = {
  Quotation: 'QUO',
  'L.P.O': 'LPO',
  Invoice: 'INV',
  Receipt: 'REC',
  'Delivery Note': 'DEL'
};

const TIMEZONE = process.env.APP_TIMEZONE || 'Africa/Nairobi';

// Today's date as DDMMYY in the business's own time zone (not the server's).
const todayDDMMYY = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE, day: '2-digit', month: '2-digit', year: '2-digit'
  }).formatToParts(date);
  const pick = (t) => parts.find((p) => p.type === t).value;
  return `${pick('day')}${pick('month')}${pick('year')}`;
};

// PREFIX-DDMMYY-XXX, e.g. QUO-181226-001. Numbers restart each day and are
// counted per company. Must be called inside a transaction so two documents
// saved at the same moment cannot receive the same number.
const generateDocumentNumber = async (type, companyId) => {
  const prefix = PREFIXES[type] || 'DOC';
  const base = `${prefix}-${todayDDMMYY()}-`;

  const rows = await dbHelpers.all(
    'SELECT document_number FROM documents WHERE company_id = ? AND document_number LIKE ?',
    [companyId, `${base}%`]
  );
  const highest = rows.reduce((max, r) => {
    const n = parseInt(String(r.document_number).slice(base.length), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);

  return `${base}${String(highest + 1).padStart(3, '0')}`;
};

const toNumber = (value) => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
};

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

// Calculate line totals and document totals
const calculateTotals = (items) => {
  let subtotal = 0;
  let totalTax = 0;

  const processedItems = items.map((item, index) => {
    const quantity = toNumber(item.quantity);
    const unitPrice = toNumber(item.unit_price);
    const taxRate = toNumber(item.tax_rate);
    const discountRate = toNumber(item.discount_rate);

    const lineSubtotal = quantity * unitPrice;
    const afterDiscount = lineSubtotal - lineSubtotal * (discountRate / 100);
    const taxAmount = afterDiscount * (taxRate / 100);

    subtotal += afterDiscount;
    totalTax += taxAmount;

    return {
      position: index,
      description: String(item.description || '').trim(),
      quantity,
      unit_price: unitPrice,
      tax_rate: taxRate,
      discount_rate: discountRate,
      line_total: round2(afterDiscount + taxAmount)
    };
  });

  return {
    items: processedItems,
    subtotal: round2(subtotal),
    tax_amount: round2(totalTax),
    total_amount: round2(subtotal + totalTax)
  };
};

module.exports = {
  DOCUMENT_TYPES,
  PREFIXES,
  TIMEZONE,
  todayDDMMYY,
  generateDocumentNumber,
  calculateTotals
};
