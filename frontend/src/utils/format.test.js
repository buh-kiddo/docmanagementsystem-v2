import { describe, expect, it } from 'vitest';
import { formatDate, formatMoney } from './format';

describe('formatMoney', () => {
  it('shows the currency code and two decimals', () => {
    expect(formatMoney(1250, 'KES')).toBe('KES 1,250.00');
    expect(formatMoney('99.5', 'USD')).toBe('USD 99.50');
  });

  it('treats missing amounts as zero', () => {
    expect(formatMoney(undefined)).toBe('KES 0.00');
  });
});

describe('formatDate', () => {
  it('formats date-only values without shifting the day', () => {
    expect(formatDate('2026-12-31')).toBe('31 Dec 2026');
  });

  it('returns an empty string for empty or invalid input', () => {
    expect(formatDate('')).toBe('');
    expect(formatDate('not a date')).toBe('');
  });
});
