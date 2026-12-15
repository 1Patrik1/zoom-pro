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
