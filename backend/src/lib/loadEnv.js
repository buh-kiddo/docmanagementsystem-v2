const fs = require('fs');

/**
 * Minimal .env reader: KEY=value per line, # for comments.
 * Variables already present in the environment take precedence.
 */
module.exports = function loadEnv(file) {
  if (!fs.existsSync(file)) return;

  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (line.trim().startsWith('#')) continue;
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;

    const [, key, raw] = match;
    const value = /^(['"]).*\1$/.test(raw) ? raw.slice(1, -1) : raw;
    if (process.env[key] === undefined) process.env[key] = value;
  }
};
