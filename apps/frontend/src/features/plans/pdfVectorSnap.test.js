import { describe, it, expect } from 'vitest';
import { extractVectorSnapFromOperatorList, findNearestCadSnap } from './pdfVectorSnap.js';

const MOCK_OPS = {
  save: 10,
  restore: 11,
  transform: 12,
  moveTo: 13,
  lineTo: 14,
  curveTo: 15,
  curveTo2: 16,
  curveTo3: 17,
  closePath: 18,
  rectangle: 19,
  constructPath: 91
};

const MOCK_VIEWPORT = {
  width: 1000,
  height: 1000,
  convertToViewportPoint: (x, y) => [x, 1000 - y]
};

describe('pdfVectorSnap — CAD OSNAP extrakce z PDF operatorListu (pdfjs v6 i legacy)', () => {
  it('extrahuje úsečky, rohy a středy z pdfjs v6 interleaved Float32Array constructPath včetně CTM transformace', () => {
    const buf = new Float32Array([
      MOCK_OPS.moveTo, 100, 200,
      MOCK_OPS.lineTo, 500, 200,
      MOCK_OPS.lineTo, 500, 600
    ]);
    const opList = {
      fnArray: [MOCK_OPS.save, MOCK_OPS.transform, MOCK_OPS.constructPath, MOCK_OPS.restore],
      argsArray: [
        [],
        [1, 0, 0, 1, 50, 0], // posun +50 po X
        [20, [buf], [100, 200, 500, 600]],
        []
      ]
    };

    const res = extractVectorSnapFromOperatorList(opList, MOCK_OPS, MOCK_VIEWPORT);
    expect(res.segments.length).toBe(2);
    expect(res.snapPoints.length).toBeGreaterThanOrEqual(5); // 3 rohy + 2 středy

    // Roh (150, 200) -> viewport (150, 800) -> norm (0.15, 0.80)
    const snap = findNearestCadSnap({ x: 0.154, y: 0.796 }, res.snapPoints, { radiusNorm: 0.015 });
    expect(snap).not.toBeNull();
    expect(snap.kind).toBe('endpoint');
    expect(snap.x).toBeCloseTo(0.15, 3);
    expect(snap.y).toBeCloseTo(0.8, 3);
  });

  it('podporuje i starší formát [ops, coords] a rectangle', () => {
    const opList = {
      fnArray: [MOCK_OPS.constructPath],
      argsArray: [[[MOCK_OPS.rectangle], [200, 300, 300, 200]]]
    };
    const res = extractVectorSnapFromOperatorList(opList, MOCK_OPS, MOCK_VIEWPORT);
    expect(res.segments.length).toBe(4);
    const mid = findNearestCadSnap({ x: 0.352, y: 0.701 }, res.snapPoints, { radiusNorm: 0.015 });
    expect(mid).not.toBeNull();
  });
});
