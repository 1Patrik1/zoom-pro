import { describe, expect, it } from 'vitest';
import {
  calculatePressureDrop, frictionFactor, frictionFactorSwameeJain, sumFittingLossPa,
  MEDIUM_PRESETS, FITTING_ZETA
} from '../src/pressure-drop.js';
import { dimensionFromFlow, sizeDuctForFlow, nearestStandardDiameter, nearestStandardRect } from '../src/duct-sizing.js';
import { verifyComponentPayload, authoritativeComponentPayload } from '../src/verify.js';
import { calculateComponentMetrics } from '../src/fittings.js';
import { mmToM, m3hToM3s, m3sToM3h } from '../src/units.js';
import { round } from '../src/rounding.js';

describe('tlakové ztráty — referenční případy', () => {
  it('kvintupl lze dopočítat ručně: DN200, vzduch, 500 m³/h, 10 m, 2×90° kolena', () => {
    const r = calculatePressureDrop({ medium: 'vzt', shape: 'round', diameter: 200, flowM3h: 500, lengthM: 10, elbows90: 2 });
    const v = (500 / 3600) / (Math.PI * 0.1 ** 2);
    const dh = 0.2;
    const re = (1.2 * v * dh) / 1.81e-5;
    const lambda = frictionFactorSwameeJain(re, 0.00015, dh);
    const dp = 0.5 * 1.2 * v * v;
    const expected = lambda * (10 / dh) * dp + 1.8 * dp;
    expect(r.velocityMS).toBeCloseTo(v, 3);
    expect(r.totalLossPa).toBeCloseTo(expected, 1);
    expect(r.reynolds).toBe(Math.round(re));
  });

  it('laminární oblast: Re < 2300 → λ = 64/Re', () => {
    expect(frictionFactor(1000, 0.00015, 0.2)).toBeCloseTo(0.064, 9);
    expect(frictionFactor(100, 0.00015, 0.2)).toBeCloseTo(0.64, 9);
  });

  it('Colebrook a Swamee–Jain se v turbulentní oblasti shodují do ~3 %', () => {
    const re = 50000, eps = 0.00015, dh = 0.2;
    const cole = frictionFactor(re, eps, dh);
    const sj = frictionFactorSwameeJain(re, eps, dh);
    expect(Math.abs(cole - sj) / cole).toBeLessThan(0.03);
  });

  it('hranatý průřez 500×300 používá hydraulický průměr 0.375 m', () => {
    const r = calculatePressureDrop({ medium: 'vzt', shape: 'rect', width: 500, height: 300, flowM3h: 1000, lengthM: 5 });
    expect(r.hydraulicDiameterM).toBeCloseTo(0.375, 4);
  });

  it('média voda/topení: hustota a viskozita z presetů, kladné ztráty', () => {
    for (const medium of ['water', 'heating']) {
      const r = calculatePressureDrop({ medium, shape: 'round', diameter: 50, flowM3h: 2, lengthM: 10 });
      expect(r.totalLossPa).toBeGreaterThan(0);
      expect(Number.isFinite(r.totalLossPa)).toBe(true);
    }
  });

  it('místní ztráty přes fittings list (ζ i přímé Pa) se sčítají deterministicky', () => {
    const dp = 100;
    expect(sumFittingLossPa([{ type: 'tee_branch', count: 2 }], dp)).toBeCloseTo(2 * FITTING_ZETA.tee_branch * dp, 9);
    expect(sumFittingLossPa([{ zeta: 0.5, count: 1 }], dp)).toBeCloseTo(50, 9);
    expect(sumFittingLossPa([{ paDirect: 120, count: 1 }], dp)).toBeCloseTo(120, 9);
  });

  it('neplatné vstupy → 0 ztráta, žádné NaN', () => {
    const r = calculatePressureDrop({ diameter: -200, flowM3h: -500, lengthM: -10 });
    expect(r.totalLossPa).toBe(0);
    expect(Number.isFinite(r.totalLossPa)).toBe(true);
  });
});

