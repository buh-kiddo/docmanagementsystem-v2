/**
 * Single source of truth for document types. The frontend loads this through
 * GET /api/document-types, so form fields, numbering and the PDF layout agree.
 *
 * Field types: text | textarea | date | number | select
 */

const PAYMENT_METHODS = ['Cash', 'M-Pesa', 'Bank transfer', 'Cheque', 'Card'];

const DOCUMENT_TYPES = {
  Quotation: {
    prefix: 'QUO',
    heading: 'Quotation',
    parties: { from: 'From', to: 'Quotation for' },
    pricing: true,
    shipping: true,
    signatures: [],
    defaultTerms: 'This quotation is valid for 30 days from the date above.',
    fields: [
      { key: 'reference', label: 'Your reference', type: 'text' },
      { key: 'valid_until', label: 'Valid until', type: 'date' }
    ]
  },
  'L.P.O': {
    prefix: 'LPO',
    heading: 'Local Purchase Order',
    parties: { from: 'Ordered by', to: 'Supplier' },
    pricing: true,
    shipping: true,
    signatures: ['Authorised by'],
    defaultTerms: 'Please quote this LPO number on your delivery note and invoice.',
    fields: [
      { key: 'quotation_reference', label: "Supplier's quotation no.", type: 'text' },
      { key: 'delivery_date', label: 'Required delivery date', type: 'date' },
      { key: 'delivery_address', label: 'Deliver to', type: 'textarea' }
    ]
  },
  Invoice: {
    prefix: 'INV',
    heading: 'Invoice',
    parties: { from: 'From', to: 'Bill to' },
    pricing: true,
    shipping: true,
    showPaymentDetails: true,
    signatures: [],
    defaultTerms: 'Payment is due by the date shown above.',
    fields: [
      { key: 'due_date', label: 'Payment due', type: 'date' },
      { key: 'lpo_number', label: "Client's LPO no.", type: 'text' }
    ]
  },
  Receipt: {
    prefix: 'REC',
    heading: 'Receipt',
    parties: { from: 'Received by', to: 'Received from' },
    pricing: true,
    itemsOptional: true,
    shipping: false,
    signatures: ['Received by'],
    defaultTerms: '',
    fields: [
      { key: 'amount_received', label: 'Amount received', type: 'number', required: true },
      { key: 'payment_method', label: 'Payment method', type: 'select', options: PAYMENT_METHODS, required: true },
      { key: 'payment_reference', label: 'Transaction / cheque no.', type: 'text' },
      { key: 'invoice_number', label: 'Payment for invoice no.', type: 'text' }
    ]
  },
  'Delivery Note': {
    prefix: 'DEL',
    heading: 'Delivery Note',
    parties: { from: 'From', to: 'Deliver to' },
    pricing: false,
    shipping: false,
    signatures: ['Delivered by', 'Received by (name, signature, date)'],
    defaultTerms: 'Goods received in good order and condition.',
    fields: [
      { key: 'delivery_date', label: 'Delivery date', type: 'date' },
      { key: 'order_reference', label: 'LPO / invoice no.', type: 'text' },
      { key: 'delivery_address', label: 'Delivery address', type: 'textarea' },
      { key: 'vehicle', label: 'Vehicle / driver', type: 'text' }
    ]
  }
};

/** Free-text fields every document type has. */
const COMMON_FIELDS = [
  { key: 'notes', label: 'Notes', type: 'textarea' },
  { key: 'terms', label: 'Terms & conditions', type: 'textarea' }
];

const TYPE_NAMES = Object.keys(DOCUMENT_TYPES);

const getType = (name) => DOCUMENT_TYPES[name];

const fieldsFor = (name) => [...(DOCUMENT_TYPES[name]?.fields || []), ...COMMON_FIELDS];

module.exports = { DOCUMENT_TYPES, COMMON_FIELDS, TYPE_NAMES, PAYMENT_METHODS, getType, fieldsFor };
