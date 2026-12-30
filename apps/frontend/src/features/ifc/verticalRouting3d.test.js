import { describe, it, expect } from 'vitest';
import { buildVztElementGroup, inferDuctType } from './vzt3dGeometry.js';
import { buildVerticalRouteStep, connectTwoElements, findNearestSnapTarget, getElementPorts } from './vztPorts.js';
import { flipCrossSection } from './ifcElementActions.js';

function countVerts(group) {
  let n = 0;
  group.traverse((o) => { if (o.isMesh && o.geometry?.attributes?.position) n += o.geometry.attributes.position.count; });
  return n;
}

describe('3D svislé trasování (nahoru/dolů, stoupačky, svislá kolena, svislé porty a propojení)', () => {
  it('vykreslí stoupačku (RISER) i svislá kolena 90°/45° nahoru a dolů s reálnou geometrií', () => {
    const types = ['RISER', 'ELBOW_90_UP', 'ELBOW_90_DOWN', 'ELBOW_45_UP', 'ELBOW_45_DOWN'];
    for (const dt of types) {
      const rect = buildVztElementGroup({ guid: dt, discipline: 'VZT', ductType: dt, shape: 'RECTANGULAR', widthMm: 500, heightMm: 300, lengthMm: 1200 }, { baseColor: 0x38bdf8 });
      const round = buildVztElementGroup({ guid: `${dt}R`, discipline: 'VZT', ductType: dt, shape: 'ROUND', diameterMm: 250, lengthMm: 1200 }, { baseColor: 0x38bdf8 });
      expect(countVerts(rect)).toBeGreaterThan(24);
      expect(countVerts(round)).toBeGreaterThan(40);
    }
    expect(inferDuctType({ name: 'Stoupačka V1 500x300' })).toBe('RISER');
    expect(inferDuctType({ name: 'Koleno 90° nahoru 400x300' })).toBe('ELBOW_90_UP');
  });

  it('postaví kompletní svislou stoupačku nahoru i svod dolů (koleno + stoupačka + výstupní koleno) se shodnými porty', () => {
    const horiz = { guid: 'H1', discipline: 'VZT', ductType: 'STRAIGHT', shape: 'RECTANGULAR', widthMm: 500, heightMm: 300, lengthMm: 2000, x: 0, y: 2.5, z: 0, rotationY: 0 };

    const upSteps = buildVerticalRouteStep(horiz, 'UP', { riseMm: 1200, continueHorizontal: true }, 2);
    expect(upSteps).toHaveLength(3);
    expect(upSteps.map((s) => s.ductType)).toEqual(['ELBOW_90_UP', 'RISER', 'ELBOW_90_DOWN']);
    expect(upSteps[1].y).toBeGreaterThan(horiz.y);
    expect(upSteps[2].y).toBeGreaterThan(upSteps[1].y);

    const downSteps = buildVerticalRouteStep(horiz, 'DOWN', { riseMm: 1000, continueHorizontal: true }, 6);
    expect(downSteps).toHaveLength(3);
    expect(downSteps.map((s) => s.ductType)).toEqual(['ELBOW_90_DOWN', 'RISER', 'ELBOW_90_UP']);
    expect(downSteps[1].y).toBeLessThan(horiz.y);
  });

  it('magneticky přicvakne svislou stoupačku přímo na horní port svislého kolena (verticalSnap = true)', () => {
    const elbowUp = { guid: 'E1', discipline: 'VZT', ductType: 'ELBOW_90_UP', shape: 'ROUND', diameterMm: 250, bendRadiusMm: 250, x: 0, y: 2.5, z: 0, rotationY: 0 };
    const topPort = getElementPorts(elbowUp).find((p) => p.id === 'outlet');
    expect(topPort.normal.y).toBeCloseTo(1, 3);

    const riser = { guid: 'R1', discipline: 'VZT', ductType: 'RISER', shape: 'ROUND', diameterMm: 250, lengthMm: 1000, x: topPort.position.x + 0.1, y: topPort.position.y + 0.7, z: topPort.position.z, rotationY: 0 };
    const snap = findNearestSnapTarget(riser, [elbowUp, riser], { maxDistanceM: 0.75 });
    expect(snap).not.toBeNull();
    expect(snap.verticalSnap).toBe(true);
    expect(snap.snappedPatch.x).toBeCloseTo(topPort.position.x, 2);
    expect(snap.snappedPatch.y).toBeCloseTo(topPort.position.y + 0.5, 2);
  });

  it('otočí průřez A <-> B a automaticky propojí 2 prvky v různých výškách přes stoupačku', () => {
    const flipped = flipCrossSection({ guid: 'F1', shape: 'RECTANGULAR', widthMm: 600, heightMm: 300, lengthMm: 2000, name: 'Kanál 600×300' });
    expect(flipped.widthMm).toBe(300);
    expect(flipped.heightMm).toBe(600);
    expect(flipped.name).toContain('300×600');

    const low = { guid: 'A', discipline: 'VZT', ductType: 'STRAIGHT', shape: 'RECTANGULAR', widthMm: 400, heightMm: 250, lengthMm: 1500, x: 0, y: 2.0, z: 0, rotationY: 0 };
    const high = { guid: 'B', discipline: 'VZT', ductType: 'STRAIGHT', shape: 'RECTANGULAR', widthMm: 400, heightMm: 250, lengthMm: 1500, x: 4.5, y: 3.6, z: 0, rotationY: 0 };
    const bridge = connectTwoElements(low, high, 10);
    expect(bridge.some((b) => b.ductType === 'RISER')).toBe(true);
    expect(bridge.some((b) => b.ductType === 'ELBOW_90_UP')).toBe(true);
  });
});