describe('dimenzování — referenční případy', () => {
  it('surový průměr: √(4A/π) z A = Q/v', () => {
    const r = dimensionFromFlow({ flowM3h: 500, targetVelocity: 3.5, aspectRatio: 2 });
    expect(r.areaRequiredM2).toBeCloseTo((500 / 3600) / 3.5, 4);
    expect(r.roundDiameterMm).toBeGreaterThan(0);
    expect(r.rectWidthMm).toBeGreaterThan(r.rectHeightMm);
  });

  it('sizeDuctForFlow round → standardní průměr z EN řady a skutečná rychlost', () => {
    const r = sizeDuctForFlow({ shape: 'round', flowM3h: 500, maxVelocity: 5 });
    const raw = Math.sqrt((4 * ((500 / 3600) / 5)) / Math.PI) * 1000;
    expect(r.rawDiameterMm).toBeCloseTo(raw, 1);
    expect(r.diameterMm).toBe(nearestStandardDiameter(raw));
    expect(r.velocityMs).toBeGreaterThan(0);
  });

  it('sizeDuctForFlow rect → pevná výška × standardní šířka', () => {
    const r = sizeDuctForFlow({ shape: 'rect', flowM3h: 1000, maxVelocity: 5, fixedDim: 250 });
    expect(r.heightMm).toBe(250);
    // EN 1505: pro plochu 0.0556 m² a výšku 250 vyjde surová šířka 222 → nejbližší standard 200
    expect(r.widthMm).toBe(nearestStandardRect(r.rawWidthMm));
  });

  it('převody jednotek: 3600 m³/h = 1 m³/s', () => {
    expect(m3hToM3s(3600)).toBe(1);
    expect(m3sToM3h(1)).toBe(3600);
    expect(mmToM(1250)).toBe(1.25);
    expect(m3hToM3s('nečíslo', -1)).toBe(-1);
  });

  it('zaokrouhlování je deterministické a chrání proti 1.005 případu', () => {
    expect(round(1.005, 2)).toBe(1.01);
    expect(round(Number('nečíslo'), 2, -1)).toBe(-1);
  });
});

describe('serverová verifikace (ochranná bariéra backendu)', () => {
  const form = { shape: 'rect', componentKind: 'straight', width: 500, height: 300, length: 1200 };

  it('upřímný klient projde verifikací', () => {
    const m = calculateComponentMetrics(form);
    const v = verifyComponentPayload({ ...form, surfaceArea: m.surfaceAreaM2, weight: m.weightKg });
    expect(v.valid).toBe(true);
    expect(v.mismatches).toHaveLength(0);
  });

  it('manipulovaná plocha/hmotnost je odhalena', () => {
    const v = verifyComponentPayload({ ...form, surfaceArea: 0.01, weight: 999 });
    expect(v.valid).toBe(false);
    expect(v.mismatches.map((x) => x.field)).toContain('surfaceArea');
    expect(v.mismatches.map((x) => x.field)).toContain('weight');
  });

  it('chybějící hodnoty nejsou mismatch — backend doplní přepočtem', () => {
    const v = verifyComponentPayload({ ...form });
    expect(v.mismatches).toHaveLength(0);
    expect(v.recomputed.surfaceAreaM2).toBeGreaterThan(0);
  });

  it('authoritativeComponentPayload vždy vrací přepočítané hodnoty (deterministické)', () => {
    const out = authoritativeComponentPayload({ ...form, surfaceArea: 0.01, weight: 999 });
    const m = calculateComponentMetrics(form);
    expect(out.surfaceArea).toBe(m.surfaceAreaM2);
    expect(out.weight).toBe(m.weightKg);
    expect(out._verification.valid).toBe(false);
    expect(out._verification.mismatchedFields).toContain('surfaceArea');
  });

  it('odvození druhu komponenty z české noty (zpětná kompatibilita se save payloadem)', () => {
    const out = authoritativeComponentPayload({ ...form, note: 'Systém: VZT | Prvek: koleno 90°' });
    expect(out._verification.valid).toBe(true); // koleno bez length hraje roli, mismatch nemůže nastavit plochu — verifikace podle přepočtu
  });
});
