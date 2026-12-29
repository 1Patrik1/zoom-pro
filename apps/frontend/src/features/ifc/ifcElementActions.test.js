import { describe, it, expect } from 'vitest';
import { applyElementPatch, buildConnectedElement, buildDuplicatedElement } from './ifcElementActions.js';

describe('ifcElementActions (3D pohyb, rotace, změna UK a navazování tras)', () => {
  it('přepočítá UK/OSA/OK výšku, plochu i hmotnost po posunu a změně rozměru', () => {
    const updated = applyElementPatch(
      { guid: 'E1', discipline: 'VZT', shape: 'RECTANGULAR', widthMm: 500, heightMm: 300, lengthMm: 2000, x: 1, y: 2.8, z: 0, ceilingHeightMm: 3500 },
      { x: 1.5, ukMm: 2600, widthMm: 600, heightMm: 400, lengthMm: 3000 }
    );
    expect(updated.x).toBe(1.5);
    expect(updated.ukMm).toBe(2600);
    expect(updated.osaMm).toBe(2800);
    expect(updated.okMm).toBe(3000);
    expect(updated.hangerLengthMm).toBe(500);
    expect(updated.y).toBeCloseTo(2.8, 3);
    expect(updated.surfaceAreaM2).toBe(6);
  });

  it('připojí navazující trasu a koleno 90° přesně na konec původního prvku', () => {
    const base = { guid: 'E1', discipline: 'VZT', shape: 'RECTANGULAR', widthMm: 500, heightMm: 300, lengthMm: 2000, x: 0, y: 2.8, z: 0, rotationY: 0 };
    const straight = buildConnectedElement(base, 'STRAIGHT', 2);
    expect(straight.x).toBeCloseTo(2.0, 2);
    expect(straight.z).toBeCloseTo(0, 2);
    expect(straight.rotationY).toBe(0);

    const elbow = buildConnectedElement(base, 'ELBOW_90', 3);
    expect(elbow.ductType).toBe('ELBOW_90');
    expect(elbow.rotationY).toBeCloseTo(Math.PI / 2, 3);

    const dup = buildDuplicatedElement(base, 4);
    expect(dup.x).toBeCloseTo(0.6, 2);
    expect(dup.guid).not.toBe(base.guid);
  });
});
