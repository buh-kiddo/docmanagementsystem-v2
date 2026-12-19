const { all } = require('../db');
const { placeholders, round2 } = require('../lib/values');

/**
 * Amount received per invoice number, from receipts that name the invoice in
 * "Payment for invoice no.". Keyed by company id, then invoice number.
 */
async function receivedByInvoice(companyIds) {
  if (companyIds.length === 0) return {};
  const rows = await all(
    `SELECT company_id,
            UPPER(TRIM(json_extract(template_fields, '$.invoice_number'))) AS invoice_number,
            SUM(COALESCE(json_extract(template_fields, '$.amount_received'), total_amount)) AS received
     FROM documents
     WHERE type = 'Receipt' AND company_id IN (${placeholders(companyIds)})
       AND json_extract(template_fields, '$.invoice_number') IS NOT NULL
     GROUP BY company_id, invoice_number`,
    companyIds
  );
  const result = {};
  for (const row of rows) {
    (result[row.company_id] ||= {})[row.invoice_number] = round2(Number(row.received) || 0);
  }
  return result;
}

/** Payment position of an invoice given the amounts received. */
function paymentStatus(invoice, received) {
  const paid = received?.[invoice.company_id]?.[String(invoice.document_number).toUpperCase()] || 0;
  const balance = round2(Math.max(Number(invoice.total_amount) - paid, 0));
  return { paid, balance, status: paid <= 0 ? 'unpaid' : balance > 0 ? 'partly paid' : 'paid' };
}

module.exports = { receivedByInvoice, paymentStatus };
