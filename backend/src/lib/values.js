/**
 * SQLite's CURRENT_TIMESTAMP is UTC without a zone ("2026-12-18 20:15:00").
 * Browsers parse that as local time, so always send ISO 8601 with "Z".
 */
function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(text) ? `${text.replace(' ', 'T')}Z` : text;
}

function parseJSON(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function toNumber(value) {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

const trimmed = (value) => (value === undefined || value === null ? '' : String(value).trim());

const isValidDate = (value) => /^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(new Date(value).getTime());

const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const placeholders = (list) => list.map(() => '?').join(',');

module.exports = { toIso, parseJSON, toNumber, round2, trimmed, isValidDate, isValidEmail, placeholders };
