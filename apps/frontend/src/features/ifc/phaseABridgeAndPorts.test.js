import { describe, it, expect } from 'vitest';
import {
  buildAutoTransitionBetween,
  computeHangerGeometry,
  findNearestSnapTarget,
  getElementPorts
} from './vztPorts.js';
import {
  auditRouteWithEngineeringCore,
  convertCalculatorFormTo3DElement,
  optimizeElementsForVelocity
} from '../vzt/vztBridge.js';

describe('vztPorts — Port-to-Port Snapping, auto-přechody a 3D závěsy', () => {
  it('přicvakne přírubu navazujícího kanálu přesně k portu a srovná natočení', () => {
    const fixed = { guid: 'A', discipline: 'VZT', ductType: 'STRAIGHT', shape: 'RECTANGULAR', widthMm: 600, heightMm: 400, lengthMm: 2000, x: 0, y: 2.8, z: 0, rotationY: 0 };
    const moving = { guid: 'B', discipline: 'VZT', ductType: 'STRAIGHT', shape: 'RECTANGULAR', widthMm: 600, heightMm: 400, lengthMm: 2000, x: 2.25, y: 2.8, z: 0.15, rotationY: 0.1 };

    const snap = findNearestSnapTarget(moving, [fixed, moving], { maxDistanceM: 0.75 });
    expect(snap).not.toBeNull();
    expect(snap.needsTransition).toBe(false);
    expect(snap.snappedPatch.x).toBeCloseTo(2.0, 2);
    expect(snap.snappedPatch.z).toBeCloseTo(0.0, 2);
    expect(snap.snappedPatch.rotationY).toBeCloseTo(0, 2);
  });

  it('odhalí neshodu rozměrů/tvaru (600×400 -> Ø315) a vygeneruje přesný hranato-kulatý přechod', () => {
    const rectPipe = { guid: 'A', discipline: 'VZT', ductType: 'STRAIGHT', shape: 'RECTANGULAR', widthMm: 600, heightMm: 400, lengthMm: 2000, x: 0, y: 2.8, z: 0, rotationY: 0 };
    const spiro = { guid: 'B', discipline: 'VZT', ductType: 'STRAIGHT', shape: 'ROUND', diameterMm: 315, lengthMm: 2000, x: 2.1, y: 2.8, z: 0.05, rotationY: 0 };

    const snap = findNearestSnapTarget(spiro, [rectPipe, spiro], { maxDistanceM: 0.75 });
    expect(snap).not.toBeNull();
    expect(snap.needsTransition).toBe(true);

    const built = buildAutoTransitionBetween(spiro, snap, 3);
    expect(built.reducer).toMatchObject({
      ductType: 'REDUCER',
      shape: 'RECTANGULAR',
      widthMm: 600,
      heightMm: 400,
      targetShape: 'ROUND',
      targetDiameterMm: 315,
      lengthMm: 500
    });
    expect(built.shiftedPatch.x).toBeGreaterThan(spiro.x);
  });

  it('vypočítá 3D závěsy ke stropu a odhalí kolizi OK > strop', () => {
    const okHanger = computeHangerGeometry({ discipline: 'VZT', shape: 'RECTANGULAR', widthMm: 600, heightMm: 400, lengthMm: 2500, y: 2.8, ceilingHeightMm: 3500 });
    expect(okHanger.collisionCeiling).toBe(false);
    expect(okHanger.rodLengthM).toBeCloseTo(0.5, 2);

    const badHanger = computeHangerGeometry({ discipline: 'VZT', shape: 'RECTANGULAR', widthMm: 600, heightMm: 400, lengthMm: 2500, y: 3.4, ceilingHeightMm: 3500 });
    expect(badHanger.collisionCeiling).toBe(true);

    const teePorts = getElementPorts({ guid: 'T1', discipline: 'VZT', ductType: 'TEE', shape: 'RECTANGULAR', widthMm: 200, heightMm: 150, lengthMm: 400, x: 0, y: 2.5, z: 0 });
    expect(teePorts).toHaveLength(3);
  });
});

describe('vztBridge — obousměrné propojení Kalkulačka <-> 3D + DIN 18379 & Δp audit', () => {
  it('převede formulář z Kalkulačky na 3D komponentu a provede audit + optimalizaci rychlosti přes engineering-core', () => {
    const el = convertCalculatorFormTo3DElement({
      shape: 'rect',
      componentKind: 'straight',
      width: 200,
      height: 150,
      length: 4000
    }, null, 1);
    expect(el).toMatchObject({ shape: 'RECTANGULAR', widthMm: 200, heightMm: 150, lengthMm: 4000 });

    const audit = auditRouteWithEngineeringCore([el], { flowM3h: 1800 });
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].velocityMs).toBeGreaterThan(8);
    expect(audit.totals.warningCount).toBe(1);
    expect(audit.rows[0].cutPlan).toContain('2×1500 + 1×1000');

    const optimized = optimizeElementsForVelocity([el], { flowM3h: 1800, targetVelocityMs: 4.8 });
    const reAudit = auditRouteWithEngineeringCore(optimized, { flowM3h: 1800 });
    expect(reAudit.rows[0].velocityMs).toBeLessThanOrEqual(5.5);
  });
});
