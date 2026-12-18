import { describe, expect, it } from 'vitest';
import DxfParser from 'dxf-parser';
import { dataUrlToUint8Array, fileUrlToText, parseDataUrl } from './planDataUrl.js';
import { convertDxfTextTo3DElements, convertPlanMarkersTo3DElements } from '../ifc/plan2dTo3d.js';

describe('planDataUrl & 2D->3D převod', () => {
  it('dekóduje base64 PDF/DXF data URL na bajty a text bez fetch()', async () => {
    const raw = 'PDF-TEST-123';
    const b64 = Buffer.from(raw, 'utf8').toString('base64');
    const url = `data:application/pdf;base64,${b64}`;

    const meta = parseDataUrl(url);
    expect(meta.mime).toBe('application/pdf');
    expect(meta.isBase64).toBe(true);

    const bytes = dataUrlToUint8Array(url);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(await fileUrlToText(url)).toBe(raw);
  });

  it('převede DXF LINE entity na 3D BIM segmenty s reálnou délkou, plochou a rotací', () => {
    const minimalDxf = [
      '0', 'SECTION', '2', 'ENTITIES',
      '0', 'LINE', '8', 'VZT',
      '10', '0', '20', '0', '30', '0',
      '11', '4000', '21', '0', '31', '0',
      '0', 'LINE', '8', 'VZT',
      '10', '4000', '20', '0', '30', '0',
      '11', '4000', '21', '3000', '31', '0',
      '0', 'ENDSEC', '0', 'EOF'
    ].join('\n');

    const res = convertDxfTextTo3DElements(minimalDxf, { discipline: 'VZT', elevationM: 3.1 }, DxfParser);
    expect(res.elements).toHaveLength(2);
    expect(res.elements[0].lengthMm).toBe(4000);
    expect(res.elements[1].lengthMm).toBe(3000);
    expect(res.elements[0].y).toBe(3.1);
    expect(res.elements[0].surfaceAreaM2).toBeGreaterThan(0);
    expect(res.elements[0].weightKg).toBeGreaterThan(0);
    expect(Math.abs(res.elements[1].rotationY)).toBeGreaterThan(1.5);
  });

  it('vygeneruje 3D trasu ze 2+ značek výkresu nad kalibrovaným 2D podkladem', () => {
    const markers = [
      { positionX: 0.1, positionY: 0.5 },
      { positionX: 0.6, positionY: 0.5 },
      { positionX: 0.6, positionY: 0.8 }
    ];
    const elems = convertPlanMarkersTo3DElements(markers, {
      widthM: 20,
      depthM: 10,
      discipline: 'VODA',
      elevationM: 2.4
    });
    expect(elems).toHaveLength(2);
    expect(elems[0].lengthMm).toBe(10000);
    expect(elems[1].lengthMm).toBe(3000);
    expect(elems[0].discipline).toBe('VODA');
  });
});
