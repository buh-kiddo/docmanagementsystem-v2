const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { get, all, run } = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, badRequest, forbidden, notFound, clientIp } = require('../lib/http');
const { logActivity } = require('../lib/audit');
const { notify } = require('../lib/notifications');
const { trimmed, isValidDate, toIso } = require('../lib/values');

const STATUSES = ['open', 'in_progress', 'done'];
const PRIORITIES = ['low', 'normal', 'high'];

const router = express.Router();
router.use(authenticate, requireRole('manager', 'user'));

const TASK_SELECT = `
  SELECT t.*, assignee.username AS assigned_to_name, creator.username AS created_by_name,
         d.document_number, d.title AS document_title
  FROM tasks t
  LEFT JOIN users assignee ON t.assigned_to = assignee.id
  LEFT JOIN users creator ON t.created_by = creator.id
  LEFT JOIN documents d ON t.document_id = d.id`;

const taskJSON = (t) => ({
  id: t.id,
  title: t.title,
  description: t.description || '',
  status: t.status,
  priority: t.priority,
  dueDate: t.due_date || null,
  assignedTo: t.assigned_to,
  assignedToName: t.assigned_to_name,
  createdBy: t.created_by,
  createdByName: t.created_by_name,
  documentId: t.document_id,
  documentNumber: t.document_number || null,
  documentTitle: t.document_title || null,
  completedAt: toIso(t.completed_at),
  createdAt: toIso(t.created_at),
  updatedAt: toIso(t.updated_at)
});

async function findTask(id, companyId) {
  const task = await get(`${TASK_SELECT} WHERE t.id = ? AND t.company_id = ?`, [id, companyId]);
  if (!task) throw notFound('Task not found');
  return task;
}

async function readTaskForm(body, companyId, existing = {}) {
  const pick = (key, fallback) => (body[key] !== undefined ? body[key] : fallback);

  const title = trimmed(pick('title', existing.title)).slice(0, 200);
  if (!title) throw badRequest('Give the task a title');

  const status = pick('status', existing.status || 'open');
  if (!STATUSES.includes(status)) throw badRequest(`Status must be one of: ${STATUSES.join(', ')}`);
  const priority = pick('priority', existing.priority || 'normal');
  if (!PRIORITIES.includes(priority)) throw badRequest(`Priority must be one of: ${PRIORITIES.join(', ')}`);

  const dueDate = trimmed(pick('dueDate', existing.due_date)) || null;
  if (dueDate && !isValidDate(dueDate)) throw badRequest('Due date is not valid');

  const assignedTo = trimmed(pick('assignedTo', existing.assigned_to)) || null;
  if (assignedTo && !(await get("SELECT id FROM users WHERE id = ? AND company_id = ? AND status = 'active'", [assignedTo, companyId]))) {
    throw badRequest('Tasks can only be assigned to active people in your company');
  }
  const documentId = trimmed(pick('documentId', existing.document_id)) || null;
  if (documentId && !(await get('SELECT id FROM documents WHERE id = ? AND company_id = ?', [documentId, companyId]))) {
    throw badRequest('Linked document not found');
  }

  return {
    title,
    description: trimmed(pick('description', existing.description)).slice(0, 4000),
    status,
    priority,
    dueDate,
    assignedTo,
    documentId
  };
}

router.get('/', asyncHandler(async (req, res) => {
  const filters = ['t.company_id = ?'];
  const params = [req.user.companyId];
  if (req.query.scope === 'mine') {
    filters.push('(t.assigned_to = ? OR t.created_by = ?)');
    params.push(req.user.id, req.user.id);
  }
  if (STATUSES.includes(req.query.status)) {
    filters.push('t.status = ?');
    params.push(req.query.status);
  }
  if (req.query.documentId) {
    filters.push('t.document_id = ?');
    params.push(req.query.documentId);
  }

  const tasks = await all(
    `${TASK_SELECT} WHERE ${filters.join(' AND ')}
     ORDER BY CASE t.status WHEN 'done' THEN 1 ELSE 0 END, t.due_date IS NULL, t.due_date, t.created_at DESC`,
    params
  );
  res.json(tasks.map(taskJSON));
}));

router.post('/', asyncHandler(async (req, res) => {
  const task = await readTaskForm(req.body, req.user.companyId);
  const id = uuidv4();
  await run(
    `INSERT INTO tasks (id, company_id, document_id, title, description, assigned_to, created_by, due_date, priority, status, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${task.status === 'done' ? 'CURRENT_TIMESTAMP' : 'NULL'})`,
    [id, req.user.companyId, task.documentId, task.title, task.description, task.assignedTo, req.user.id,
      task.dueDate, task.priority, task.status]
  );

  await notify([task.assignedTo], {
    type: 'task_assigned', message: `${req.user.username} assigned you a task: ${task.title}`, taskId: id, actorId: req.user.id
  });
  await logActivity(req.user.id, 'CREATE_TASK', `Created task: ${task.title}`, clientIp(req));
  res.status(201).json(taskJSON(await findTask(id, req.user.companyId)));
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const existing = await findTask(req.params.id, req.user.companyId);
  const task = await readTaskForm(req.body, req.user.companyId, existing);

  await run(
    `UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, due_date = ?, assigned_to = ?, document_id = ?,
       completed_at = CASE WHEN ? = 'done' THEN COALESCE(completed_at, CURRENT_TIMESTAMP) ELSE NULL END,
       updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [task.title, task.description, task.status, task.priority, task.dueDate, task.assignedTo, task.documentId,
      task.status, existing.id]
  );

  if (task.assignedTo !== existing.assigned_to) {
    await notify([task.assignedTo], {
      type: 'task_assigned', message: `${req.user.username} assigned you a task: ${task.title}`, taskId: existing.id, actorId: req.user.id
    });
  }
  if (task.status === 'done' && existing.status !== 'done') {
    await notify([existing.created_by], {
      type: 'task_done', message: `${req.user.username} completed: ${task.title}`, taskId: existing.id, actorId: req.user.id
    });
  }
  res.json(taskJSON(await findTask(existing.id, req.user.companyId)));
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const task = await findTask(req.params.id, req.user.companyId);
  if (task.created_by !== req.user.id && req.user.role !== 'manager') {
    throw forbidden('Only the person who created a task, or a manager, can delete it');
  }
  await run('DELETE FROM tasks WHERE id = ?', [task.id]);
  await run('DELETE FROM notifications WHERE task_id = ?', [task.id]);
  await logActivity(req.user.id, 'DELETE_TASK', `Deleted task: ${task.title}`, clientIp(req));
  res.json({ message: 'Task deleted' });
}));

module.exports = router;
