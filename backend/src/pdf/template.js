const { getType, fieldsFor } = require('../documents/types');
const { timezone } = require('../config');

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const multiline = (value) => escapeHtml(value).replace(/\r?\n/g, '<br>');

function moneyFormatter(currency) {
  const format = new Intl.NumberFormat('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (amount) => `${currency} ${format.format(Number(amount) || 0)}`;
}

const quantityFormat = new Intl.NumberFormat('en-KE', { maximumFractionDigits: 2 });

function formatDate(value) {
  if (!value) return '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
  if (Number.isNaN(date.getTime())) return escapeHtml(value);
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: timezone })
    .format(date);
}

const STYLES = `
  @page { size: A4; margin: 16mm 14mm 18mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 10pt; color: #1f2937; margin: 0; }
  h1 { font-size: 20pt; letter-spacing: 0.04em; margin: 0 0 4px; color: #1e3a8a; text-transform: uppercase; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 14px; border-bottom: 2px solid #1e3a8a; }
  .company { display: flex; gap: 14px; align-items: flex-start; max-width: 60%; }
  .company img { max-height: 70px; max-width: 140px; object-fit: contain; }
  .company-name { font-size: 14pt; font-weight: 700; margin-bottom: 2px; }
  .muted { color: #6b7280; }
  .doc-meta { text-align: right; }
  .doc-meta table { margin-left: auto; border-collapse: collapse; }
  .doc-meta td { padding: 1px 0 1px 12px; }
  .doc-meta td:first-child { color: #6b7280; }
  .parties { display: flex; gap: 24px; margin: 18px 0; }
  .party { flex: 1; }
  .label { font-size: 8pt; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 4px; }
  .details { display: flex; flex-wrap: wrap; gap: 6px 28px; padding: 10px 12px; background: #f3f4f6; border-radius: 4px; margin-bottom: 16px; }
  table.items { width: 100%; border-collapse: collapse; }
  table.items th { background: #1e3a8a; color: #fff; font-weight: 600; padding: 7px 8px; text-align: left; font-size: 9pt; }
  table.items td { padding: 7px 8px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
  table.items tr:nth-child(even) td { background: #f9fafb; }
  table.items .num { text-align: right; white-space: nowrap; }
  .totals { margin: 12px 0 0 auto; width: 46%; border-collapse: collapse; }
  .totals td { padding: 4px 8px; }
  .totals td:last-child { text-align: right; }
  .totals .grand td { font-size: 12pt; font-weight: 700; color: #1e3a8a; border-top: 2px solid #1e3a8a; padding-top: 7px; }
  .amount-box { margin: 18px 0; padding: 14px; border: 2px solid #1e3a8a; border-radius: 4px; display: flex; justify-content: space-between; align-items: center; }
  .amount-box .value { font-size: 16pt; font-weight: 700; color: #1e3a8a; }
  .section { margin-top: 18px; page-break-inside: avoid; }
  .signatures { display: flex; gap: 32px; margin-top: 44px; page-break-inside: avoid; align-items: flex-end; }
  .signature { flex: 1; font-size: 9pt; color: #4b5563; }
  .signature .line { border-top: 1px solid #9ca3af; padding-top: 4px; }
  .signature img { max-height: 48px; max-width: 160px; display: block; margin-bottom: 2px; }
  .signature .who { color: #1f2937; font-weight: 600; }
  .footer { margin-top: 28px; padding-top: 8px; border-top: 1px solid #e5e7eb; font-size: 8pt; color: #9ca3af; text-align: center; }
`;

function partyBlock(label, lines) {
  const content = lines.filter(Boolean).map(escapeHtml).join('<br>');
  return `<div class="party"><div class="label">${escapeHtml(label)}</div>${content || '&mdash;'}</div>`;
}

