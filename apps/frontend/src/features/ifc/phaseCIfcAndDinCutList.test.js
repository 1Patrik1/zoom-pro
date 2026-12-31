import { describe, it, expect } from 'vitest';
import { exportElementsToIfcStep, makeIfcGlobalId } from './ifcStepExporter.js';
import { buildDin18379CutList, cutListToCsv, matchCutListToInventory, selectFlangeProfile, selectSheetThicknessMm } from '../vzt/din18379CutList.js';

describe('ifcStepExporter — validní IFC4 STEP (ISO-10303-21) export z 3D BIM modelu', () => {
  it('vygeneruje 22-znaková GlobalId a kompletní IFC4 model včetně stoupačky, kolena, klapky a anemostatu', () => {
    expect(makeIfcGlobalId('TEST-001')).toHaveLength(22);

    const ifc = exportElementsToIfcStep([
      { guid: 'E1', code: 'P-01', discipline: 'VZT', systemType: 'PRIVOD', ductType: 'STRAIGHT', shape: 'RECTANGULAR', widthMm: 600, heightMm: 400, lengthMm: 3000, x: 0, y: 2.8, z: 0, rotationY: 0, surfaceAreaM2: 6, weightKg: 46.8 },
      { guid: 'E2', code: 'P-02', discipline: 'VZT', systemType: 'PRIVOD', ductType: 'RISER', shape: 'RECTANGULAR', widthMm: 600, heightMm: 400, lengthMm: 1500, x: 1.5, y: 3.5, z: 0, rotationY: 0 },
      { guid: 'E3', code: 'P-03', discipline: 'VZT', systemType: 'PRIVOD', ductType: 'ELBOW_90_UP', shape: 'ROUND', diameterMm: 250, lengthMm: 300, x: 1.5, y: 2.8, z: 0, rotationY: 0 },
      { guid: 'E4', code: 'P-04', discipline: 'VZT', systemType: 'ODVOD', ductType: 'DAMPER', shape: 'ROUND', diameterMm: 160, lengthMm: 260, x: 2, y: 2.5, z: 1, rotationY: 0 },
      { guid: 'E5', code: 'P-05', discipline: 'VZT', systemType: 'PRIVOD', ductType: 'DIFFUSER', shape: 'ROUND', diameterMm: 160, lengthMm: 200, x: 3, y: 2.2, z: 1, rotationY: 0 }
    ], { projectName: 'Hala Liberec VZT' });

    expect(ifc.startsWith('ISO-10303-21;')).toBe(true);
    expect(ifc).toContain("FILE_SCHEMA(('IFC4'));");
    expect(ifc).toContain('IFCPROJECT(');
    expect(ifc).toContain('IFCBUILDINGSTOREY(');
    expect(ifc).toContain('IFCDUCTSEGMENT(');
    expect(ifc).toContain('IFCDUCTFITTING(');
    expect(ifc).toContain('IFCDAMPER(');
    expect(ifc).toContain('IFCAIRTERMINAL(');
    expect(ifc).toContain('IFCRECTANGLEPROFILEDEF(');
    expect(ifc).toContain('IFCCIRCLEPROFILEDEF(');
    expect(ifc).toContain("'Pset_ZoomProVzt'");
    expect(ifc.trim().endsWith('END-ISO-10303-21;')).toBe(true);
  });
});

describe('din18379CutList — výrobní nářez DIN 18379 a kontrola skladu (StockCheck)', () => {
  it('správně rozloží 18,5 m hranatého potrubí 600×400 a 4 m SPIRO Ø180 + určí plech, příruby P20/P30 a závěsy', () => {
    expect(selectSheetThicknessMm(300)).toBe(0.7);
    expect(selectSheetThicknessMm(600)).toBe(0.8);
    expect(selectSheetThicknessMm(1200)).toBe(1.0);
    expect(selectFlangeProfile(600)).toBe('P20');
    expect(selectFlangeProfile(1200)).toBe('P30');

    const cut = buildDin18379CutList([
      { guid: '1', discipline: 'VZT', ductType: 'STRAIGHT', shape: 'RECTANGULAR', widthMm: 600, heightMm: 400, lengthMm: 18500, hangerLengthMm: 600 },
      { guid: '2', discipline: 'VZT', ductType: 'STRAIGHT', shape: 'ROUND', diameterMm: 180, lengthMm: 4000, hangerLengthMm: 800 },
      { guid: '3', discipline: 'VZT', ductType: 'DAMPER', shape: 'RECTANGULAR', widthMm: 1200, heightMm: 500, lengthMm: 260 }
    ]);

    const rectRow = cut.straightRows.find((r) => r.dimLabel === '600×400');
    expect(rectRow.fullPieces).toBe(12);
    expect(rectRow.remPieces).toEqual([500]);
    expect(rectRow.cutBreakdown).toContain('12×1500 mm');
    expect(rectRow.cutBreakdown).toContain('500 mm');
    expect(cut.accessories.flangesP20).toBe(14);
    expect(cut.accessories.flangesP30).toBe(2);
    expect(cut.accessories.spiroCouplers).toBe(2);

    const stock = matchCutListToInventory(cut, [
      { id: 'i1', name: 'Potrubí SPIRO d180', quantity: 6, unit: 'm', purchasePrice: 220 },
      { id: 'i2', name: 'Přírubový profil P20', quantity: 10, unit: 'ks', purchasePrice: 95 },
      { id: 'i3', name: 'Závitová tyč M8 2m', quantity: 50, unit: 'ks', purchasePrice: 35 }
    ]);

    expect(stock.rows.find((r) => r.name.includes('Ø180'))?.status).toBe('OK');
    expect(stock.rows.find((r) => r.id === 'req-p20')?.status).toBe('PARTIAL');
    expect(stock.rows.find((r) => r.id === 'req-p20')?.missingQty).toBe(4);
    expect(stock.rows.find((r) => r.id === 'req-p30')?.status).toBe('MISSING');

    const csv = cutListToCsv(cut, stock, 'Test zakázka');
    expect(csv).toContain('12×1500 mm');
    expect(csv).toContain('PARTIAL');
  });
});
