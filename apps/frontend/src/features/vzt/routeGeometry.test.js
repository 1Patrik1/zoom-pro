import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildRouteLayout } from './routeGeometry.js';

const straight = (length, pathId) => ({ type: 'straight', shape: 'round', dia: 200, length, pathId });
const elbow = overrides => ({ type: 'elbow', shape: 'round', dia: 200, dir: 'left', radius: 400, angle: 90, ...overrides });
const branch = (id, overrides) => ({ type: 'branch', shape: 'round', dia: 300, branchDia: 120,
  dir: 'right', angle: 90, length: 600, branchLength: 400, id, ...overrides });
const layout = (segments, options) => buildRouteLayout(segments, { includeEndpoints: true, ...options });

function vector(actual, expected) {
  expect(actual.distanceTo(new THREE.Vector3(...expected))).toBeLessThan(1e-6);
}

function vertex(geometry, i) {
  return new THREE.Vector3().fromBufferAttribute(geometry.getAttribute('position'), i);
}

function bounds(geometry) {
  geometry.computeBoundingBox();
  return geometry.boundingBox;
}

function expectOrthonormal({ direction, right, up }) {
  expect(direction.length()).toBeCloseTo(1, 12);
  expect(right.length()).toBeCloseTo(1, 12);
  expect(up.length()).toBeCloseTo(1, 12);
  expect(direction.dot(right)).toBeCloseTo(0, 12);
  expect(direction.dot(up)).toBeCloseTo(0, 12);
  expect(right.dot(up)).toBeCloseTo(0, 12);
}

