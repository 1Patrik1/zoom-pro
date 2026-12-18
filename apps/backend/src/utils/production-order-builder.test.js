import { describe, it, expect } from 'vitest';
import { normalizeBomItems } from './production-order-builder.js';

describe('normalizeBomItems (Sprint 4A)', () => {
  it('rejects empty BOM list', () => {
    expect(normalizeBomItems([])).toEqual({ ok: false, error: 'Kusovník (BOM) nesmí být prázdný.' });
  });

  it('aggregates area and weight and generates orderNumber', () => {
    const res = normalizeBomItems([
      { name: 'Potrubí Spiro Ø315', sku: 'SPIRO-315', qty: 2, surfaceArea: 1.5, weight: 8.4 },
      { name: 'Koleno 90°', qty: 1, surfaceArea: 0.4, weight: 2.1 }
    ]);
    expect(res.ok).toBe(true);
    expect(res.orderNumber).toMatch(/^VZ-\d{8}-\d{4}$/);
    expect(res.totalAreaM2).toBe(3.4);
    expect(res.totalWeightKg).toBe(18.9);
  });
});
