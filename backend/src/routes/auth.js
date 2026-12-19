const express = require('express');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { get, run } = require('../db');
const { jwtSecret, loginLimit } = require('../config');
const { passwordProblem, sessionTimeoutHours } = require('../settings');
const { authenticate } = require('../middleware/auth');
const { asyncHandler, badRequest, clientIp } = require('../lib/http');
const { logActivity } = require('../lib/audit');
const { trimmed, isValidEmail } = require('../lib/values');
const { companyJSON, userJSON } = require('../lib/serializers');
const { uploadSignature, removeUpload, signaturePath } = require('../lib/uploads');

const router = express.Router();

router.post('/login', asyncHandler(async (req, res) => {
  const username = trimmed(req.body.username);
  const password = String(req.body.password || '');
  const ip = clientIp(req);

  // Slow down password guessing: too many failures for this name or address locks it for a while.
  const failures = await get(
    `SELECT SUM(username = ?) AS byName, SUM(ip_address = ?) AS byAddress FROM login_attempts
     WHERE success = 0 AND created_at >= datetime('now', ?)`,
    [username, ip, `-${loginLimit.windowMinutes} minutes`]
  );
  if ((failures.byName || 0) >= loginLimit.perUsername || (failures.byAddress || 0) >= loginLimit.perAddress) {
    return res.status(429).json({ message: `Too many failed attempts. Try again in ${loginLimit.windowMinutes} minutes.` });
  }

  const user = username ? await get('SELECT * FROM users WHERE username = ?', [username]) : null;
  const passwordMatches = Boolean(user) && bcrypt.compareSync(password, user.password);
  const allowed = passwordMatches && user.status === 'active';

  await run('INSERT INTO login_attempts (id, username, ip_address, success) VALUES (?, ?, ?, ?)',
    [uuidv4(), username, ip, allowed ? 1 : 0]);

  if (!passwordMatches) {
    await logActivity(null, 'FAILED_LOGIN', `Failed login attempt for ${username}`, ip);
    return res.status(401).json({ message: 'Invalid credentials' });
  }
  if (!allowed) {
    await logActivity(user.id, 'BLOCKED_LOGIN', 'Login refused: account inactive', ip);
    return res.status(401).json({ message: 'Account is disabled' });
  }

  const sessionId = uuidv4();
  await run('INSERT INTO sessions (id, user_id, username, ip_address) VALUES (?, ?, ?, ?)',
    [sessionId, user.id, user.username, ip]);

  const token = jwt.sign(
    { id: user.id, role: user.role, companyId: user.company_id, sessionId },
    jwtSecret(),
    { expiresIn: `${sessionTimeoutHours()}h` }
  );
  await logActivity(user.id, 'LOGIN', 'Logged in', ip);

  return res.json({
    token,
    user: { id: user.id, username: user.username, role: user.role, companyId: user.company_id }
  });
}));

router.post('/logout', authenticate, asyncHandler(async (req, res) => {
  await run('DELETE FROM sessions WHERE id = ?', [req.user.sessionId]);
  await logActivity(req.user.id, 'LOGOUT', 'Logged out', clientIp(req));
  res.json({ message: 'Logged out' });
}));

router.get('/me', authenticate, asyncHandler(async (req, res) => {
  res.json(userJSON(await get('SELECT * FROM users WHERE id = ?', [req.user.id])));
}));

router.put('/me', authenticate, asyncHandler(async (req, res) => {
  const email = trimmed(req.body.email);
  if (email && !isValidEmail(email)) throw badRequest('Email address is not valid');
  await run('UPDATE users SET email = ? WHERE id = ?', [email, req.user.id]);
  res.json(userJSON(await get('SELECT * FROM users WHERE id = ?', [req.user.id])));
}));

router.get('/me/signature', authenticate, asyncHandler(async (req, res) => {
  const user = await get('SELECT signature_file FROM users WHERE id = ?', [req.user.id]);
  const file = signaturePath(user.signature_file);
  if (!file || !fs.existsSync(file)) return res.status(404).json({ message: 'No signature uploaded' });
  return res.sendFile(file);
}));

router.post('/me/signature', authenticate, uploadSignature, asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest('Choose an image of your signature');
  const user = await get('SELECT signature_file FROM users WHERE id = ?', [req.user.id]);
  await run('UPDATE users SET signature_file = ? WHERE id = ?', [req.file.filename, req.user.id]);
  removeUpload(signaturePath(user.signature_file));
  await logActivity(req.user.id, 'UPDATE_SIGNATURE', 'Uploaded a signature', clientIp(req));
  res.json(userJSON(await get('SELECT * FROM users WHERE id = ?', [req.user.id])));
}));

router.delete('/me/signature', authenticate, asyncHandler(async (req, res) => {
  const user = await get('SELECT signature_file FROM users WHERE id = ?', [req.user.id]);
  await run('UPDATE users SET signature_file = NULL WHERE id = ?', [req.user.id]);
  removeUpload(signaturePath(user.signature_file));
  res.json(userJSON(await get('SELECT * FROM users WHERE id = ?', [req.user.id])));
}));

router.put('/me/password', authenticate, asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await get('SELECT * FROM users WHERE id = ?', [req.user.id]);

  if (!bcrypt.compareSync(String(currentPassword || ''), user.password)) {
    throw badRequest('Current password is incorrect');
  }
  const problem = passwordProblem(newPassword);
  if (problem) throw badRequest(problem);

  await run('UPDATE users SET password = ? WHERE id = ?', [bcrypt.hashSync(newPassword, 10), user.id]);
  await run('DELETE FROM sessions WHERE user_id = ? AND id != ?', [user.id, req.user.sessionId]);
  await logActivity(user.id, 'CHANGE_PASSWORD', 'Changed own password', clientIp(req));
  res.json({ message: 'Password changed' });
}));

router.get('/my-company', authenticate, asyncHandler(async (req, res) => {
  const company = req.user.companyId
    ? await get('SELECT * FROM companies WHERE id = ?', [req.user.companyId])
    : null;
  res.json(companyJSON(company) || null);
}));

module.exports = router;
