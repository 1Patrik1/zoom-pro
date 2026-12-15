import { describe, expect, it } from 'vitest';
import {
  recognizeElementType, recognizeShape, extractDimensions, inferComponentKind, ifcLengthToMm
} from './ifc-recognizer.js';

describe('IFC rozpoznávání — typy prvků (P1 zadání)', () => {
  it('rozpozná všech 6 požadovaných IFC typů jako VZT', () => {
    const cases = [
      ['IfcDuctSegment', 'DUCT_SEGMENT'],
      ['IfcDuctFitting', 'DUCT_FITTING'],
      ['IfcDuctAccessory', 'DUCT_ACCESSORY'],
      ['IfcAirTerminal', 'AIR_TERMINAL'],
      ['IfcFlowSegment', 'FLOW_SEGMENT'],
      ['IfcDistributionElement', 'DISTRIBUTION_ELEMENT'],
    ];
    for (const [type, kind] of cases) {
      const r = recognizeElementType(type);
      expect(r.isVzt, type).toBe(true);
      expect(r.kind, type).toBe(kind);
    }
  });

  it('nepodporované typy → OTHER a isVzt=false (bezpečné odmítnutí)', () => {
    expect(recognizeElementType('IfcWall')).toEqual({ kind: 'OTHER', isVzt: false });
    expect(recognizeElementType('IfcSlab')).toEqual({ kind: 'OTHER', isVzt: false });
    expect(recognizeElementType(null, null)).toEqual({ kind: 'OTHER', isVzt: false });
  });

  it('IfcFlowController s DAMPER → DUCT_ACCESSORY (klapka), bez DAMPER → OTHER', () => {
    expect(recognizeElementType('IfcFlowController', 'DAMPER')).toEqual({ kind: 'DUCT_ACCESSORY', isVzt: true });
    expect(recognizeElementType('IfcFlowController', 'VALVE').isVzt).toBe(false);
  });
});

describe('IFC rozměry a tvar', () => {
  it('konverze metrů → mm je jediné místo konverze', () => {
    expect(ifcLengthToMm(0.5)).toBe(500);
    expect(ifcLengthToMm(1.2)).toBeCloseTo(1200, 9);
    expect(ifcLengthToMm('nečíslo')).toBe(null);
  });

  it('rozdá průměr kruhového z PredefinedType i z vlastností', () => {
    expect(recognizeShape({ predefinedType: 'ROUNDDUCT' })).toBe('ROUND');
    expect(recognizeShape({ props: { Diameter: 0.2 } })).toBe('ROUND');
    expect(recognizeShape({ props: { Width: 0.5, Height: 0.3 } })).toBe('RECT');
    expect(recognizeShape({})).toBe('UNKNOWN');
  });

  it('extrahuje rozměry z ploché struktury IFC (metry) do mm', () => {
    const d = extractDimensions({ Width: 0.5, Height: 0.3, Length: 1.2 });
    expect(d).toEqual({ widthMm: 500, heightMm: 300, lengthMm: 1200, diameterMm: null });
  });

  it('extrahuje z pset struktury s LengthValue (IfcQuantityLength)', () => {
    const d = extractDimensions({ 'Qto_BodyGeometryBase': { Width: { LengthValue: 0.25 }, Height: { LengthValue: 0.2 } } });
    expect(d.widthMm).toBe(250);
    expect(d.heightMm).toBe(200);
  });

  it('průměr propadne i do widthMm (kruhový průřez = jeden rozměr)', () => {
    const d = extractDimensions({ Diameter: 0.2 });
    expect(d.diameterMm).toBe(200);
    expect(d.widthMm).toBe(200);
  });
});

describe('tvarovky → componentKind', () => {
  it('redukce, koleno, odbočka, přímý úsek', () => {
    expect(inferComponentKind({ ifcType: 'IfcDuctFitting', name: 'Redukce 500/400' })).toBe('transition');
    expect(inferComponentKind({ ifcType: 'IfcDuctFitting', name: 'Koleno 90°' })).toBe('elbow');
    expect(inferComponentKind({ ifcType: 'IfcDuctFitting', name: 'T-kus' })).toBe('tee');
    expect(inferComponentKind({ ifcType: 'IfcDuctSegment', name: 'Trasa A' })).toBe('straight');
  });
});
