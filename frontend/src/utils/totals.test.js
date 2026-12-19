import { describe, expect, it } from 'vitest';
import { documentTotals, lineTotal } from './totals';

// Same rules as backend/src/documents/calculations.js
describe('totals preview', () => {
  it('applies the discount before VAT', () => {
    expect(lineTotal({ quantity: 2, unit_price: 1000, discount_rate: 10, tax_rate: 16 })).toBeCloseTo(2088);
  });

  it('adds shipping once, untaxed, and skips blank lines', () => {
    const totals = documentTotals([
      { description: 'Pump', quantity: 1, unit_price: 500, tax_rate: 16 },
      { description: '', quantity: 9, unit_price: 9 }
    ], '300');
    expect(totals).toEqual({ subtotal: 500, tax: 80, shipping: 300, total: 880 });
  });

  it('accepts numbers typed with thousands separators', () => {
    expect(lineTotal({ quantity: '1', unit_price: '1,500', tax_rate: 0 })).toBe(1500);
  });
});
