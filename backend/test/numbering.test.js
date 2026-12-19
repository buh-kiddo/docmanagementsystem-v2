const { test } = require('node:test');
const assert = require('node:assert/strict');
const { formatDDMMYY } = require('../src/documents/numbering');

test('dates are DDMMYY in Nairobi time', () => {
  // 21:30 UTC on 31 Dec 2026 is already 1 Jan 2027 in Nairobi (UTC+3).
  assert.equal(formatDDMMYY(new Date('2026-12-31T21:30:00Z')), '010127');
  assert.equal(formatDDMMYY(new Date('2026-12-18T09:00:00Z')), '181226');
});
