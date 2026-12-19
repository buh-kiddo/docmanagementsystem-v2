const { get, all } = require('../db');
const { notFound } = require('../lib/http');
const { placeholders, toIso } = require('../lib/values');
const { documentJSON, commentJSON, itemJSON } = require('../lib/serializers');
const { latestRuns } = require('./approvals');
const { receivedByInvoice, paymentStatus } = require('./payments');

const approvalJSON = (runSteps) => runSteps && runSteps.steps.map((s) => ({
  id: s.id,
  position: s.position,
  name: s.name,
  approverRole: s.approver_role,
  approverUserId: s.approver_user_id,
  approverName: s.approver_name,
  status: s.status,
  actedBy: s.acted_by_name,
  actedById: s.acted_by,
  actedAt: toIso(s.acted_at),
  comment: s.comment
}));

const DOCUMENT_SELECT = `
  SELECT d.*, c.name AS client_name,
         creator.username AS created_by_name,
         editor.username AS updated_by_name,
         assignee.username AS assigned_to_name
  FROM documents d
  LEFT JOIN clients c ON d.client_id = c.id
  LEFT JOIN users creator ON d.created_by = creator.id
  LEFT JOIN users editor ON d.updated_by = editor.id
  LEFT JOIN users assignee ON d.assigned_to = assignee.id`;

const groupBy = (rows, key) => rows.reduce((groups, row) => {
  (groups[row[key]] ||= []).push(row);
  return groups;
}, {});

/**
 * Documents matching `where`, each with its items, comments, shares and the
 * viewer's favourite flag. Related rows are fetched in one query per table.
 */
async function findDocuments(where, params, viewerId) {
  const docs = await all(`${DOCUMENT_SELECT} WHERE ${where} ORDER BY d.created_at DESC`, params);
  if (docs.length === 0) return [];

  const ids = docs.map((d) => d.id);
  const inIds = placeholders(ids);

  const invoiceCompanies = [...new Set(docs.filter((d) => d.type === 'Invoice').map((d) => d.company_id))];
  const [items, comments, favorites, shares, runs, received] = await Promise.all([
    all(`SELECT * FROM document_items WHERE document_id IN (${inIds}) ORDER BY position, created_at`, ids),
    all(`SELECT dc.*, u.username FROM document_comments dc
         LEFT JOIN users u ON dc.user_id = u.id
         WHERE dc.document_id IN (${inIds}) ORDER BY dc.created_at DESC`, ids),
    all(`SELECT document_id FROM document_favorites WHERE user_id = ? AND document_id IN (${inIds})`, [viewerId, ...ids]),
    all(`SELECT ds.document_id, ds.user_id, u.username FROM document_shares ds
         LEFT JOIN users u ON ds.user_id = u.id
         WHERE ds.document_id IN (${inIds})`, ids),
    latestRuns(ids),
    receivedByInvoice(invoiceCompanies)
  ]);

  const itemsByDoc = groupBy(items, 'document_id');
  const commentsByDoc = groupBy(comments, 'document_id');
  const sharesByDoc = groupBy(shares, 'document_id');
  const favoriteIds = new Set(favorites.map((f) => f.document_id));

  return docs.map((d) => documentJSON(d, {
    items: (itemsByDoc[d.id] || []).map(itemJSON),
    comments: (commentsByDoc[d.id] || []).map(commentJSON),
    sharedWith: (sharesByDoc[d.id] || []).map((s) => ({ id: s.user_id, username: s.username })),
    isFavorite: favoriteIds.has(d.id),
    favorites: favoriteIds.has(d.id) ? [viewerId] : [],
    approval: approvalJSON(runs[d.id]) || [],
    payment: d.type === 'Invoice' ? paymentStatus(d, received) : null
  }));
}

async function findDocumentForViewer(id, companyId, viewerId) {
  const [doc] = await findDocuments('d.id = ? AND d.company_id = ?', [id, companyId], viewerId);
  if (!doc) throw notFound('Document not found');
  return doc;
}

/** Raw row, scoped to the company. Used before changing a document. */
async function findCompanyDocumentRow(id, companyId) {
  const doc = await get('SELECT * FROM documents WHERE id = ? AND company_id = ?', [id, companyId]);
  if (!doc) throw notFound('Document not found');
  return doc;
}

module.exports = { findDocuments, findDocumentForViewer, findCompanyDocumentRow };
