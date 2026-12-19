const { v4: uuidv4 } = require('uuid');
const { run } = require('../db');

async function logActivity(userId, action, details, ip) {
  try {
    await run(
      'INSERT INTO audit_logs (id, user_id, action, details, ip_address) VALUES (?, ?, ?, ?, ?)',
      [uuidv4(), userId || null, action, details, ip || null]
    );
  } catch (error) {
    // Auditing must never break the request that triggered it.
    console.error('Failed to write audit log:', error.message);
  }
}

module.exports = { logActivity };