describe('buildRouteLayout', () => {
  it('sweeps a true 90° arc in world coordinates with outward normals and a matching tangent ring', () => {
    const piece = elbow();
    const result = layout([straight(1000), piece, straight(300)]);
    const endpoint = result.endpoints.get('main');
    vector(endpoint.position, [1.4, 0, -0.7]);
    vector(endpoint.direction, [0, 0, -1]);
    expect(result.parts[1].segment).toBe(piece);
    expect(result.parts[1].role).toBe('metal');
    const arc = result.parts[1].geometry;
    const next = result.parts[2].geometry;
    expect(arc).toBeInstanceOf(THREE.BufferGeometry);

    // Two antipodal vertices give the center of the 45° ring of the 90° elbow.
    const mid = vertex(arc, 9 * 32).add(vertex(arc, 9 * 32 + 16)).multiplyScalar(0.5);
    vector(mid, [1 + 0.4 * Math.SQRT1_2, 0, -0.4 * (1 - Math.SQRT1_2)]);
    const endCenter = new THREE.Vector3(1.4, 0, -0.4);
    for (let i = 0; i < 32; i++) {
      const tip = vertex(arc, 18 * 32 + i);
      expect(tip.distanceTo(vertex(next, i))).toBeLessThan(1e-6);
      expect(tip.clone().sub(endCenter).dot(endpoint.direction)).toBeCloseTo(0, 6);
      expect(tip.distanceTo(endCenter)).toBeCloseTo(0.1, 6);
    }
    const normal = new THREE.Vector3().fromBufferAttribute(arc.getAttribute('normal'), 0);
    expect(normal.dot(new THREE.Vector3(0, 0, 1))).toBeGreaterThan(0.99);
    const capNormal = new THREE.Vector3().fromBufferAttribute(arc.getAttribute('normal'), 19 * 32);
    vector(capNormal, [-1, 0, 0]);
  });

  it('uses the correct rectangular bend-plane half dimension and transports the frame through vertical', () => {
    const rect = { shape: 'rect', a: 600, b: 200 };
    const rise = elbow({ ...rect, dir: 'up', radius: 150 });
    const vertical = layout([rise]).endpoints.get('main');
    vector(vertical.position, [0.15, 0.15, 0]);
    vector(vertical.direction, [0, 1, 0]);
    vector(vertical.right, [0, 0, 1]);
    vector(vertical.up, [-1, 0, 0]);

    const sideways = elbow({ ...rect, dir: 'right', radius: 400, angle: 45 });
    const result = layout([rise, { ...straight(500), ...rect }, sideways]);
    const end = result.endpoints.get('main');
    vector(end.position, [0.15, 0.65 + 0.4 * Math.SQRT1_2, 0.4 * (1 - Math.SQRT1_2)]);
    vector(end.direction, [0, Math.SQRT1_2, Math.SQRT1_2]);
    expectOrthonormal(end);
    const box = bounds(result.parts[1].geometry);
    vector(box.min, [0.05, 0.15, -0.3]);
    vector(box.max, [0.25, 0.65, 0.3]);
    expect(() => layout([elbow({ ...rect, dir: 'left', radius: 300 })])).toThrow(/bending plane/);
    expect(() => layout([elbow({ ...rect, dir: 'down', radius: 100 })])).toThrow(/bending plane/);
  });

  it('keeps three attached, dimensioned ends and advances the main and side independently', () => {
    const tee = branch('tee');
    const result = layout([straight(1000), tee, { ...straight(200, 'tee:branch'), dia: 120 }, straight(300, 'main')]);
    expect(result.outlets.map(({ id }) => id)).toEqual(['main', 'tee:branch']);
    const end = result.endpoints;
    vector(end.get('main').position, [1.9, 0, 0]);
    vector(end.get('tee:branch').position, [1.3, 0, 0.6]);
    vector(end.get('tee:branch').direction, [0, 0, 1]);
    const fitting = result.parts.filter(part => part.segment === tee);
    expect(fitting).toHaveLength(2);
    const mainBox = bounds(fitting[0].geometry);
    const sideBox = bounds(fitting[1].geometry);
    vector(mainBox.min, [1, -0.15, -0.15]);
    vector(mainBox.max, [1.6, 0.15, 0.15]);
    vector(sideBox.min, [1.24, -0.06, 0]);
    vector(sideBox.max, [1.36, 0.06, 0.4]);
    expect(mainBox.intersectsBox(sideBox)).toBe(true);
    for (let i = 0; i < 32; i++) {
      expect(vertex(fitting[1].geometry, 32 + i).distanceTo(vertex(result.parts[3].geometry, i))).toBeLessThan(1e-6);
    }
  });

  it('lays out a 45° rectangular wye and a nested cross on its oblique child path', () => {
    const wye = branch('wye', { shape: 'rect', a: 300, b: 180, branchA: 140, branchB: 80,
      kind: 'wye', dir: 'up', angle: 45, branchLength: 500 });
    const cross = branch('cross', { kind: 'cross', pathId: 'wye:branch', dir: 'left' });
    const result = layout([wye, cross, straight(100, 'cross:opposite')]);
    expect(result.outlets.map(({ id }) => id)).toEqual(['main', 'wye:branch', 'cross:branch', 'cross:opposite']);
    const end = result.endpoints;
    const half = Math.SQRT1_2;
    vector(end.get('main').position, [0.6, 0, 0]);
    vector(end.get('wye:branch').position, [0.3 + 1.1 * half, 1.1 * half, 0]);
    vector(end.get('cross:branch').position, [0.3 + 0.8 * half, 0.8 * half, -0.4]);
    vector(end.get('cross:opposite').position, [0.3 + 0.8 * half, 0.8 * half, 0.5]);
    vector(end.get('cross:opposite').direction, [0, 0, 1]);
    const sideBox = bounds(result.parts[1].geometry);
    expect(sideBox.max.z - sideBox.min.z).toBeCloseTo(0.14, 6);
    const crossParts = result.parts.filter(part => part.segment === cross);
    expect(crossParts).toHaveLength(3);
    const crossBoxes = crossParts.map(part => bounds(part.geometry));
    expect(crossBoxes[1].intersectsBox(crossBoxes[0])).toBe(true);
    expect(crossBoxes[2].intersectsBox(crossBoxes[0])).toBe(true);
    expect(crossBoxes[1].min.z).toBeCloseTo(-0.4, 6);
    expect(crossBoxes[2].max.z).toBeCloseTo(0.4, 6);
  });

  it('preserves legacy world-Y turns, absolute up/down and joint marker dimensions', () => {
    const turn = (dir, shape = 'round') => ({ type: 'turn', dir, shape, dia: 200, a: 400, b: 200 });
    const segments = [straight(1000), turn('left', 'rect'), straight(300), turn('up'),
      straight(200), turn('right'), straight(100), turn('down'), straight(50)];
    const result = layout(segments);
    const end = result.endpoints.get('main');
    vector(end.position, [1, 0.25, -0.3]);
    vector(end.direction, [0, -1, 0]);
    const joints = result.parts.filter(part => part.role === 'joint');
    expect(joints).toHaveLength(4);
    const rect = bounds(joints[0].geometry);
    vector(rect.getCenter(new THREE.Vector3()), [1, 0, 0]);
    vector(rect.getSize(new THREE.Vector3()), [0.46, 0.46, 0.23]);
    const sphere = bounds(joints[2].geometry);
    vector(sphere.getCenter(new THREE.Vector3()), [1, 0.2, -0.3]);
    vector(sphere.getSize(new THREE.Vector3()), [0.24, 0.24, 0.24]);
    vector(layout([straight(-100), turn('right'), straight(200)]).endpoints.get('main').position, [-0.1, 0, 0.2]);
  });

  it('returns the same append targets without building meshes or requiring endpoint metadata', () => {
    const segments = [branch('cross', { kind: 'cross' }), elbow({ pathId: 'cross:branch' })];
    const result = buildRouteLayout(segments, { geometry: false });
    expect(result).toEqual({ parts: [], outlets: buildRouteLayout(segments).outlets });
    expect(result.outlets.every(({ label }) => typeof label === 'string' && label.length)).toBe(true);
    vector(layout(segments, { geometry: false }).endpoints.get('cross:branch').position, [0.7, 0, 0.8]);
  });

  it('keeps a legacy turn at the same point when inserted after an oblique elbow', () => {
    const turn = { type: 'turn', shape: 'round', dia: 200, dir: 'left' };
    const result = layout([elbow({ dir: 'up', angle: 45 }), turn, straight(300)]);
    const end = result.endpoints.get('main');
    const half = Math.SQRT1_2;
    vector(bounds(result.parts[1].geometry).getCenter(new THREE.Vector3()), [0.4 * half, 0.4 * (1 - half), 0]);
    vector(end.direction, [0, half, -half]);
    vector(end.position, [0.4 * half, 0.4 * (1 - half) + 0.3 * half, -0.3 * half]);
    expectOrthonormal(end);
  });

  it('rejects malformed dimensions, orphan paths and non-unique persisted branch IDs', () => {
    expect(() => layout([branch('x', { branchLength: 100 })])).toThrow(/branchLength/);
    expect(() => layout([branch('x', { branchDia: Infinity })])).toThrow(/branchDia/);
    expect(() => layout([branch('x', { angle: 60 })])).toThrow(/45 or 90/);
    expect(() => layout([branch('x', { dir: 'diagonal' })])).toThrow(/dir/);
    expect(() => layout([elbow({ angle: 181 })])).toThrow(/angle/);
    expect(() => layout([elbow({ radius: 99 })])).toThrow(/radius/);
    expect(() => layout([straight(200, 'x:branch'), branch('x')])).toThrow(/Unknown route path/);
    expect(() => layout([branch('x'), branch('x', { pathId: 'x:branch' })])).toThrow(/unique persisted id/);
    expect(() => layout([branch(undefined)])).toThrow(/unique persisted id/);
  });
});
