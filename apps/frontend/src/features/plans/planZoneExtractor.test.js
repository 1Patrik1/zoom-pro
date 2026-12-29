import { describe, it, expect } from 'vitest';
import { parseZoneTextsToVztSpecs } from './planZoneExtractor.js';

describe('parseZoneTextsToVztSpecs (CZ/DE automatický výpis z označené zóny)', () => {
  it('automaticky vyparsuje německý i český VZT popis (rozměr, systém, UK výška, strop, odstup od stěny)', () => {
    const res = parseZoneTextsToVztSpecs([
      { text: 'ZUL 600/300', rx: 0.3, ry: 0.3 },
      { text: 'UK +2,85', rx: 0.35, ry: 0.35 },
      { text: 'UKD +3,50', rx: 0.5, ry: 0.1 },
      { text: 'WAND LINKS 250', rx: 0.15, ry: 0.5 },
      { text: 'ISO 30', rx: 0.4, ry: 0.4 }
    ], {
      coords: { x1: 0.2, y1: 0.2, x2: 0.5, y2: 0.4, pageNumber: 1 },
      nextIndex: 1,
      estimatedLengthMm: 3200
    });

    expect(res.detectedCount).toBe(1);
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({
      code: 'P-01',
      systemType: 'PRIVOD',
      shape: 'RECTANGULAR',
      widthMm: 600,
      heightMm: 300,
      heightRef: 'UK',
      mountHeightMm: 2850,
      ceilingHeightMm: 3500,
      distWallLeftMm: 250,
      insulationMm: 30,
      lengthMm: 3200
    });
  });

  it('rozdělí více potrubí (přívod + odvod SPIRO) v jedné označené zóně do samostatných položek', () => {
    const res = parseZoneTextsToVztSpecs([
      { text: 'ZUL 500x250 UK +2800', rx: 0.25, ry: 0.25 },
      { text: 'ABL DN315 OSA +2.95', rx: 0.75, ry: 0.75 },
      { text: 'BSK', rx: 0.76, ry: 0.76 }
    ], {
      coords: { x1: 0.1, y1: 0.1, x2: 0.6, y2: 0.5, pageNumber: 1 },
      nextIndex: 3
    });

    expect(res.detectedCount).toBe(2);
    expect(res.items).toHaveLength(2);
    expect(res.items[0]).toMatchObject({ code: 'P-03', systemType: 'PRIVOD', shape: 'RECTANGULAR', widthMm: 500, heightMm: 250, mountHeightMm: 2800, heightRef: 'UK' });
    expect(res.items[1]).toMatchObject({ code: 'P-04', systemType: 'ODVOD', ductType: 'DAMPER', shape: 'ROUND', diameterMm: 315, mountHeightMm: 2950, heightRef: 'OSA' });
  });
});
