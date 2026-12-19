const { all } = require('../db');
const { timezone } = require('../config');
const { getType } = require('./types');

/** Date as DDMMYY in the business's time zone, not the server's. */
function formatDDMMYY(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    day: '2-digit',
    month: '2-digit',
    year: '2-digit'
  }).formatToParts(date);
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part('day')}${part('month')}${part('year')}`;
}

/**
 * Next number in the PREFIX-DDMMYY-NNN series for this company and day,
 * e.g. QUO-181226-001. Call inside a transaction so concurrent requests
 * cannot both read the same "highest" number.
 */
async function nextDocumentNumber(typeName, companyId, date = new Date()) {
  const base = `${getType(typeName)?.prefix || 'DOC'}-${formatDDMMYY(date)}-`;

  const rows = await all(
    'SELECT document_number FROM documents WHERE company_id = ? AND document_number LIKE ?',
    [companyId, `${base}%`]
  );
  const highest = rows.reduce((max, { document_number: number }) => {
    const n = parseInt(String(number).slice(base.length), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);

  return `${base}${String(highest + 1).padStart(3, '0')}`;
}

module.exports = { formatDDMMYY, nextDocumentNumber };
