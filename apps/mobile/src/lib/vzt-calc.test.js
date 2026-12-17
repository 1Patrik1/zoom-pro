import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePressureDropMobile,
  calculateOffsetPieceMobile,
  recommendedSpiroMm
} from './vzt-calc.js';
import {
  calculatePressureDrop,
  calculateOffsetPiece,
  frictionFactor
} from '../../../../packages/engineering-core/src/index.js';
import { runDoubleCheck } from '../../../frontend/src/features/vzt/calculations.js';

test('APK pressure drop matches @zoom-pro/engineering-core for round and rect ducts', () => {
  const cases = [
    { shape: 'round', diameter: 250, flowM3h: 800, lengthM: 12, material: 'galvanized_steel' },
    { shape: 'rect', width: 500, height: 300, flowM3h: 1800, lengthM: 15, material: 'spiro' },
    { medium: 'water', shape: 'round', diameter: 50, flowM3h: 6, lengthM: 20 }
  ];
  for (const c of cases) {
    const core = calculatePressureDrop(c);
    const mob = calculatePressureDropMobile({ ...c, zetaSum: 0 });
    assert.equal(mob.areaM2, core.areaM2, 'areaM2 mismatch');
    assert.equal(mob.velocityMs, core.velocityMS, 'velocityMs mismatch');
    assert.equal(mob.reynolds, core.reynolds, 'reynolds mismatch');
    // Colebrook vs Swamee-Jain tolerance < 1.5%
    const relDiff = Math.abs(mob.straightLossPa - core.straightLossPa) / Math.max(core.straightLossPa, 0.01);
    assert.ok(relDiff < 0.015, `straightLossPa diff ${(relDiff * 100).toFixed(2)}% > 1.5% (mob=${mob.straightLossPa}, core=${core.straightLossPa})`);
    const colebrookLambda = frictionFactor(core.reynolds, c.medium === 'water' ? 0.000045 : (c.material === 'spiro' ? 0.00015 : 0.00009), core.hydraulicDiameterM);
    assert.ok(Math.abs(mob.frictionFactor - colebrookLambda) < 0.001);
  }
});

test('APK offset piece (etazka) matches @zoom-pro/engineering-core 1:1', () => {
  const params = { shape: 'rect', width: 400, height: 200, offset: 500, angleDeg: 45, radiusRatio: 1.0, flangeAllowance: 30 };
  const core = calculateOffsetPiece(params);
  const mob = calculateOffsetPieceMobile(params);
  assert.equal(mob.elbowCenterRadiusMm, core.elbowCenterRadiusMm);
  assert.equal(mob.minimumOffsetPossibleMm, core.minimumOffsetPossibleMm);
  assert.equal(mob.pieceLengthMm, core.pieceLengthMm);
  assert.equal(mob.pieceLengthNetMm, core.pieceLengthNetMm);
  assert.equal(mob.projectedRunMm, core.projectedRunMm);
});

test('recommendedSpiroMm never exceeds target max velocity', () => {
  const d = recommendedSpiroMm(900, 5);
  const res = calculatePressureDropMobile({ shape: 'round', diameter: d, flowM3h: 900 });
  assert.ok(res.velocityMs <= 5.01, `v=${res.velocityMs} > 5 m/s for Ø${d}`);
});

test('PWA runDoubleCheck uses circular area (pi*d^2/4) for round ducts instead of d*d', () => {
  const flowM3h = 800;
  const d = 250;
  const v = (flowM3h / 3600) / (Math.PI * (d / 1000) ** 2 / 4);
  const audit = runDoubleCheck({
    formValues: { shape: 'round' },
    metrics: { shape: 'round', width: d, height: d, diameter: d },
    flowM3h,
    velocity: Number(v.toFixed(3))
  });
  const flowCheck = audit.checks.find((c) => c.name.includes('průtoku'));
  assert.ok(flowCheck?.passed, `Expected round duct flow audit to pass, got ${JSON.stringify(flowCheck)}`);
});
