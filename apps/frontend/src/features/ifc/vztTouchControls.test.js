import { describe, it, expect } from 'vitest';
import {
  clampCameraRadius,
  computePinchPanDelta,
  computeTwoPointerMetrics,
  getTapThreshold
} from './vztTouchControls.js';

describe('vztTouchControls — multi-touch pinch-zoom, 2-finger pan a práh ťuknutí pro tablety', () => {
  it('použije větší toleranci pohybu prstu pro touch/pen než pro myš', () => {
    expect(getTapThreshold('touch')).toBeGreaterThan(getTapThreshold('mouse'));
    expect(getTapThreshold('pen')).toBeGreaterThan(getTapThreshold('mouse'));
  });

  it('správně spočítá přiblížení (pinch-out) i současný 2-prstový posun (pan)', () => {
    const start = computeTwoPointerMetrics({ x: 100, y: 200 }, { x: 200, y: 200 });
    const spreadAndShift = computeTwoPointerMetrics({ x: 80, y: 230 }, { x: 280, y: 230 });
    const res = computePinchPanDelta(start, spreadAndShift, 20);

    expect(res.radius).toBeLessThan(20); // roztažení prstů = přiblížení
    expect(res.panDx).toBeCloseTo(30, 3);
    expect(res.panDy).toBeCloseTo(30, 3);
  });

  it('bezpečně drží poloměr kamery v rozsahu 1,5 až 90 m i při extrémním gestu', () => {
    const a = computeTwoPointerMetrics({ x: 100, y: 100 }, { x: 105, y: 100 });
    const b = computeTwoPointerMetrics({ x: 100, y: 100 }, { x: 900, y: 100 });
    expect(computePinchPanDelta(a, b, 1.6).radius).toBeGreaterThanOrEqual(1.5);
    expect(clampCameraRadius(0.1)).toBe(1.5);
    expect(clampCameraRadius(500)).toBe(90);
  });
});
