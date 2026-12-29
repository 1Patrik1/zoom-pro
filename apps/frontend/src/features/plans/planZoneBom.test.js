import { describe, it, expect } from 'vitest';
import { buildPlanZoneBom, bomToCsv } from './planZoneBom.js';
import { parseZoneTextsToVztSpecs } from './planZoneExtractor.js';

describe('planZoneBom & kulaté/hranaté/redukce výpis', () => {
  it('rozpozná kulaté SPIRO, hranaté potrubí i explicitní a odvozené redukce', () => {
    const res = parseZoneTextsToVztSpecs([
      { text: 'ZUL 600x300', rx: 0.2, ry: 0.3 },
      { text: 'ZUL 400x300', rx: 0.7, ry: 0.3 },
      { text: 'ABL SPIRO 250', rx: 0.2, ry: 0.7 },
      { text: 'DN315/250', rx: 0.6, ry: 0.7 }
    ], {
      coords: { x1: 0.1, y1: 0.1, x2: 0.5, y2: 0.4, pageNumber: 1 },
      estimatedLengthMm: 6000
    });

    expect(res.items.some((i) => i.shape === 'RECTANGULAR' && i.widthMm === 600)).toBe(true);
    expect(res.items.some((i) => i.shape === 'ROUND' && i.diameterMm === 250)).toBe(true);
    expect(res.items.some((i) => i.ductType === 'REDUCER' && i.shape === 'ROUND' && i.diameterMm === 315)).toBe(true);
    expect(res.items.some((i) => i.ductType === 'REDUCER' && i.note?.includes('400×300'))).toBe(true);
  });

  it('spočítá BOM délky kulatého i hranatého potrubí, tvarovky, závěsy a CSV export', () => {
    const bom = buildPlanZoneBom([
      { systemType: 'PRIVOD', ductType: 'STRAIGHT', shape: 'RECTANGULAR', widthMm: 600, heightMm: 300, lengthMm: 4500, mountHeightMm: 2700, heightRef: 'UK', ceilingHeightMm: 3500, insulationMm: 30 },
      { systemType: 'ODVOD', ductType: 'STRAIGHT', shape: 'ROUND', diameterMm: 250, lengthMm: 6000, mountHeightMm: 2800, heightRef: 'UK', ceilingHeightMm: 3500, insulationMm: 0 },
      { systemType: 'PRIVOD', ductType: 'REDUCER', shape: 'RECTANGULAR', widthMm: 600, heightMm: 300, lengthMm: 500, mountHeightMm: 2700, heightRef: 'UK', ceilingHeightMm: 3500, note: 'Přechod na Ø250' },
      { systemType: 'PRIVOD', ductType: 'ELBOW_90', shape: 'RECTANGULAR', widthMm: 600, heightMm: 300, lengthMm: 400, mountHeightMm: 2700, heightRef: 'UK', ceilingHeightMm: 3500 }
    ]);

    expect(bom.totals.rectLengthM).toBe(4.5);
    expect(bom.totals.roundLengthM).toBe(6);
    expect(bom.rectPipes[0].pieces1500).toBe(3);
    expect(bom.roundPipes[0].rods3000).toBe(2);
    expect(bom.totals.fittingCount).toBe(2);
    expect(bom.totals.hangers).toBeGreaterThan(0);
    expect(bom.totals.threadedRodM).toBeGreaterThan(0);

    const csv = bomToCsv(bom, 'W-2740');
    expect(csv).toContain('Hranaté potrubí');
    expect(csv).toContain('Kruhové potrubí (SPIRO)');
    expect(csv).toContain('Redukce / Přechod');
  });
});
