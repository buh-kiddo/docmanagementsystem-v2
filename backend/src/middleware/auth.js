const jwt = require('jsonwebtoken');
const { get, run } = require('../db');
const { jwtSecret } = require('../config');
const { settings, sessionTimeoutHours } = require('../settings');
const { asyncHandler } = require('../lib/http');
const { toIso } = require('../lib/values');

const ACTIVITY_WRITE_INTERVAL_MS = 60 * 1000;

const expired = (res, message = 'Your session has expired. Please log in again.') =>
  res.status(401).json({ message });

/**
 * Accepts a request only with a valid token whose session still exists
 * (logout, password changes and admins can end sessions) and whose
 * account is still active.
 */
const authenticate = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return res.status(401).json({ message: 'Please log in' });

  let token;
  try {
    token = jwt.verify(header.slice(7), jwtSecret());
  } catch {
    return expired(res);
  }

  const session = await get('SELECT * FROM sessions WHERE id = ?', [token.sessionId]);
  const idleMs = session ? Date.now() - new Date(toIso(session.last_activity)).getTime() : Infinity;
  if (idleMs > sessionTimeoutHours() * 3600 * 1000) {
    if (session) await run('DELETE FROM sessions WHERE id = ?', [session.id]);
    return expired(res);
  }

  const user = await get('SELECT id, username, role, company_id, status FROM users WHERE id = ?', [token.id]);
  if (!user || user.status !== 'active') {
    await run('DELETE FROM sessions WHERE id = ?', [session.id]);
    return expired(res, 'Your account is not active');
  }

  if (settings().maintenanceMode && user.role !== 'admin') {
    return res.status(503).json({ message: 'The system is under maintenance. Please try again later.' });
  }

  if (idleMs > ACTIVITY_WRITE_INTERVAL_MS) {
    await run('UPDATE sessions SET last_activity = CURRENT_TIMESTAMP WHERE id = ?', [session.id]);
  }

  req.user = {
    id: user.id,
    username: user.username,
    role: user.role,
    companyId: user.company_id,
    sessionId: session.id
  };
  return next();
});

const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) return res.status(403).json({ message: 'Insufficient permissions' });
  return next();
};

module.exports = { authenticate, requireRole };
