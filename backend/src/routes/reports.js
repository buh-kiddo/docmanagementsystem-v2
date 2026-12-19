const express = require('express');
const { get, all } = require('../db');
const { timezone } = require('../config');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, badRequest } = require('../lib/http');
const { receivedByInvoice, paymentStatus } = require('../documents/payments');
const { companyJSON } = require('../lib/serializers');
const { isValidDate, round2, trimmed, parseJSON } = require('../lib/values');

const router = express.Router();
router.use(authenticate, requireRole('manager'));

/** Today in the business's time zone as YYYY-MM-DD. */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());

const monthOf = (iso) => iso.slice(0, 7);

/**
 * Sales summary for a date range (inclusive): invoiced, received, outstanding
 * balances, overdue invoices, monthly totals and the top clients.
 * Dates are compared on the document's creation date.
 */
router.get('/summary', asyncHandler(async (req, res) => {
  const to = trimmed(req.query.to) || today();
  const from = trimmed(req.query.from) || `${to.slice(0, 4)}-01-01`;
  if (!isValidDate(from) || !isValidDate(to) || from > to) throw badRequest('Choose a valid date range');

  const companyId = req.user.companyId;
  const company = companyJSON(await get('SELECT * FROM companies WHERE id = ?', [companyId]));

  const docs = await all(
    `SELECT d.*, c.name AS client_name FROM documents d LEFT JOIN clients c ON d.client_id = c.id
     WHERE d.company_id = ? AND date(d.created_at) BETWEEN ? AND ?`,
    [companyId, from, to]
  );
  const received = await receivedByInvoice([companyId]);

  const byType = {};
  const byStatus = {};
  const months = {};
  const clients = {};
  let invoiced = 0;
  let receivedTotal = 0;
  let outstanding = 0;
  const overdue = [];
  const todayDate = today();

  for (const doc of docs) {
    byType[doc.type] = (byType[doc.type] || 0) + 1;
    byStatus[doc.workflow] = (byStatus[doc.workflow] || 0) + 1;
    const month = monthOf(doc.created_at);
    months[month] ||= { month, invoiced: 0, received: 0 };

    if (doc.type === 'Invoice') {
      const total = Number(doc.total_amount) || 0;
      const payment = paymentStatus(doc, received);
      invoiced += total;
      outstanding += payment.balance;
      months[month].invoiced += total;

      const clientName = doc.client_name || 'Walk-in customers';
      clients[clientName] ||= { client: clientName, invoiced: 0, balance: 0, invoices: 0 };
      clients[clientName].invoiced += total;
      clients[clientName].balance += payment.balance;
      clients[clientName].invoices += 1;

      const dueDate = parseJSON(doc.template_fields, {}).due_date;
      if (payment.balance > 0 && dueDate && dueDate < todayDate) {
        overdue.push({
          id: doc.id,
          documentNumber: doc.document_number,
          client: clientName,
          dueDate,
          total,
          balance: payment.balance
        });
      }
    }

    if (doc.type === 'Receipt') {
      const amount = Number(parseJSON(doc.template_fields, {}).amount_received ?? doc.total_amount) || 0;
      receivedTotal += amount;
      months[month].received += amount;
    }
  }

  const roundMonth = (m) => ({ ...m, invoiced: round2(m.invoiced), received: round2(m.received) });
  const roundClient = (c) => ({ ...c, invoiced: round2(c.invoiced), balance: round2(c.balance) });

  res.json({
    from,
    to,
    currency: company.settings.currency,
    totals: {
      documents: docs.length,
      invoiced: round2(invoiced),
      received: round2(receivedTotal),
      outstanding: round2(outstanding)
    },
    byType,
    byStatus,
    monthly: Object.values(months).sort((a, b) => a.month.localeCompare(b.month)).map(roundMonth),
    topClients: Object.values(clients).sort((a, b) => b.invoiced - a.invoiced).slice(0, 10).map(roundClient),
    overdue: overdue.sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  });
}));

module.exports = router;
