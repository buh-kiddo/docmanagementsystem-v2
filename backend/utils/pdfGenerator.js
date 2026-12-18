const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');

// Everything typed by users goes through esc() before it is placed in the
// HTML, so text like "<script>" prints as text instead of running.
const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const escMultiline = (value) => esc(value).replace(/\n/g, '<br>');

const parseJSON = (value, fallback) => {
  if (value && typeof value === 'object') return value;
  try { return JSON.parse(value || ''); } catch (_) { return fallback; }
};

const generateDocumentPDF = async (document, items, client, company) => {
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    // Block all network access: the PDF is built only from our own HTML.
    await page.setRequestInterception(true);
    page.on('request', (req) => (req.url().startsWith('data:') ? req.continue() : req.abort()));

    const html = generateHTMLTemplate(document, items, client, company);
    await page.setContent(html, { waitUntil: 'load' });

    return await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '20px', right: '20px', bottom: '20px', left: '20px' }
    });
  } finally {
    await browser.close();
  }
};

const generateHTMLTemplate = (document, items, client, company) => {
  const templateFields = parseJSON(document.template_fields, {});
  
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: Arial, sans-serif; margin: 0; padding: 20px; color: #333; }
    .header { display: flex; justify-content: space-between; margin-bottom: 30px; border-bottom: 2px solid #007bff; padding-bottom: 20px; }
    .company-info { flex: 1; }
    .company-name { font-size: 24px; font-weight: bold; color: #007bff; margin-bottom: 5px; }
    .document-info { text-align: right; }
    .document-title { font-size: 28px; font-weight: bold; color: #007bff; margin-bottom: 10px; }
    .document-number { font-size: 16px; color: #666; }
    .parties { display: flex; justify-content: space-between; margin: 30px 0; }
    .party { flex: 1; margin-right: 20px; }
    .party:last-child { margin-right: 0; }
    .party-title { font-weight: bold; color: #007bff; margin-bottom: 10px; border-bottom: 1px solid #ddd; padding-bottom: 5px; }
    .items-table { width: 100%; border-collapse: collapse; margin: 30px 0; }
    .items-table th, .items-table td { border: 1px solid #ddd; padding: 12px; text-align: left; }
    .items-table th { background-color: #007bff; color: white; font-weight: bold; }
    .items-table tr:nth-child(even) { background-color: #f9f9f9; }
    .totals { margin-top: 20px; text-align: right; }
    .totals table { margin-left: auto; border-collapse: collapse; }
    .totals td { padding: 8px 15px; border: none; }
    .total-row { font-weight: bold; font-size: 18px; color: #007bff; border-top: 2px solid #007bff; }
    .footer { margin-top: 40px; padding-top: 20px; border-top: 1px solid #ddd; font-size: 12px; color: #666; }
    .terms { margin-top: 30px; }
    .terms-title { font-weight: bold; color: #007bff; margin-bottom: 10px; }
  </style>
</head>
<body>
  <div class="header">
    <div class="company-info">
      <div class="company-name">${esc(company?.name || 'Your Company')}</div>
      <div>${esc(company?.address)}</div>
      <div>${esc(company?.phone)} | ${esc(company?.email)}</div>
    </div>
    <div class="document-info">
      <div class="document-title">${esc(String(document.type).toUpperCase())}</div>
      <div class="document-number">#${esc(document.document_number)}</div>
      <div>Date: ${new Date(document.created_at).toLocaleDateString()}</div>
    </div>
  </div>

  <div class="parties">
    <div class="party">
      <div class="party-title">${getPartyTitle(document.type, 'from')}</div>
      <div>${esc(templateFields.from || company?.name || 'Your Company')}</div>
    </div>
    <div class="party">
      <div class="party-title">${getPartyTitle(document.type, 'to')}</div>
      <div>${client ? [client.name, client.email, client.phone, client.address].filter(Boolean).map(esc).join('<br>') : esc(templateFields.billTo || templateFields.deliverTo || 'Walk-in Client')}</div>
    </div>
  </div>

  ${generateDocumentDetails(document.type, templateFields)}

  ${items.length > 0 ? generateItemsTable(items) : ''}

  ${items.length > 0 ? generateTotals(document) : ''}

  ${generateFooter(document.type, templateFields)}
</body>
</html>`;
};

const getPartyTitle = (docType, party) => {
  const titles = {
    'Quotation': { from: 'From', to: 'To' },
    'Invoice': { from: 'From', to: 'Bill To' },
    'Receipt': { from: 'Received By', to: 'Received From' },
    'L.P.O': { from: 'Ordered By', to: 'Supplier' },
    'Delivery Note': { from: 'From', to: 'Deliver To' }
  };
  return titles[docType]?.[party] || party;
};

const generateDocumentDetails = (docType, fields) => {
  const details = [];
  
  Object.entries(fields).forEach(([key, value]) => {
    if (value && !['from', 'billTo', 'deliverTo', 'items', 'terms', 'notes'].includes(key)) {
      const label = key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());
      details.push(`<strong>${esc(label)}:</strong> ${esc(value)}`);
    }
  });
  
  if (details.length === 0) return '';
  
  return `
    <div style="margin: 20px 0; padding: 15px; background-color: #f8f9fa; border-left: 4px solid #007bff;">
      ${details.join('<br>')}
    </div>
  `;
};

const generateItemsTable = (items) => {
  if (!items || items.length === 0) return '';
  
  const rows = items.map(item => `
    <tr>
      <td>${esc(item.description)}</td>
      <td style="text-align: center;">${esc(item.quantity)}</td>
      <td style="text-align: right;">$${parseFloat(item.unit_price).toFixed(2)}</td>
      <td style="text-align: center;">${esc(item.tax_rate || 0)}%</td>
      <td style="text-align: center;">${esc(item.discount_rate || 0)}%</td>
      <td style="text-align: right;">$${parseFloat(item.line_total).toFixed(2)}</td>
    </tr>
  `).join('');
  
  return `
    <table class="items-table">
      <thead>
        <tr>
          <th>Description</th>
          <th>Qty</th>
          <th>Unit Price</th>
          <th>Tax %</th>
          <th>Disc %</th>
          <th>Total</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  `;
};

const generateTotals = (document) => {
  const subtotal = parseFloat(document.total_amount) - parseFloat(document.tax_amount);
  
  return `
    <div class="totals">
      <table>
        <tr><td>Subtotal:</td><td>$${subtotal.toFixed(2)}</td></tr>
        <tr><td>Tax:</td><td>$${parseFloat(document.tax_amount).toFixed(2)}</td></tr>
        <tr class="total-row"><td>Total:</td><td>$${parseFloat(document.total_amount).toFixed(2)}</td></tr>
      </table>
    </div>
  `;
};

const generateFooter = (docType, fields) => {
  let footer = '';
  
  if (fields.terms) {
    footer += `
      <div class="terms">
        <div class="terms-title">Terms & Conditions</div>
        <div>${escMultiline(fields.terms)}</div>
      </div>
    `;
  }
  
  if (fields.notes) {
    footer += `
      <div class="terms">
        <div class="terms-title">Notes</div>
        <div>${escMultiline(fields.notes)}</div>
      </div>
    `;
  }
  
  footer += `
    <div class="footer">
      <div>Generated on ${new Date().toLocaleString()}</div>
      <div>This is a computer-generated document.</div>
    </div>
  `;
  
  return footer;
};

module.exports = { generateDocumentPDF };