import { describe, expect, it } from 'vitest';
import { computeTakeoffItem } from './takeoff-calc.js';

describe('takeoff-calc — položky výkazu z IFC prvků (přes engineering-core)', () => {
  it('kruhový úsek DN200, 2 m → plocha a hmotnost z jednotného jádra', () => {
    const item = computeTakeoffItem({
      guid: 'ABC123', ifcType: 'IfcDuctSegment', name: 'Trasa V1',
      shape: 'ROUND', kind: 'DUCT_SEGMENT',
      diameterMm: 200, widthMm: 200, heightMm: null, lengthMm: 2000
    });
    expect(item.sourceGuid).toBe('ABC123');
    expect(item.unit).toBe('m');
    // π·0.2·2·1.15
    expect(item.surfaceAreaM2).toBeCloseTo(Math.PI * 0.2 * 2 * 1.15, 2);
    expect(item.weightKg).toBeGreaterThan(0);
    expect(item.engineeringData.source).toBe('engineering-core');
    expect(item.engineeringData.componentKind).toBe('straight');
  });

  it('koleno se rozpozná z názvu a počítá střednicí', () => {
    const item = computeTakeoffItem({
      guid: 'ELB1', ifcType: 'IfcDuctFitting', name: 'Koleno 90°',
      shape: 'RECT', kind: 'DUCT_FITTING',
      widthMm: 400, heightMm: 300, lengthMm: 0
    });
    expect(item.componentKind).toBe('elbow');
    expect(item.engineeringData.centerLengthM).toBeGreaterThan(0);
    expect(item.unit).toBe('ks');
  });

  it('ruční položka bez guid má sourceGuid=null a je stále vypočtená jádrem', () => {
    const item = computeTakeoffItem({ ifcType: 'IfcDuctSegment', name: 'Dodatek', shape: 'RECT', widthMm: 500, heightMm: 300, lengthMm: 1000 });
    expect(item.sourceGuid).toBe(null);
    expect(item.surfaceAreaM2).toBeCloseTo(1.6 * 1 * 1.15, 2);
  });

  it('mappingRule přenese normohodiny', () => {
    const item = computeTakeoffItem(
      { ifcType: 'IfcDuctSegment', name: 'Trasa', shape: 'RECT', widthMm: 500, heightMm: 300, lengthMm: 1000 },
      { normHours: 2.5 }
    );
    expect(item.normHours).toBe(2.5);
  });
});
