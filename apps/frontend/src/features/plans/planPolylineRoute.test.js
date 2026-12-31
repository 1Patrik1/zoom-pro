import { describe, it, expect } from 'vitest';
import { buildZonesFromPolyline, computeCalibrationFromPoints, snapOrthoPoint } from './planPolylineRoute.js';
import { convertPlanZonesTo3DElements } from '../ifc/plan2dTo3d.js';

describe('planPolylineRoute — 2D kalibrace A-B, Polyline trasa s koleny/stoupačkami a 1:1 3D převod', () => {
  it('vypočítá přesnou sdílenou kalibraci widthM × depthM ze dvou bodů A–B', () => {
    const cal = computeCalibrationFromPoints({ x: 0.1, y: 0.5 }, { x: 0.6, y: 0.5 }, 10, 0.7);
    expect(cal.calibratedWidthM).toBeCloseTo(20, 2);
    expect(cal.calibratedDepthM).toBeCloseTo(14, 2);
  });

  it('zarovná bod v Ortho režimu na nejbližší 0°/45°/90° osu', () => {
    const snapped = snapOrthoPoint({ x: 0.2, y: 0.2 }, { x: 0.5, y: 0.215 }, { widthM: 20, depthM: 14, enabled: true });
    expect(snapped.y).toBeCloseTo(0.2, 3);
    expect(snapped.x).toBeGreaterThan(0.45);
  });

  it('z 2D Polyline vygeneruje zkrácené rovné díly, koleno 90° v lomu, stoupačku při změně UK a přechod při změně rozměru + 1:1 3D', () => {
    const zones = buildZonesFromPolyline([
      { x: 0.1, y: 0.2, shape: 'RECTANGULAR', widthMm: 600, heightMm: 400, mountHeightMm: 2600 },
      { x: 0.5, y: 0.2, shape: 'RECTANGULAR', widthMm: 400, heightMm: 300, mountHeightMm: 4000 },
      { x: 0.5, y: 0.7, shape: 'RECTANGULAR', widthMm: 400, heightMm: 300, mountHeightMm: 4000 }
    ], { widthM: 20, depthM: 14, systemType: 'PRIVOD', ceilingHeightMm: 5000, nextIndex: 1 });

    expect(zones.some((z) => z.ductType === 'STRAIGHT')).toBe(true);
    expect(zones.some((z) => z.ductType === 'ELBOW_90')).toBe(true);
    expect(zones.some((z) => z.ductType === 'RISER')).toBe(true);
    expect(zones.some((z) => z.ductType === 'ELBOW_90_UP')).toBe(true);
    expect(zones.some((z) => z.ductType === 'REDUCER' && z.note.includes('400×300'))).toBe(true);

    // Převod do 3D musí správně umístit stoupačku (y = UK + length/2) i přechod
    const res3d = convertPlanZonesTo3DElements(zones, { widthM: 20, depthM: 14 });
    const riser3d = res3d.elements.find((e) => e.ductType === 'RISER');
    expect(riser3d).toBeDefined();
    expect(riser3d.y).toBeGreaterThan(2.9);

    const red3d = res3d.elements.find((e) => e.ductType === 'REDUCER');
    expect(red3d.targetWidthMm).toBe(400);
    expect(red3d.targetHeightMm).toBe(300);
  });
});