function itemsTable(items, { pricing }, money) {
  if (items.length === 0) return '';

  if (!pricing) {
    const rows = items.map((item, i) => `
      <tr><td>${i + 1}</td><td>${escapeHtml(item.description)}</td><td class="num">${quantityFormat.format(item.quantity)}</td></tr>`).join('');
    return `<table class="items"><thead><tr><th style="width:6%">#</th><th>Description</th><th class="num" style="width:16%">Quantity</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  const showTax = items.some((i) => i.tax_rate > 0);
  const showDiscount = items.some((i) => i.discount_rate > 0);
  const rows = items.map((item, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${escapeHtml(item.description)}</td>
      <td class="num">${quantityFormat.format(item.quantity)}</td>
      <td class="num">${money(item.unit_price)}</td>
      ${showDiscount ? `<td class="num">${quantityFormat.format(item.discount_rate)}%</td>` : ''}
      ${showTax ? `<td class="num">${quantityFormat.format(item.tax_rate)}%</td>` : ''}
      <td class="num">${money(item.line_total)}</td>
    </tr>`).join('');

  return `
    <table class="items">
      <thead><tr>
        <th style="width:5%">#</th><th>Description</th><th class="num">Qty</th><th class="num">Unit price</th>
        ${showDiscount ? '<th class="num">Disc.</th>' : ''}${showTax ? '<th class="num">VAT</th>' : ''}
        <th class="num">Amount</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function totalsTable(document, money) {
  const rows = [['Subtotal', document.subtotal]];
  if (document.tax_amount > 0) rows.push(['VAT', document.tax_amount]);
  if (document.shipping_amount > 0) rows.push(['Delivery / shipping', document.shipping_amount]);
  const body = rows.map(([label, value]) => `<tr><td>${label}</td><td>${money(value)}</td></tr>`).join('');
  return `<table class="totals">${body}<tr class="grand"><td>Total</td><td>${money(document.total_amount)}</td></tr></table>`;
}

/** Full HTML for a document; every user-supplied value is escaped. */
function signatureBlock(signature) {
  if (typeof signature === 'string') {
    return `<div class="signature"><div class="line">${escapeHtml(signature)}</div></div>`;
  }
  return `<div class="signature">
    ${signature.image ? `<img src="${signature.image}" alt="">` : ''}
    <div class="line">${escapeHtml(signature.label)}<br>
      <span class="who">${escapeHtml(signature.name)}</span>${signature.date ? ` &middot; ${formatDate(signature.date)}` : ''}
    </div>
  </div>`;
}

function renderDocumentHtml({ document, company, client, logoDataUri, signatures: signed = [] }) {
  const type = getType(document.type);
  const fields = document.template_fields || {};
  const money = moneyFormatter(document.currency);
  const shownFieldKeys = new Set(['notes', 'terms', 'amount_received', 'payment_method', 'payment_reference']);

  const detailItems = fieldsFor(document.type)
    .filter((f) => !shownFieldKeys.has(f.key) && fields[f.key])
    .map((f) => `<div><span class="muted">${escapeHtml(f.label)}:</span> ${f.type === 'date' ? formatDate(fields[f.key]) : multiline(fields[f.key])}</div>`);

  const companyLines = [
    company.address,
    [company.phone, company.email].filter(Boolean).join(' · '),
    company.settings.taxPin && `KRA PIN: ${company.settings.taxPin}`
  ];
  const clientLines = client
    ? [client.name, client.address, client.phone, client.email, client.tax_pin && `PIN: ${client.tax_pin}`]
    : ['Walk-in customer'];

  const isReceipt = document.type === 'Receipt';
  const receiptBox = isReceipt ? `
    <div class="amount-box">
      <div>
        <div class="label">Amount received</div>
        <div>${escapeHtml(fields.payment_method || '')}${fields.payment_reference ? ` &middot; Ref ${escapeHtml(fields.payment_reference)}` : ''}</div>
      </div>
      <div class="value">${money(fields.amount_received ?? document.total_amount)}</div>
    </div>` : '';

  const paymentDetails = type.showPaymentDetails && company.settings.paymentDetails
    ? `<div class="section"><div class="label">How to pay</div>${multiline(company.settings.paymentDetails)}</div>` : '';

  // Named signatures (prepared/approved by) come first, then blank lines to sign by hand.
  // An approval signature replaces the blank "Authorised by" line.
  const named = signed.filter((s) => s.name);
  const approved = named.some((s) => s.label === 'Approved by');
  const blocks = [...named, ...type.signatures.filter((label) => !(approved && label === 'Authorised by'))];
  const signatures = blocks.length ? `<div class="signatures">${blocks.map(signatureBlock).join('')}</div>` : '';

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>${escapeHtml(document.document_number)}</title><style>${STYLES}</style></head>
<body>
  <div class="header">
    <div class="company">
      ${logoDataUri ? `<img src="${logoDataUri}" alt="">` : ''}
      <div>
        <div class="company-name">${escapeHtml(company.name)}</div>
        <div class="muted">${companyLines.filter(Boolean).map(escapeHtml).join('<br>')}</div>
      </div>
    </div>
    <div class="doc-meta">
      <h1>${escapeHtml(type.heading)}</h1>
      <table>
        <tr><td>No.</td><td><strong>${escapeHtml(document.document_number)}</strong></td></tr>
        <tr><td>Date</td><td>${formatDate(document.createdAt)}</td></tr>
        ${document.version > 1 ? `<tr><td>Revision</td><td>${document.version}</td></tr>` : ''}
      </table>
    </div>
  </div>

  <div class="parties">
    ${partyBlock(type.parties.from, [company.name])}
    ${partyBlock(type.parties.to, clientLines)}
  </div>

  ${detailItems.length ? `<div class="details">${detailItems.join('')}</div>` : ''}
  ${receiptBox}
  ${itemsTable(document.items, type, money)}
  ${type.pricing && document.items.length ? totalsTable(document, money) : ''}
  ${paymentDetails}
  ${fields.notes ? `<div class="section"><div class="label">Notes</div>${multiline(fields.notes)}</div>` : ''}
  ${fields.terms ? `<div class="section"><div class="label">Terms &amp; conditions</div>${multiline(fields.terms)}</div>` : ''}
  ${signatures}
  <div class="footer">${escapeHtml(company.name)} &middot; ${escapeHtml(document.document_number)}</div>
</body>
</html>`;
}

module.exports = { renderDocumentHtml, escapeHtml };
