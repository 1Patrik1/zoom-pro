import test from 'node:test';
import assert from 'node:assert/strict';
import { computePartMetrics, describePart, normalize3DState, DISCIPLINES, PART_TYPES } from './vzt3d-model.js';

test('round elbow, tee and reducer compute positive area and weight', () => {
  for (const part of ['elbow', 'tee', 'wye', 'cross', 'reducer', 'offset', 'damper', 'silencer', 'cap']) {
    const st = normalize3DState({ discipline: 'VZT', shape: 'KULATE', part, d: 250, d2: 160, branchD: 160, l: 800, angle: 90 });
    const m = computePartMetrics(st);
    assert.ok(m.areaM2 > 0, `expected area > 0 for round ${part}`);
    assert.ok(m.weightKg > 0, `expected weight > 0 for round ${part}`);
  }
});

test('all PWA disciplines and transition shape normalize cleanly', () => {
  assert.ok(DISCIPLINES.length >= 6);
  assert.ok(PART_TYPES.length >= 10);
  const tr = normalize3DState({ discipline: 'TOPENI', shape: 'PRECHOD', part: 'elbow', a: 500, b: 300, d: 250, l: 400 });
  assert.equal(tr.part, 'reducer');
  assert.match(describePart(tr), /Topení/);
  assert.ok(computePartMetrics(tr).areaM2 > 0.4);
});

test('offline and WebGL state stays bounded on bad input', () => {
  const st = normalize3DState({ discipline: 'INVALID', shape: 'NOPE', a: -50, d: 'abc', offsetX: 99999 });
  assert.equal(st.discipline, 'VZT');
  assert.equal(st.shape, 'KULATE');
  assert.equal(st.a, 50);
  assert.equal(st.offsetX, 1000);
});
