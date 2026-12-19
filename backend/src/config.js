const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const loadEnv = require('./lib/loadEnv');

const ROOT = path.join(__dirname, '..');
loadEnv(path.join(ROOT, '.env'));

const resolveFromRoot = (value, fallback) => (value ? path.resolve(ROOT, value) : fallback);

const dbPath = resolveFromRoot(process.env.DB_PATH, path.join(ROOT, 'data', 'dms.db'));
const dataDir = path.dirname(dbPath);
const uploadsDir = resolveFromRoot(process.env.UPLOADS_DIR, path.join(ROOT, 'uploads'));

function ensureDirectories() {
  [dataDir, path.join(dataDir, 'backups'), path.join(uploadsDir, 'logos'), path.join(uploadsDir, 'files'), path.join(uploadsDir, 'signatures')].forEach((dir) => {
    fs.mkdirSync(dir, { recursive: true });
  });
}

let cachedSecret;

/** From JWT_SECRET, or generated once and kept in data/.jwt-secret. */
function jwtSecret() {
  cachedSecret ||= loadJwtSecret();
  return cachedSecret;
}

function loadJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32) return process.env.JWT_SECRET;

  const secretFile = path.join(dataDir, '.jwt-secret');
  if (fs.existsSync(secretFile)) return fs.readFileSync(secretFile, 'utf8').trim();

  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, secret, { mode: 0o600 });
  return secret;
}

const port = process.env.PORT !== undefined && process.env.PORT !== '' ? Number(process.env.PORT) : 5000;

module.exports = {
  port,
  dbPath,
  dataDir,
  uploadsDir,
  logosDir: path.join(uploadsDir, 'logos'),
  filesDir: path.join(uploadsDir, 'files'),
  signaturesDir: path.join(uploadsDir, 'signatures'),
  backupsDir: path.join(dataDir, 'backups'),
  frontendBuildDir: path.join(ROOT, '..', 'frontend', 'build'),
  ensureDirectories,
  jwtSecret,
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  timezone: process.env.APP_TIMEZONE || 'Africa/Nairobi',
  // Behind a reverse proxy (Caddy, Nginx, a hosting platform) set TRUST_PROXY=1
  // so client IPs and HTTPS are detected correctly.
  trustProxy: process.env.TRUST_PROXY ? (Number.isNaN(Number(process.env.TRUST_PROXY)) ? process.env.TRUST_PROXY : Number(process.env.TRUST_PROXY)) : 'loopback',
  // Chrome's sandbox does not work in most containers; the PDF page runs no
  // JavaScript and has no network access, so it is safe to turn it off there.
  chromeArgs: process.env.CHROME_NO_SANDBOX === 'true' ? ['--no-sandbox', '--disable-setuid-sandbox'] : [],
  // Offices often share one internet address, so the per-address limit is higher.
  loginLimit: { perUsername: 10, perAddress: 50, windowMinutes: 15 },
  defaultCurrency: (process.env.DEFAULT_CURRENCY || 'KES').toUpperCase(),
  admin: {
    username: process.env.ADMIN_USERNAME || 'admin',
    password: process.env.ADMIN_PASSWORD || ''
  }
};
