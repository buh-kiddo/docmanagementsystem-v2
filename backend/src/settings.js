const { all, run, withTransaction } = require('./db');

const BLOCKED_EXTENSIONS = ['.html', '.htm', '.js', '.mjs', '.svg', '.exe', '.bat', '.cmd', '.sh', '.php'];
const MASK = '********';

const DEFAULTS = Object.freeze({
  appName: 'Document Management System',
  appVersion: '2.0.0',
  maintenanceMode: false,
  maxFileSize: 10,
  allowedFileTypes: ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.jpg', '.jpeg', '.png'],
  sessionTimeout: 24,
  autoBackup: {
    enabled: true,
    intervalHours: 24,
    keep: 14
  },
  passwordPolicy: {
    minLength: 8,
    requireUppercase: false,
    requireNumbers: true,
    requireSpecialChars: false
  },
  emailSettings: {
    smtpHost: '',
    smtpPort: 587,
    smtpUser: '',
    smtpPassword: '',
    fromEmail: '',
    fromName: '',
    notifyByEmail: false
  }
});

const clone = (value) => JSON.parse(JSON.stringify(value));
const clamp = (value, min, max, fallback) => Math.min(Math.max(Number(value) || fallback, min), max);

let current = clone(DEFAULTS);

/** Live system settings. Always read through this so changes apply at once. */
const settings = () => current;

async function loadSettings() {
  current = clone(DEFAULTS);
  const rows = await all('SELECT key, value FROM system_settings');
  for (const { key, value } of rows) {
    if (!(key in DEFAULTS)) continue;
    try {
      current[key] = JSON.parse(value);
    } catch {
      // Ignore a corrupt row and keep the default.
    }
  }
}

/** Validates the incoming values, stores them and makes them current. */
async function updateSettings(incoming = {}) {
  const next = clone(current);

  for (const key of Object.keys(DEFAULTS)) {
    if (key !== 'appVersion' && incoming[key] !== undefined) next[key] = incoming[key];
  }

  if (incoming.emailSettings) {
    next.emailSettings = { ...current.emailSettings, ...incoming.emailSettings };
    if (incoming.emailSettings.smtpPassword === MASK) {
      next.emailSettings.smtpPassword = current.emailSettings.smtpPassword;
    }
  }
  if (incoming.passwordPolicy) {
    next.passwordPolicy = { ...current.passwordPolicy, ...incoming.passwordPolicy };
    next.passwordPolicy.minLength = clamp(next.passwordPolicy.minLength, 6, 64, 8);
  }

  if (incoming.autoBackup) {
    next.autoBackup = { ...current.autoBackup, ...incoming.autoBackup };
  }
  next.autoBackup = {
    enabled: Boolean(next.autoBackup?.enabled),
    intervalHours: clamp(next.autoBackup?.intervalHours, 1, 24 * 7, 24),
    keep: clamp(next.autoBackup?.keep, 1, 365, 14)
  };
  next.maintenanceMode = Boolean(next.maintenanceMode);
  next.maxFileSize = clamp(next.maxFileSize, 1, 200, 10);
  next.sessionTimeout = clamp(next.sessionTimeout, 1, 720, 24);
  next.allowedFileTypes = (Array.isArray(next.allowedFileTypes) ? next.allowedFileTypes : DEFAULTS.allowedFileTypes)
    .map((ext) => String(ext).trim().toLowerCase())
    .filter((ext) => /^\.[a-z0-9]{1,8}$/.test(ext) && !BLOCKED_EXTENSIONS.includes(ext));

  await withTransaction(async () => {
    for (const [key, value] of Object.entries(next)) {
      await run(
        'INSERT INTO system_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [key, JSON.stringify(value)]
      );
    }
  });
  current = next;
  return current;
}

/** Settings as shown to the admin, with the SMTP password hidden. */
const publicSettings = () => ({
  ...current,
  emailSettings: {
    ...current.emailSettings,
    smtpPassword: current.emailSettings?.smtpPassword ? MASK : ''
  }
});

/** Returns an error message, or null when the password meets the policy. */
function passwordProblem(password) {
  const policy = current.passwordPolicy || DEFAULTS.passwordPolicy;
  const value = String(password || '');
  if (value.length < policy.minLength) return `Password must be at least ${policy.minLength} characters`;
  if (policy.requireUppercase && !/[A-Z]/.test(value)) return 'Password must contain an uppercase letter';
  if (policy.requireNumbers && !/[0-9]/.test(value)) return 'Password must contain a number';
  if (policy.requireSpecialChars && !/[^A-Za-z0-9]/.test(value)) return 'Password must contain a special character';
  return null;
}

const sessionTimeoutHours = () => Number(current.sessionTimeout) || DEFAULTS.sessionTimeout;

module.exports = { settings, loadSettings, updateSettings, publicSettings, passwordProblem, sessionTimeoutHours };
