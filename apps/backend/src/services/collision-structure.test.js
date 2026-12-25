import { describe, expect, it } from 'vitest';
import { checkStructureCollisions } from './collisions.service.js';
import { validateStructureCollisionCheck } from '../validators/collision-structure.js';

describe('checkStructureCollisions & validator', () => {
  it('validuje vstupy fail-closed (typy, rozsahy souřadnic a dimenzí)', () => {
    expect(validateStructureCollisionCheck({ elements: [], structure: [] })).toEqual([]);
    expect(validateStructureCollisionCheck({ elements: null, structure: [] }).length).toBeGreaterThan(0);
    expect(validateStructureCollisionCheck({ elements: [{ x: 20000 }], structure: [] }).length).toBeGreaterThan(0);
    expect(validateStructureCollisionCheck({ elements: [{ widthMm: -10 }], structure: [] }).length).toBeGreaterThan(0);
  });

  it('detekuje přímý průnik trasy se sloupem jako CRITICAL', () => {
    const elements = [
      { guid: 'VZT-1', discipline: 'VZT', name: 'Přívod Ø400', shape: 'ROUND', diameterMm: 400, lengthMm: 4000, x: 0, y: 2.8, z: 0, rotationY: 0 }
    ];
    const structure = [
      { guid: 'STR-1', discipline: 'STRUKTURA', name: 'Sloup Ø500', widthMm: 500, heightMm: 3500, lengthMm: 500, x: 0.5, y: 1.75, z: 0, rotationY: 0 }
    ];
    const res = checkStructureCollisions(elements, structure);
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      kind: 'STRUCTURE_CLASH',
      severity: 'CRITICAL',
      elementGuid: 'VZT-1',
      structureGuid: 'STR-1',
    });
  });

  it('detekuje těsné přiblížení v toleranci poloviny profilu jako WARNING', () => {
    const elements = [
      { guid: 'VZT-2', discipline: 'VZT', shape: 'RECTANGULAR', widthMm: 600, heightMm: 400, lengthMm: 2000, x: 0, y: 2.5, z: 0, rotationY: 0 }
    ];
    const structure = [
      { guid: 'STR-2', discipline: 'STRUKTURA', widthMm: 400, heightMm: 3500, lengthMm: 400, x: 0, y: 1.75, z: 0.65, rotationY: 0 }
    ];
    const res = checkStructureCollisions(elements, structure);
    expect(res).toHaveLength(1);
    expect(res[0].severity).toBe('WARNING');
    expect(res[0].toleranceM).toBeCloseTo(0.3, 3);
    expect(res[0].clearanceM).toBeCloseTo(0.15, 3);
  });

  it('ignoruje bezpečně vzdálené prvky a přeskočí STRUKTURA vs STRUKTURA', () => {
    const elements = [
      { guid: 'VZT-3', discipline: 'VZT', shape: 'ROUND', diameterMm: 200, lengthMm: 1000, x: 5, y: 2.8, z: 5 },
      { guid: 'STR-SELF', discipline: 'STRUKTURA', widthMm: 500, heightMm: 3000, lengthMm: 500, x: 0, y: 1.5, z: 0 }
    ];
    const structure = [
      { guid: 'STR-1', discipline: 'STRUKTURA', widthMm: 500, heightMm: 3000, lengthMm: 500, x: 0, y: 1.5, z: 0 }
    ];
    expect(checkStructureCollisions(elements, structure)).toEqual([]);
  });
});
