import { describe, expect, it } from 'vitest';
import DxfParser from 'dxf-parser';
import { parseDuctSize, parseElevationM, normalizeAnnotationText } from './planAnnotations.js';
import { convertDxfTextTo3DElements } from './plan2dTo3d.js';

describe('planAnnotations — čtení anotací z výkresu', () => {
  it('rozezná rozměry potrubí, výšky montáže, strop i podlaží z textů výkresu', () => {
    expect(normalizeAnnotationText('%%c400')).toBe('ø400');
    expect(parseDuctSize(normalizeAnnotationText('Ø 400'))).toEqual({ shape: 'round', diameterMm: 400 });
    expect(parseDuctSize(normalizeAnnotationText('VZT 500 x 300'))).toEqual({ shape: 'rect', widthMm: 500, heightMm: 300 });
    expect(parseDuctSize(normalizeAnnotationText('VLH +2.800'))).toBeNull();
    expect(parseElevationM(normalizeAnnotationText('VLH +2.800'))).toBe(2.8);
    expect(parseElevationM(normalizeAnnotationText('výška stropu 3,20'))).toBe(3.2);
    expect(parseElevationM(normalizeAnnotationText('1. NP'))).toBeNull();
  });

  it('vybuduje 3D trasu s rozměry z anotací, výškou montáže a stavební strukturou z DXF', () => {
    const dxf = [
      '0', 'SECTION', '2', 'ENTITIES',
      // trasa: vodorovný úsek 6 m s anotací Ø400 a výškou montáže
      '0', 'LINE', '8', 'VZT', '10', '0', '20', '0', '30', '0', '11', '6000', '21', '0', '31', '0',
      '0', 'TEXT', '8', 'VZT', '10', '3000', '20', '300', '30', '0', '40', '100', '1', 'Ø400',
      '0', 'TEXT', '8', 'VZT', '10', '500', '20', '-500', '30', '0', '40', '100', '1', 'VLH +2.800',
      // svislý úsek 6 m bez anotace rozměru (použije výchozí profil disciplíny)
      '0', 'LINE', '8', 'VZT', '10', '0', '20', '0', '30', '0', '11', '0', '21', '-6000', '31', '0',
      // stavební struktura: strop, podlaží, kruhový sloup, stěna
      '0', 'TEXT', '8', 'ARCHI', '10', '5500', '20', '5600', '30', '0', '40', '120', '1', 'VÝŠKA STROPU 3.20',
      '0', 'TEXT', '8', 'ARCHI', '10', '5500', '20', '5900', '30', '0', '40', '120', '1', '1. NP',
      '0', 'CIRCLE', '8', 'ARCHI', '10', '9000', '20', '2000', '30', '0', '40', '250',
      '0', 'LWPOLYLINE', '8', 'ARCHI', '90', '4', '70', '1',
      '10', '0', '20', '4000', '10', '8000', '20', '4000', '10', '8000', '20', '4300', '10', '0', '20', '4300',
      '0', 'ENDSEC', '0', 'EOF',
    ].join('\n');

    const res = convertDxfTextTo3DElements(dxf, { discipline: 'VZT', elevationM: 2.8 }, DxfParser);

    // trasa: rozměr z anotací + výška montáže
    expect(res.elements).toHaveLength(2);
    expect(res.elements[0].diameterMm).toBe(400);
    expect(res.elements[0].shape).toBe('ROUND');
    expect(res.elements[0].y).toBe(2.8);
    // úsek bez anotace si ponechá výchozí profil disciplíny
    expect(res.elements[1].shape).toBe('RECTANGULAR');
    expect(res.elements[1].widthMm).toBe(500);
    expect(res.elements[1].heightMm).toBe(300);
    expect(res.elements[1].y).toBe(2.8);

    // stavební kontext
    expect(res.planInfo.ceilingHeightM).toBe(3.2);
    expect(res.planInfo.mountingElevationsM).toEqual([2.8]);
    expect(res.planInfo.storyLevels).toEqual([1]);
    expect(res.planInfo.ductSizeAnnotationCount).toBe(1);
    expect(res.planInfo.columnCount).toBe(1);
    expect(res.planInfo.wallCount).toBe(1);

    // struktura: kruhový sloup r=250 mm → Ø500, stěna 300×8000, výška dle stropu
    expect(res.structure).toHaveLength(2);
    const column = res.structure.find((item) => item.kind === 'column');
    const wall = res.structure.find((item) => item.kind === 'wall');
    expect(column.discipline).toBe('STRUKTURA');
    expect(column.name).toBe('Sloup Ø500');
    expect(column.y).toBe(1.6);
    expect(wall.name).toBe('Stěna 300×8000');
    expect(wall.lengthMm).toBe(8000);
    expect(wall.heightMm).toBe(3200);
    expect(wall.rotationY).toBe(0);

    // stavební struktura jde do 3D spolu s trasou (konzument je jeden seznam elementů)
    expect([...res.elements, ...res.structure].every((item) => item.guid && Number.isFinite(item.x))).toBe(true);
  });
});
