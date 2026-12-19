const express = require('express');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { get, all, run, withTransaction } = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, badRequest, forbidden, notFound, clientIp } = require('../lib/http');
const { logActivity } = require('../lib/audit');
const { uploadAttachment, removeUpload, logoPath } = require('../lib/uploads');
const { parseJSON, trimmed, isValidDate, isValidEmail, placeholders, toIso } = require('../lib/values');
const { companyJSON } = require('../lib/serializers');
const { DOCUMENT_TYPES, COMMON_FIELDS, getType } = require('../documents/types');
const { cleanTemplateFields, documentTotals } = require('../documents/calculations');
const { nextDocumentNumber } = require('../documents/numbering');
const { findDocuments, findDocumentForViewer, findCompanyDocumentRow } = require('../documents/repository');
const { submitForApproval, decide, cancelOpenRun } = require('../documents/approvals');
const { compareDocuments } = require('../documents/versions');
const { renderDocumentPdf, signatureFor } = require('../pdf/generate');
const { notify } = require('../lib/notifications');
const { sendMail } = require('../lib/mailer');

const LOCKED_STATES = ['approved', 'archived'];
const RELATED_TABLES = ['document_items', 'document_comments', 'document_favorites', 'document_shares',
  'document_versions', 'document_approval_steps', 'document_emails', 'notifications'];

const router = express.Router();
router.use(authenticate, requireRole('manager', 'user'));

const loadCompany = async (companyId) => companyJSON(await get('SELECT * FROM companies WHERE id = ?', [companyId]));

/** Deletes the uploaded attachment when the request fails after multer stored it. */
const withUploadCleanup = (handler) => asyncHandler(async (req, res) => {
  try {
    await handler(req, res);
  } catch (error) {
    if (req.file) removeUpload(req.file.path);
    throw error;
  }
});

/** Reads and validates the document form shared by create and edit. */
async function readDocumentForm(body, typeName, companyId) {
  const title = trimmed(body.title).slice(0, 200);
  if (!title) throw badRequest('Title is required');

  const clientId = trimmed(body.client_id) || null;
  if (clientId && !(await get('SELECT id FROM clients WHERE id = ? AND company_id = ?', [clientId, companyId]))) {
    throw badRequest('Client not found');
  }

  const items = parseJSON(body.items, []);
  if (!Array.isArray(items)) throw badRequest('Items must be a list');
  if (items.length > 200) throw badRequest('A document can have at most 200 line items');

  const tags = parseJSON(body.tags, []);
  const templateFields = cleanTemplateFields(typeName, parseJSON(body.template_fields, {}));
  const totals = documentTotals(typeName, items, templateFields, body.shipping_amount);

  return {
    title,
    description: trimmed(body.description).slice(0, 2000),
    category: trimmed(body.category).slice(0, 50),
    clientId,
    tags: JSON.stringify(Array.isArray(tags) ? tags.map(trimmed).filter(Boolean).slice(0, 20) : []),
    templateFields: JSON.stringify(templateFields),
    totals
  };
}

