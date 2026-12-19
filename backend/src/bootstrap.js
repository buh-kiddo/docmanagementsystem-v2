const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { get, run } = require('./db');
const config = require('./config');

/**
 * Creates the admin account on first start. Without ADMIN_PASSWORD a random
 * password is generated, printed once and written to data/initial-admin-password.txt.
 */
async function ensureAdminAccount() {
  if (await get("SELECT id FROM users WHERE role = 'admin'")) return;

  const { username } = config.admin;
  const password = config.admin.password || crypto.randomBytes(9).toString('base64url');

  await run(
    'INSERT INTO users (id, username, password, role, company_id, status) VALUES (?, ?, ?, ?, NULL, ?)',
    [uuidv4(), username, bcrypt.hashSync(password, 10), 'admin', 'active']
  );

  if (config.admin.password) {
    console.log(`Admin account "${username}" created from ADMIN_PASSWORD.`);
    return;
  }

  const file = path.join(config.dataDir, 'initial-admin-password.txt');
  fs.writeFileSync(
    file,
    `Username: ${username}\nPassword: ${password}\n\nChange this password after logging in, then delete this file.\n`,
    { mode: 0o600 }
  );
  console.log(`\nAdmin account created\n  Username: ${username}\n  Password: ${password}\n  (also saved to ${file})\n`);
}

module.exports = { ensureAdminAccount };
