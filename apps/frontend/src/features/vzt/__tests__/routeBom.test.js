import { expect, it } from 'vitest';
import { aggregateRouteBom } from '../routeBom.js';

it('counts each junction once, combines lengths across paths and separates elbow radii and legacy markers', () => {
  const profile = { shape: 'round', dia: 200 };
  const straight = { type: 'straight', ...profile, length: 1500 };
  const elbow = { type: 'elbow', ...profile, angle: 90, radius: 200 };
  const rows = aggregateRouteBom([
    straight, { ...straight, pathId: 'second' }, elbow, { ...elbow, dir: 'up' },
    { ...elbow, radius: 300 }, { type: 'turn', ...profile, dir: 'left' },
    { type: 'branch', kind: 'cross', ...profile, angle: 90, branchDia: 160, length: 400, branchLength: 200 },
  ]);
  expect(rows.map(row => [row.name, row.qty, row.unit])).toEqual([
    ['Spiro Ø200', 3, 'm'], ['Koleno Ø200 90°', 2, 'ks'], ['Koleno Ø200 90°', 1, 'ks'],
    ['Značka směru Ø200 90°', 1, 'ks'], ['Kříž 90°', 1, 'ks'],
  ]);
  expect(rows[1].spec).toContain('R osy 200 mm');
  expect(rows[2].spec).toContain('R osy 300 mm');
  expect(rows[4].spec).toContain('2× větev Ø160');
});

it('appends optional fastener sets and gaskets using joint count = segments + 1', () => {
  const segments = [
    { type: 'straight', shape: 'rect', a: 500, b: 300, length: 2000 },
    { type: 'elbow', shape: 'rect', a: 500, b: 300, angle: 90, radius: 400 },
    { type: 'straight', shape: 'rect', a: 500, b: 300, length: 1500 },
  ];
  const base = aggregateRouteBom(segments);
  expect(base.some((r) => r.kind === 'fastener')).toBe(false);

  const withFasteners = aggregateRouteBom(segments, { includeFasteners: true });
  const fastenerRows = withFasteners.filter((r) => r.kind === 'fastener');
  expect(fastenerRows.length).toBe(3);
  expect(fastenerRows[0].qty).toBe(segments.length + 1);
  expect(fastenerRows[0].unit).toBe('sada');
  expect(fastenerRows[1].unit).toBe('m');
  expect(fastenerRows[1].qty).toBeGreaterThan(0);
  expect(fastenerRows[2].unit).toBe('kg');
  expect(fastenerRows[2].qty).toBeGreaterThan(0);

  expect(aggregateRouteBom([], { includeFasteners: true })).toEqual([]);
});
