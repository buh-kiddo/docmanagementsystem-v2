const { test } = require('node:test');
const assert = require('node:assert/strict');
const { renderDocumentHtml } = require('../src/pdf/template');

const company = {
  name: 'Galana <Electricals>',
  address: 'Utawala, Nairobi',
  phone: '+254 700 000000',
  email: 'info@example.co.ke',
  settings: { currency: 'KES', taxPin: 'P051234567X', paymentDetails: 'M-Pesa Paybill 123456', defaultTerms: {} }
};

const baseDocument = {
  document_number: 'INV-181226-001',
  type: 'Invoice',
  currency: 'KES',
  version: 1,
  createdAt: '2026-12-18T09:00:00Z',
  subtotal: 1800,
  tax_amount: 288,
  shipping_amount: 500,
  total_amount: 2588,
  template_fields: { due_date: '2027-01-17', notes: 'Line one\n<script>alert(1)</script>' },
  items: [{ description: 'Chandelier <b>', quantity: 2, unit_price: 1000, discount_rate: 10, tax_rate: 16, line_total: 2088 }]
};

test('user text is escaped', () => {
  const html = renderDocumentHtml({ document: baseDocument, company, client: null });
  assert.ok(!html.includes('<script>alert'));
  assert.ok(html.includes('Chandelier &lt;b&gt;'));
  assert.ok(html.includes('Galana &lt;Electricals&gt;'));
});

test('invoice shows KES amounts, KRA PIN, payment details and due date', () => {
  const html = renderDocumentHtml({ document: baseDocument, company, client: null });
  assert.match(html, /KES 2,588\.00/);
  assert.match(html, /KRA PIN: P051234567X/);
  assert.match(html, /M-Pesa Paybill 123456/);
  assert.match(html, /17 Jan 2027/);
  assert.match(html, /Delivery \/ shipping/);
});

test('delivery notes have no prices but have signature lines', () => {
  const html = renderDocumentHtml({
    document: { ...baseDocument, type: 'Delivery Note', document_number: 'DEL-181226-001', template_fields: {} },
    company,
    client: { name: 'JW Client' }
  });
  assert.ok(!html.includes('Unit price'));
  assert.ok(!html.includes('KES'));
  assert.match(html, /Received by \(name, signature, date\)/);
});

test('receipts show the amount received and payment method', () => {
  const html = renderDocumentHtml({
    document: {
      ...baseDocument,
      type: 'Receipt',
      items: [],
      total_amount: 15000,
      template_fields: { amount_received: 15000, payment_method: 'M-Pesa', payment_reference: 'SLK4H7XYZ' }
    },
    company,
    client: null
  });
  assert.match(html, /Amount received/);
  assert.match(html, /KES 15,000\.00/);
  assert.match(html, /M-Pesa/);
  assert.match(html, /SLK4H7XYZ/);
});

test('approved documents show who prepared and approved them', () => {
  const html = renderDocumentHtml({
    document: { ...baseDocument, type: 'L.P.O', template_fields: {} },
    company,
    client: null,
    signatures: [
      { label: 'Prepared by', name: 'john', date: '2026-12-19T09:00:00Z' },
      { label: 'Approved by', name: 'mary', date: '2026-12-19T10:00:00Z', image: 'data:image/png;base64,AAAA' }
    ]
  });
  assert.match(html, /Prepared by<br>\s*<span class="who">john/);
  assert.match(html, /Approved by<br>\s*<span class="who">mary/);
  assert.ok(!html.includes('Authorised by'), 'the blank line is replaced by the approval');
});