async function insertItems(documentId, items) {
  for (const item of items) {
    await run(
      `INSERT INTO document_items (id, document_id, position, description, quantity, unit_price,
        tax_rate, discount_rate, line_total) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uuidv4(), documentId, item.position, item.description, item.quantity, item.unit_price,
        item.tax_rate, item.discount_rate, item.line_total]
    );
  }
}

/** Saves the document's current state to its history before it changes. */
async function snapshotVersion(doc) {
  const items = await all('SELECT * FROM document_items WHERE document_id = ? ORDER BY position', [doc.id]);
  await run(
    `INSERT INTO document_versions (id, document_id, version, title, description, file_name, file_path, snapshot, changed_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [uuidv4(), doc.id, doc.version || 1, doc.title, doc.description, doc.file_name, doc.file_path,
      JSON.stringify({ ...doc, items }), doc.updated_by || doc.created_by]
  );
}

router.get('/types', asyncHandler(async (req, res) => {
  const company = await loadCompany(req.user.companyId);
  res.json({
    types: Object.entries(DOCUMENT_TYPES).map(([name, type]) => ({
      name,
      ...type,
      defaultTerms: company?.settings.defaultTerms[name] || type.defaultTerms,
      enabled: company ? company.document_types.includes(name) : true
    })),
    commonFields: COMMON_FIELDS,
    currency: company?.settings.currency
  });
}));

router.get('/', asyncHandler(async (req, res) => {
  res.json(await findDocuments('d.company_id = ?', [req.user.companyId], req.user.id));
}));

router.get('/:id', asyncHandler(async (req, res) => {
  res.json(await findDocumentForViewer(req.params.id, req.user.companyId, req.user.id));
}));

router.post('/', uploadAttachment, withUploadCleanup(async (req, res) => {
  const typeName = req.body.type;
  if (!getType(typeName)) throw badRequest('Unknown document type');

  const company = await loadCompany(req.user.companyId);
  if (!company.document_types.includes(typeName)) throw badRequest(`${typeName} is not enabled for your company`);

  const form = await readDocumentForm(req.body, typeName, req.user.companyId);
  const id = uuidv4();

  const documentNumber = await withTransaction(async () => {
    const number = await nextDocumentNumber(typeName, req.user.companyId);
    await run(
      `INSERT INTO documents (id, title, type, description, document_number, client_id, company_id, created_by,
        file_name, file_path, tags, category, template_fields, currency, subtotal, tax_amount, shipping_amount,
        total_amount, status, workflow)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'draft')`,
      [id, form.title, typeName, form.description, number, form.clientId, req.user.companyId, req.user.id,
        req.file?.originalname || null, req.file?.path || null, form.tags, form.category, form.templateFields,
        company.settings.currency, form.totals.subtotal, form.totals.tax_amount, form.totals.shipping_amount,
        form.totals.total_amount]
    );
    await insertItems(id, form.totals.items);
    return number;
  });

  await logActivity(req.user.id, 'CREATE_DOCUMENT', `Created ${typeName} ${documentNumber}: ${form.title}`, clientIp(req));
  res.status(201).json(await findDocumentForViewer(id, req.user.companyId, req.user.id));
}));

router.put('/:id', uploadAttachment, withUploadCleanup(async (req, res) => {
  const doc = await findCompanyDocumentRow(req.params.id, req.user.companyId);
  if (LOCKED_STATES.includes(doc.workflow)) {
    throw badRequest(`This ${doc.type.toLowerCase()} is ${doc.workflow}. Move it back to draft before editing.`);
  }

  const form = await readDocumentForm(req.body, doc.type, req.user.companyId);
  const removeFile = req.body.remove_file === 'true';

  // Changing a document that is being approved restarts its approval.
  if (doc.workflow === 'pending') await cancelOpenRun(doc.id);

  await withTransaction(async () => {
    await snapshotVersion(doc);
    await run(
      `UPDATE documents SET title = ?, description = ?, client_id = ?, tags = ?, category = ?, template_fields = ?,
        subtotal = ?, tax_amount = ?, shipping_amount = ?, total_amount = ?, file_name = ?, file_path = ?,
        version = ?, workflow = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [form.title, form.description, form.clientId, form.tags, form.category, form.templateFields,
        form.totals.subtotal, form.totals.tax_amount, form.totals.shipping_amount, form.totals.total_amount,
        req.file ? req.file.originalname : removeFile ? null : doc.file_name,
        req.file ? req.file.path : removeFile ? null : doc.file_path,
        (doc.version || 1) + 1, doc.workflow === 'pending' ? 'draft' : doc.workflow, req.user.id, doc.id]
    );
    await run('DELETE FROM document_items WHERE document_id = ?', [doc.id]);
    await insertItems(doc.id, form.totals.items);
  });

  await logActivity(req.user.id, 'UPDATE_DOCUMENT', `Edited ${doc.document_number}`, clientIp(req));
  res.json(await findDocumentForViewer(doc.id, req.user.companyId, req.user.id));
}));

router.delete('/:id', requireRole('manager'), asyncHandler(async (req, res) => {
  const doc = await findCompanyDocumentRow(req.params.id, req.user.companyId);
  const versionFiles = await all('SELECT file_path FROM document_versions WHERE document_id = ?', [doc.id]);

  await withTransaction(async () => {
    for (const table of RELATED_TABLES) {
      await run(`DELETE FROM ${table} WHERE document_id = ?`, [doc.id]);
    }
    await run('UPDATE tasks SET document_id = NULL WHERE document_id = ?', [doc.id]);
    await run('DELETE FROM documents WHERE id = ?', [doc.id]);
  });

  new Set([doc.file_path, ...versionFiles.map((v) => v.file_path)]).forEach(removeUpload);
  await logActivity(req.user.id, 'DELETE_DOCUMENT', `Deleted ${doc.document_number}: ${doc.title}`, clientIp(req));
  res.json({ message: 'Document deleted' });
}));

router.get('/:id/file', asyncHandler(async (req, res) => {
  const doc = await findCompanyDocumentRow(req.params.id, req.user.companyId);
  if (!doc.file_path || !fs.existsSync(doc.file_path)) throw notFound('This document has no attached file');
  res.download(path.resolve(doc.file_path), doc.file_name || path.basename(doc.file_path));
}));

router.get('/:id/pdf', asyncHandler(async (req, res) => {
  const doc = await findDocumentForViewer(req.params.id, req.user.companyId, req.user.id);
  const company = await loadCompany(req.user.companyId);
  const client = doc.client_id
    ? await get('SELECT * FROM clients WHERE id = ? AND company_id = ?', [doc.client_id, req.user.companyId])
    : null;
  const approvedStep = doc.workflow === 'approved' ? [...doc.approval].reverse().find((s) => s.status === 'approved') : null;
  const signatures = [await signatureFor('Prepared by', doc.createdById, doc.createdAt)];
  if (approvedStep) signatures.push(await signatureFor('Approved by', approvedStep.actedById, approvedStep.actedAt));

  const pdf = await renderDocumentPdf({ document: doc, company, client, logoFile: logoPath(company.logo), signatures });
  const filename = String(doc.document_number).replace(/[^A-Za-z0-9-]/g, '');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);
  res.send(Buffer.from(pdf));
}));

router.post('/:id/comments', asyncHandler(async (req, res) => {
  const doc = await findCompanyDocumentRow(req.params.id, req.user.companyId);
  const comment = trimmed(req.body.comment).slice(0, 2000);
  if (!comment) throw badRequest('Comment cannot be empty');

  const id = uuidv4();
  await run('INSERT INTO document_comments (id, document_id, user_id, comment) VALUES (?, ?, ?, ?)',
    [id, doc.id, req.user.id, comment]);
  await notify([doc.created_by, doc.assigned_to], {
    type: 'comment',
    message: `${req.user.username} commented on ${doc.document_number}: ${comment.slice(0, 80)}`,
    documentId: doc.id,
    actorId: req.user.id
  });
  res.status(201).json({
    id, document_id: doc.id, userId: req.user.id, username: req.user.username, text: comment,
    createdAt: new Date().toISOString()
  });
}));

router.post('/:id/favorite', asyncHandler(async (req, res) => {
  const doc = await findCompanyDocumentRow(req.params.id, req.user.companyId);
  const existing = await get('SELECT id FROM document_favorites WHERE document_id = ? AND user_id = ?',
    [doc.id, req.user.id]);
  if (existing) {
    await run('DELETE FROM document_favorites WHERE id = ?', [existing.id]);
  } else {
    await run('INSERT INTO document_favorites (id, document_id, user_id) VALUES (?, ?, ?)', [uuidv4(), doc.id, req.user.id]);
  }
  res.json({ isFavorite: !existing });
}));

router.post('/:id/share', asyncHandler(async (req, res) => {
  const doc = await findCompanyDocumentRow(req.params.id, req.user.companyId);
  const userIds = Array.isArray(req.body.userIds) ? [...new Set(req.body.userIds.map(String))] : [];

  const recipients = userIds.length
    ? await all(`SELECT id, username FROM users WHERE company_id = ? AND id IN (${placeholders(userIds)})`,
      [req.user.companyId, ...userIds])
    : [];
  if (recipients.length !== userIds.length) throw badRequest('Documents can only be shared within your company');

  await withTransaction(async () => {
    await run('DELETE FROM document_shares WHERE document_id = ?', [doc.id]);
    for (const user of recipients) {
      await run('INSERT INTO document_shares (id, document_id, user_id, shared_by) VALUES (?, ?, ?, ?)',
        [uuidv4(), doc.id, user.id, req.user.id]);
    }
  });
  await notify(recipients.map((u) => u.id), {
    type: 'shared',
    message: `${req.user.username} shared ${doc.document_number} "${doc.title}" with you`,
    documentId: doc.id,
    actorId: req.user.id
  });
  const names = recipients.map((u) => u.username).join(', ') || 'nobody';
  await logActivity(req.user.id, 'SHARE_DOCUMENT', `Shared ${doc.document_number} with ${names}`, clientIp(req));
  res.json({ message: 'Sharing updated', sharedWith: recipients });
}));

router.post('/:id/version', uploadAttachment, withUploadCleanup(async (req, res) => {
  const doc = await findCompanyDocumentRow(req.params.id, req.user.companyId);

  await withTransaction(async () => {
    await snapshotVersion(doc);
    await run(
      `UPDATE documents SET version = ?, title = ?, description = ?, file_name = ?, file_path = ?,
        updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [(doc.version || 1) + 1, trimmed(req.body.title) || doc.title,
        req.body.description !== undefined ? trimmed(req.body.description) : doc.description,
        req.file ? req.file.originalname : doc.file_name, req.file ? req.file.path : doc.file_path,
        req.user.id, doc.id]
    );
  });

  await logActivity(req.user.id, 'NEW_VERSION', `Saved version ${(doc.version || 1) + 1} of ${doc.document_number}`, clientIp(req));
  res.json(await findDocumentForViewer(doc.id, req.user.companyId, req.user.id));
}));

router.get('/:id/versions', asyncHandler(async (req, res) => {
  const doc = await findCompanyDocumentRow(req.params.id, req.user.companyId);
  const versions = await all(
    `SELECT v.id, v.version, v.title, v.description, v.file_name, v.created_at, u.username AS changed_by_name
     FROM document_versions v LEFT JOIN users u ON v.changed_by = u.id
     WHERE v.document_id = ? ORDER BY v.version DESC`,
    [doc.id]
  );
  res.json(versions.map((v) => ({ ...v, createdAt: toIso(v.created_at), created_at: undefined })));
}));

/** Compares a saved version with the current document. */
router.get('/:id/versions/:version/compare', asyncHandler(async (req, res) => {
  const doc = await findCompanyDocumentRow(req.params.id, req.user.companyId);
  const saved = await get('SELECT * FROM document_versions WHERE document_id = ? AND version = ?', [doc.id, Number(req.params.version)]);
  if (!saved) throw notFound('Version not found');

  const clientName = async (clientId) => (clientId ? (await get('SELECT name FROM clients WHERE id = ?', [clientId]))?.name : null);
  const before = parseJSON(saved.snapshot, {});
  before.client_name = await clientName(before.client_id);
  const after = {
    ...doc,
    client_name: await clientName(doc.client_id),
    items: await all('SELECT * FROM document_items WHERE document_id = ? ORDER BY position', [doc.id])
  };

  res.json({ from: saved.version, to: doc.version, ...compareDocuments(before, after) });
}));

router.post('/:id/submit', asyncHandler(async (req, res) => {
  const doc = await findCompanyDocumentRow(req.params.id, req.user.companyId);
  await submitForApproval(doc, req.user);
  await logActivity(req.user.id, 'SUBMIT_FOR_APPROVAL', `Sent ${doc.document_number} for approval`, clientIp(req));
  res.json(await findDocumentForViewer(doc.id, req.user.companyId, req.user.id));
}));

router.post('/:id/:decision(approve|reject)', asyncHandler(async (req, res) => {
  const doc = await findCompanyDocumentRow(req.params.id, req.user.companyId);
  const decision = req.params.decision === 'approve' ? 'approved' : 'rejected';
  await decide(doc, req.user, decision, trimmed(req.body.comment).slice(0, 1000));
  await logActivity(req.user.id, decision === 'approved' ? 'APPROVE_STEP' : 'REJECT_DOCUMENT',
    `${decision === 'approved' ? 'Approved a step of' : 'Rejected'} ${doc.document_number}`, clientIp(req));
  res.json(await findDocumentForViewer(doc.id, req.user.companyId, req.user.id));
}));

router.post('/:id/email', asyncHandler(async (req, res) => {
  const doc = await findDocumentForViewer(req.params.id, req.user.companyId, req.user.id);
  const to = trimmed(req.body.to).split(/[,;]\s*/).filter(Boolean);
  const cc = trimmed(req.body.cc).split(/[,;]\s*/).filter(Boolean);
  if (to.length === 0) throw badRequest('Enter at least one email address');
  const invalid = [...to, ...cc].find((address) => !isValidEmail(address));
  if (invalid) throw badRequest(`${invalid} is not a valid email address`);

  const company = await loadCompany(req.user.companyId);
  const subject = trimmed(req.body.subject) || `${getType(doc.type).heading} ${doc.document_number} from ${company.name}`;
  const attachments = [];
  if (req.body.attachPdf !== false) {
    const client = doc.client_id ? await get('SELECT * FROM clients WHERE id = ?', [doc.client_id]) : null;
    const pdf = await renderDocumentPdf({ document: doc, company, client, logoFile: logoPath(company.logo) });
    attachments.push({ filename: `${doc.document_number}.pdf`, content: Buffer.from(pdf), contentType: 'application/pdf' });
  }

  const recipients = [...to, ...cc].join(', ');
  try {
    await sendMail({ to, cc, subject, text: trimmed(req.body.message) || subject, attachments });
  } catch (error) {
    if (error.status) throw error;
    await run('INSERT INTO document_emails (id, document_id, sent_by, recipients, subject, status, error) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [uuidv4(), doc.id, req.user.id, recipients, subject, 'failed', error.message]);
    throw badRequest(`The email could not be sent: ${error.message}`);
  }

  await run('INSERT INTO document_emails (id, document_id, sent_by, recipients, subject, status) VALUES (?, ?, ?, ?, ?, ?)',
    [uuidv4(), doc.id, req.user.id, recipients, subject, 'sent']);
  await logActivity(req.user.id, 'EMAIL_DOCUMENT', `Emailed ${doc.document_number} to ${recipients}`, clientIp(req));
  res.json({ message: `Sent to ${recipients}` });
}));

router.get('/:id/emails', asyncHandler(async (req, res) => {
  const doc = await findCompanyDocumentRow(req.params.id, req.user.companyId);
  const emails = await all(
    `SELECT e.*, u.username AS sent_by_name FROM document_emails e LEFT JOIN users u ON e.sent_by = u.id
     WHERE e.document_id = ? ORDER BY e.created_at DESC`,
    [doc.id]
  );
  res.json(emails.map((e) => ({
    id: e.id, recipients: e.recipients, subject: e.subject, status: e.status, error: e.error,
    sentBy: e.sent_by_name, createdAt: toIso(e.created_at)
  })));
}));

/**
 * Assignment, due date, and the status changes that are not approvals:
 * a manager can reopen a document (back to draft) or archive it.
 */
router.put('/:id/workflow', asyncHandler(async (req, res) => {
  const doc = await findCompanyDocumentRow(req.params.id, req.user.companyId);

  const workflow = req.body.workflow || doc.workflow;
  if (workflow !== doc.workflow) {
    if (!['draft', 'archived'].includes(workflow)) {
      throw badRequest('Use "Send for approval", "Approve" or "Reject" to change the approval status');
    }
    if (req.user.role !== 'manager') throw forbidden('Only a manager can reopen or archive a document');
    if (workflow === 'draft') await cancelOpenRun(doc.id);
  }

  let assignedTo = doc.assigned_to;
  if (req.body.assignedTo !== undefined) {
    assignedTo = req.body.assignedTo || null;
    if (assignedTo && !(await get('SELECT id FROM users WHERE id = ? AND company_id = ?', [assignedTo, req.user.companyId]))) {
      throw badRequest('Documents can only be assigned to people in your company');
    }
  }

  let dueDate = doc.due_date;
  if (req.body.dueDate !== undefined) {
    dueDate = req.body.dueDate || null;
    if (dueDate && !isValidDate(dueDate)) throw badRequest('Due date is not valid');
  }

  await run(
    `UPDATE documents SET workflow = ?, assigned_to = ?, due_date = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [workflow, assignedTo, dueDate, req.user.id, doc.id]
  );
  if (workflow !== doc.workflow) {
    await logActivity(req.user.id, 'UPDATE_WORKFLOW', `${doc.document_number}: ${doc.workflow} → ${workflow}`, clientIp(req));
  }
  res.json(await findDocumentForViewer(doc.id, req.user.companyId, req.user.id));
}));

module.exports = router;
