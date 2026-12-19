const express = require('express');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { get, all, run, withTransaction } = require('../db');
const { passwordProblem } = require('../settings');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler, badRequest, forbidden, notFound, clientIp } = require('../lib/http');
const { logActivity } = require('../lib/audit');
const { userJSON } = require('../lib/serializers');
const { trimmed, isValidEmail } = require('../lib/values');

const STAFF_ROLES = ['manager', 'user'];
const USERNAME_PATTERN = /^[A-Za-z0-9._@-]{3,50}$/;

const router = express.Router();
router.use(authenticate);

const findStaff = async (id) => {
  const user = await get("SELECT * FROM users WHERE id = ? AND role != 'admin'", [id]);
  if (!user) throw notFound('User not found');
  return user;
};

/** Managers may only manage regular users of their own company. */
function assertCanManage(actor, target) {
  if (actor.role === 'admin') return;
  if (target.company_id !== actor.companyId || target.role !== 'user') {
    throw forbidden('Managers can only manage regular users in their own company');
  }
}

async function assertUsernameAvailable(username, exceptId = null) {
  if (!USERNAME_PATTERN.test(username)) {
    throw badRequest('Username must be 3-50 characters: letters, numbers and . _ @ -');
  }
  const taken = await get('SELECT id FROM users WHERE username = ? AND id IS NOT ?', [username, exceptId]);
  if (taken) throw badRequest('Username already exists');
}

function readEmail(value) {
  const email = trimmed(value);
  if (email && !isValidEmail(email)) throw badRequest('Email address is not valid');
  return email;
}

async function assertCompanyExists(companyId) {
  if (!companyId || !(await get('SELECT id FROM companies WHERE id = ?', [companyId]))) {
    throw badRequest('Choose a valid company');
  }
}

router.get('/', asyncHandler(async (req, res) => {
  const scoped = req.user.role !== 'admin';
  const users = await all(
    `SELECT u.*, c.name AS company_name FROM users u
     LEFT JOIN companies c ON u.company_id = c.id
     WHERE u.role != 'admin' ${scoped ? 'AND u.company_id = ?' : ''}
     ORDER BY u.created_at DESC`,
    scoped ? [req.user.companyId] : []
  );
  res.json(users.map(userJSON));
}));

router.post('/', requireRole('admin', 'manager'), asyncHandler(async (req, res) => {
  const username = trimmed(req.body.username);
  const isManager = req.user.role === 'manager';
  const role = isManager ? 'user' : req.body.role || 'user';
  const companyId = isManager ? req.user.companyId : req.body.companyId || req.body.company_id;

  await assertUsernameAvailable(username);
  const problem = passwordProblem(req.body.password);
  if (problem) throw badRequest(problem);
  if (!STAFF_ROLES.includes(role)) throw badRequest('Role must be manager or user');
  await assertCompanyExists(companyId);
  const email = readEmail(req.body.email);

  const id = uuidv4();
  await run(
    'INSERT INTO users (id, username, password, role, company_id, status, email) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, username, bcrypt.hashSync(req.body.password, 10), role, companyId, 'active', email]
  );
  await logActivity(req.user.id, 'CREATE_USER', `Created ${role}: ${username}`, clientIp(req));
  res.status(201).json(userJSON(await get('SELECT * FROM users WHERE id = ?', [id])));
}));

router.put('/:id', requireRole('admin', 'manager'), asyncHandler(async (req, res) => {
  const user = await findStaff(req.params.id);
  assertCanManage(req.user, user);

  const username = req.body.username !== undefined ? trimmed(req.body.username) : user.username;
  await assertUsernameAvailable(username, user.id);

  const status = req.body.status || user.status;
  if (!['active', 'inactive'].includes(status)) throw badRequest('Status must be active or inactive');

  let { role, company_id: companyId } = user;
  if (req.user.role === 'admin') {
    role = req.body.role || role;
    companyId = req.body.companyId || req.body.company_id || companyId;
    if (!STAFF_ROLES.includes(role)) throw badRequest('Role must be manager or user');
    await assertCompanyExists(companyId);
  }

  const email = req.body.email !== undefined ? readEmail(req.body.email) : user.email;
  await run('UPDATE users SET username = ?, role = ?, company_id = ?, status = ?, email = ? WHERE id = ?',
    [username, role, companyId, status, email, user.id]);
  if (status === 'inactive') await run('DELETE FROM sessions WHERE user_id = ?', [user.id]);

  await logActivity(req.user.id, 'UPDATE_USER', `Updated user: ${username}`, clientIp(req));
  res.json(userJSON(await get('SELECT * FROM users WHERE id = ?', [user.id])));
}));

router.put('/:id/reset-password', requireRole('admin', 'manager'), asyncHandler(async (req, res) => {
  const user = await findStaff(req.params.id);
  assertCanManage(req.user, user);
  const problem = passwordProblem(req.body.newPassword);
  if (problem) throw badRequest(problem);

  await run('UPDATE users SET password = ? WHERE id = ?', [bcrypt.hashSync(req.body.newPassword, 10), user.id]);
  await run('DELETE FROM sessions WHERE user_id = ?', [user.id]);
  await logActivity(req.user.id, 'RESET_PASSWORD', `Reset password for ${user.username}`, clientIp(req));
  res.json({ message: 'Password reset' });
}));

router.put('/:id/toggle-status', requireRole('admin', 'manager'), asyncHandler(async (req, res) => {
  const user = await findStaff(req.params.id);
  assertCanManage(req.user, user);

  const status = user.status === 'active' ? 'inactive' : 'active';
  await run('UPDATE users SET status = ? WHERE id = ?', [status, user.id]);
  if (status === 'inactive') await run('DELETE FROM sessions WHERE user_id = ?', [user.id]);

  await logActivity(req.user.id, 'UPDATE_USER', `Set ${user.username} to ${status}`, clientIp(req));
  res.json(userJSON(await get('SELECT * FROM users WHERE id = ?', [user.id])));
}));

router.delete('/:id', requireRole('admin'), asyncHandler(async (req, res) => {
  const user = await findStaff(req.params.id);
  const { docs } = await get('SELECT COUNT(*) AS docs FROM documents WHERE created_by = ?', [user.id]);
  if (docs > 0) {
    throw badRequest(`${user.username} created ${docs} document(s). Deactivate the account instead so they keep their author.`);
  }

  await withTransaction(async () => {
    await run('DELETE FROM sessions WHERE user_id = ?', [user.id]);
    await run('DELETE FROM document_favorites WHERE user_id = ?', [user.id]);
    await run('DELETE FROM document_shares WHERE user_id = ?', [user.id]);
    await run('UPDATE documents SET assigned_to = NULL WHERE assigned_to = ?', [user.id]);
    await run('DELETE FROM users WHERE id = ?', [user.id]);
  });
  await logActivity(req.user.id, 'DELETE_USER', `Deleted user: ${user.username}`, clientIp(req));
  res.json({ message: 'User deleted' });
}));

module.exports = router;
