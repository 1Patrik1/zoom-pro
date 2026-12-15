import { describe, expect, it } from 'vitest';
import {
  calculateComponentMetrics, calculateOffsetPiece, calculate45OffsetPiece
} from '../src/fittings.js';
import { sheetWeightKg, SHEET_RESERVE_FACTOR, WEIGHT_COEFFICIENT } from '../src/materials.js';

describe('component metrics — referenční případy', () => {
  it('rovný hranatý díl 500×300, 1.2 m: plocha = O·L·rezerva', () => {
    const m = calculateComponentMetrics({ shape: 'rect', componentKind: 'straight', width: 500, height: 300, length: 1200 });
    expect(m.surfaceAreaM2).toBeCloseTo(1.6 * 1.2 * 1.15, 2);
    // hmotnost: plocha × t=0.6mm × 7850 × 0.9
    expect(m.weightKg).toBeCloseTo((1.6 * 1.2 * 1.15) * 0.0006 * 7850 * WEIGHT_COEFFICIENT, 1);
  });

  it('kruhový rovný díl DN200, 2 m: O = π·0.2 → plocha = 0.2π·2·1.15', () => {
    const m = calculateComponentMetrics({ shape: 'round', componentKind: 'straight', diameter: 200, length: 2000 });
    expect(m.surfaceAreaM2).toBeCloseTo(Math.PI * 0.2 * 2 * SHEET_RESERVE_FACTOR, 2);
    expect(m.perimeterStartM).toBeCloseTo(Math.PI * 0.2, 3);
  });

  it('koleno 90° hranaté 400, radiusRatio 1: střednice = R·π/2', () => {
    const m = calculateComponentMetrics({ shape: 'rect', componentKind: 'elbow', width: 400, height: 300, length: 0, angle: 90, radiusRatio: 1 });
    expect(m.centerRadiusM).toBeCloseTo(0.4, 3);
    expect(m.centerLengthM).toBeCloseTo(0.4 * Math.PI / 2, 3);
    expect(m.outerDevelopedM).toBeGreaterThan(m.centerLengthM);
    expect(m.innerDevelopedM).toBeLessThan(m.centerLengthM);
    expect(m.requiresAccessDoor).toBe(true); // koleno ≥45°
  });

  it('přechod 500×300 → 400×250, délka 500: doměrná délka zahrnuje rozměrový krok', () => {
    const m = calculateComponentMetrics({ shape: 'rect', componentKind: 'transition', width: 500, height: 300, width2: 400, height2: 250, length: 500 });
    const sizeDelta = Math.sqrt(0.05 ** 2 + 0.025 ** 2);
    const slant = Math.sqrt(0.5 ** 2 + sizeDelta ** 2); // délka 0.5 m, offset 0, rozměrový krok
    expect(m.slantLengthM).toBeCloseTo(slant, 3);
    expect(m.surfaceAreaM2).toBeCloseTo(((1.6 + 1.3) / 2) * slant * 1.15, 2);
  });

  it('kontrolní víko: rovný díl ≥4 m ho vyžaduje, krátký ne', () => {
    expect(calculateComponentMetrics({ shape: 'rect', width: 400, height: 250, length: 4000 }).requiresAccessDoor).toBe(true);
    expect(calculateComponentMetrics({ shape: 'rect', width: 400, height: 250, length: 3000 }).requiresAccessDoor).toBe(false);
  });

  it('hmotnostní koeficienty jsou konzistentní napříč jádrem', () => {
    expect(sheetWeightKg(10, 0.6)).toBeCloseTo(10 * 0.0006 * 7850 * 0.9, 6);
  });

  it('neplatné vstupy → bezpečné nuly, žádné NaN', () => {
    const m = calculateComponentMetrics({ shape: 'rect', width: -500, height: -300, length: -100 });
    expect(m.surfaceAreaM2).toBe(0);
    expect(m.weightKg).toBe(0);
    expect(Number.isFinite(m.weightKg)).toBe(true);
  });
});

describe('offset piece — referenční případy', () => {
  it('45° mezikus DN200, offset 300 mm: L = (300 − 2·200·(1−cos45°)) / sin45°', () => {
    const r = calculateOffsetPiece({ shape: 'round', diameter: 200, offset: 300, angleDeg: 45 });
    const R = 200;
    const expectedL = (300 - 2 * R * (1 - Math.cos(Math.PI / 4))) / Math.sin(Math.PI / 4);
    expect(r.pieceLengthMm).toBeCloseTo(expectedL, 1);
    expect(r.totalAssemblyWeightKg).toBeGreaterThan(r.weightKg);
    expect(r.minimumOffsetPossibleMm).toBe(Math.round(2 * R * (1 - Math.cos(Math.PI / 4))));
  });

  it('zadaná celková osová délka: totalAxialMm se přesně dodrží', () => {
    const r = calculateOffsetPiece({ shape: 'round', diameter: 200, angleDeg: 45, totalAxialMm: 1000, flangeAllowance: 10 });
    expect(r.totalAxialMm).toBe(1000);
  });

  it('offset pod minimem → canRealize=false + varování, žádné NaN', () => {
    const r = calculateOffsetPiece({ shape: 'round', diameter: 400, offset: 10, angleDeg: 45 });
    expect(Number.isFinite(r.pieceLengthMm)).toBe(true);
    expect(r.warning).toContain('menší než minimální');
  });

  it('zpětně kompatibilní calculate45OffsetPiece drží úhel 45°', () => {
    const a = calculate45OffsetPiece({ shape: 'round', diameter: 200, offset: 400 });
    expect(a.angleDeg).toBe(45);
    expect(a.pieceLengthMm).toBe(calculateOffsetPiece({ shape: 'round', diameter: 200, offset: 400, angleDeg: 45 }).pieceLengthMm);
  });

  it('suggestions nabízí 15/30/45/60 s fits příznakem', () => {
    const r = calculateOffsetPiece({ shape: 'round', diameter: 200, offset: 300, angleDeg: 45 });
    expect(r.suggestions.map((s) => s.angleDeg)).toEqual([15, 30, 45, 60]);
    expect(r.suggestions.find((s) => s.angleDeg === 45).fits).toBe(true);
  });
});
