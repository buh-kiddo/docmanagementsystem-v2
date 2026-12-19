const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { get, all, run, withTransaction } = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, badRequest, notFound, clientIp } = require('../lib/http');
const { logActivity } = require('../lib/audit');
const { trimmed, toNumber, placeholders } = require('../lib/values');
const { TYPE_NAMES } = require('../documents/types');
const { awaitingUser } = require('../documents/approvals');
const { findDocuments } = require('../documents/repository');

const router = express.Router();
router.use(authenticate, requireRole('manager', 'user'));

const workflowJSON = (workflow, steps) => ({
  id: workflow.id,
  name: workflow.name,
  documentType: workflow.document_type,
  minAmount: Number(workflow.min_amount) || 0,
  active: Boolean(workflow.active),
  steps: steps.map((s) => ({
    position: s.position,
    name: s.name,
    approverRole: s.approver_role,
    approverUserId: s.approver_user_id,
    approverName: s.approver_name || null
  }))
});

async function loadWorkflows(companyId, id = null) {
  const workflows = await all(
    `SELECT * FROM approval_workflows WHERE company_id = ? ${id ? 'AND id = ?' : ''} ORDER BY document_type, min_amount`,
    id ? [companyId, id] : [companyId]
  );
  if (workflows.length === 0) return [];
  const steps = await all(
    `SELECT s.*, u.username AS approver_name FROM approval_workflow_steps s
     LEFT JOIN users u ON s.approver_user_id = u.id
     WHERE s.workflow_id IN (${placeholders(workflows.map((w) => w.id))}) ORDER BY s.position`,
    workflows.map((w) => w.id)
  );
  return workflows.map((w) => workflowJSON(w, steps.filter((s) => s.workflow_id === w.id)));
}

/** Validates a workflow; each step is approved by any manager or by one named person. */
async function readWorkflowForm(body, companyId) {
  const name = trimmed(body.name).slice(0, 100);
  if (!name) throw badRequest('Give the workflow a name');
  if (!TYPE_NAMES.includes(body.documentType)) throw badRequest('Choose a document type');

  const minAmount = toNumber(body.minAmount);
  if (minAmount < 0) throw badRequest('The amount cannot be negative');

  const steps = Array.isArray(body.steps) ? body.steps : [];
  if (steps.length === 0 || steps.length > 10) throw badRequest('A workflow needs between 1 and 10 steps');

  const cleanSteps = [];
  for (const [index, step] of steps.entries()) {
    const approverUserId = trimmed(step.approverUserId) || null;
    if (approverUserId) {
      const approver = await get("SELECT id FROM users WHERE id = ? AND company_id = ? AND status = 'active'", [approverUserId, companyId]);
      if (!approver) throw badRequest(`Step ${index + 1}: choose someone from your company`);
    }
    cleanSteps.push({
      position: index + 1,
      name: trimmed(step.name).slice(0, 100) || `Step ${index + 1}`,
      approverRole: approverUserId ? null : 'manager',
      approverUserId
    });
  }

  return { name, documentType: body.documentType, minAmount, active: body.active !== false, steps: cleanSteps };
}

async function saveSteps(workflowId, steps) {
  await run('DELETE FROM approval_workflow_steps WHERE workflow_id = ?', [workflowId]);
  for (const step of steps) {
    await run(
      'INSERT INTO approval_workflow_steps (id, workflow_id, position, name, approver_role, approver_user_id) VALUES (?, ?, ?, ?, ?, ?)',
      [uuidv4(), workflowId, step.position, step.name, step.approverRole, step.approverUserId]
    );
  }
}

router.get('/pending', asyncHandler(async (req, res) => {
  const ids = await awaitingUser(req.user);
  const docs = ids.length
    ? await findDocuments(`d.id IN (${placeholders(ids)})`, ids, req.user.id)
    : [];
  res.json(docs);
}));

router.get('/workflows', asyncHandler(async (req, res) => {
  res.json(await loadWorkflows(req.user.companyId));
}));

router.post('/workflows', requireRole('manager'), asyncHandler(async (req, res) => {
  const form = await readWorkflowForm(req.body, req.user.companyId);
  const id = uuidv4();
  await withTransaction(async () => {
    await run(
      'INSERT INTO approval_workflows (id, company_id, name, document_type, min_amount, active) VALUES (?, ?, ?, ?, ?, ?)',
      [id, req.user.companyId, form.name, form.documentType, form.minAmount, form.active ? 1 : 0]
    );
    await saveSteps(id, form.steps);
  });
  await logActivity(req.user.id, 'CREATE_WORKFLOW', `Created approval workflow: ${form.name}`, clientIp(req));
  res.status(201).json((await loadWorkflows(req.user.companyId, id))[0]);
}));

router.put('/workflows/:id', requireRole('manager'), asyncHandler(async (req, res) => {
  const existing = await get('SELECT id FROM approval_workflows WHERE id = ? AND company_id = ?', [req.params.id, req.user.companyId]);
  if (!existing) throw notFound('Workflow not found');
  const form = await readWorkflowForm(req.body, req.user.companyId);

  await withTransaction(async () => {
    await run('UPDATE approval_workflows SET name = ?, document_type = ?, min_amount = ?, active = ? WHERE id = ?',
      [form.name, form.documentType, form.minAmount, form.active ? 1 : 0, existing.id]);
    await saveSteps(existing.id, form.steps);
  });
  await logActivity(req.user.id, 'UPDATE_WORKFLOW_SETUP', `Updated approval workflow: ${form.name}`, clientIp(req));
  res.json((await loadWorkflows(req.user.companyId, existing.id))[0]);
}));

router.delete('/workflows/:id', requireRole('manager'), asyncHandler(async (req, res) => {
  const existing = await get('SELECT * FROM approval_workflows WHERE id = ? AND company_id = ?', [req.params.id, req.user.companyId]);
  if (!existing) throw notFound('Workflow not found');
  await withTransaction(async () => {
    await run('DELETE FROM approval_workflow_steps WHERE workflow_id = ?', [existing.id]);
    await run('DELETE FROM approval_workflows WHERE id = ?', [existing.id]);
  });
  await logActivity(req.user.id, 'DELETE_WORKFLOW_SETUP', `Deleted approval workflow: ${existing.name}`, clientIp(req));
  res.json({ message: 'Workflow deleted' });
}));

module.exports = router;
