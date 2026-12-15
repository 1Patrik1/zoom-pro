import { describe, expect, it } from 'vitest';
import {
  computeAreaM2, computePerimeterM, computeHydraulicDiameterM,
  hydraulicDiameterMm, computeTransitionDeltaM
} from '../src/geometry.js';

describe('geometry — referenční případy', () => {
  it('kruhový průřez DN200: A = π·0.1² m², O = π·0.2 m', () => {
    expect(computeAreaM2('round', 200)).toBeCloseTo(Math.PI * 0.01, 9);
    expect(computePerimeterM('round', 200)).toBeCloseTo(Math.PI * 0.2, 9);
  });

  it('hranatý průřez 500×300: A = 0.15 m², O = 1.6 m', () => {
    expect(computeAreaM2('rect', 500, 300)).toBeCloseTo(0.15, 9);
    expect(computePerimeterM('rect', 500, 300)).toBeCloseTo(1.6, 9);
  });

  it('hydraulický průměr hranatého 500×300 = 0.375 m (4A/P i 2AB/(A+B) dávají totéž)', () => {
    expect(computeHydraulicDiameterM('rect', 500, 300)).toBeCloseTo(0.375, 9);
    expect(hydraulicDiameterMm('rect', 500, 300) / 1000).toBeCloseTo(0.375, 9);
  });

  it('hydraulický průměr kruhového = průměr', () => {
    expect(computeHydraulicDiameterM('round', 200)).toBeCloseTo(0.2, 9);
  });

  it('nulové a záporné rozměry dávají 0 (bezpečné odmítnutí)', () => {
    expect(computeAreaM2('rect', -100, 300)).toBe(0);
    expect(computeAreaM2('rect', 0, 0)).toBe(0);
    expect(computePerimeterM('round', 0)).toBe(0);
    expect(computeHydraulicDiameterM('rect', 0, 0)).toBe(0);
  });

  it('krok přechodu: kruhový Δ = |d2−d1|/2000, hranatý euklidovská vzdálenost kroků', () => {
    expect(computeTransitionDeltaM('round', 200, 200, 300, 300)).toBeCloseTo(0.05, 9);
    expect(computeTransitionDeltaM('rect', 500, 300, 400, 300)).toBeCloseTo(0.05, 9);
    expect(computeTransitionDeltaM('rect', 500, 300, 400, 200)).toBeCloseTo(Math.sqrt(0.05 ** 2 + 0.05 ** 2), 9);
  });
});
