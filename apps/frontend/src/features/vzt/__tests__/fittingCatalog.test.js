import { describe, expect, it } from 'vitest';
import {
  filterHvacFittings, getHvacFittingVariant, HVAC_CATALOG_CATEGORIES, HVAC_FITTING_CATALOG,
  toHvacComponentPreset, toHvacRouteSegment,
} from '../fittingCatalog.js';

describe('built-in HVAC fittings', () => {
  const variants = HVAC_FITTING_CATALOG.flatMap((family) => family.variants);

  it('has stable unique IDs and a valid size set for every category and profile', () => {
    expect(Object.keys(HVAC_CATALOG_CATEGORIES)).toHaveLength(13);
    expect(HVAC_FITTING_CATALOG).toHaveLength(78);
    expect(new Set(HVAC_FITTING_CATALOG.map((family) => family.id)).size).toBe(78);
    expect(variants).toHaveLength(962);
    expect(new Set(variants.map((variant) => variant.id)).size).toBe(962);
    for (const family of HVAC_FITTING_CATALOG) {
      expect(HVAC_CATALOG_CATEGORIES[family.category]).toBeTruthy();
      expect(family.variants.length).toBeGreaterThan(0);
      for (const variant of family.variants) {
        expect(getHvacFittingVariant(variant.id)).toEqual({ family, variant });
        expect(Object.values(variant.parameters).every((value) => Number.isFinite(value) && value > 0)).toBe(true);
        if (family.shape !== 'HRANATE') expect(variant.parameters.diameter).toBeGreaterThan(0);
        if (family.shape !== 'KULATE') {
          expect(variant.parameters.width).toBeGreaterThan(0);
          expect(variant.parameters.height).toBeGreaterThan(0);
        }
      }
    }
  });

  it('expands the catalog with fasteners and assembly parts that stay out of 3D geometry and routes', () => {
    const fasteners = HVAC_FITTING_CATALOG.filter(({ category }) => category === 'fastener');
    expect(fasteners).toHaveLength(9);
    expect(fasteners.every(({ type }) => type === null)).toBe(true);
    const boltHits = filterHvacFittings({ category: 'fastener', query: 'sroubova 200' })
      .flatMap(({ variants: matches }) => matches.map(({ id }) => id));
    expect(boltHits[0]).toBe('flange-bolt-set:200');
    expect(getHvacFittingVariant('flange-bolt-set:200').variant.parameters)
      .toEqual({ diameter: 200, boltM: 8, count: 8 });
    expect(getHvacFittingVariant('flange-bolt-set:630').variant.parameters)
      .toEqual({ diameter: 630, boltM: 12, count: 16 });
    expect(toHvacComponentPreset('flange-bolt-set:200')).toBeNull();
    expect(toHvacRouteSegment('flange-bolt-set:200', 'up')).toBeNull();
    const roofHits = filterHvacFittings({ category: 'accessories', query: 'stresni prechod' })
      .flatMap(({ variants: matches }) => matches.map(({ id }) => id));
    expect(roofHits[0]).toBe('roof-penetration:80');
  });

  it('filters by family metadata and matched sizes, including Czech accents and dimension notation', () => {
    expect(filterHvacFittings({ category: 'elbow', shape: 'KULATE', query: 'kruhove 45° Ø 200' })
      .flatMap(({ variants: matches }) => matches.map(({ id }) => id))).toEqual(['round-elbow-45:200']);
    expect(filterHvacFittings({ category: 'duct', shape: 'HRANATE', query: 'rovne 500 × 300' })
      .flatMap(({ variants: matches }) => matches.map(({ id }) => id))).toEqual(['rect-duct:500x300']);
    const numeric = filterHvacFittings({ category: 'duct', shape: 'HRANATE', query: '200' })[0];
    expect(numeric.variants.map(({ id }) => id)).toEqual(['rect-duct:200x150', 'rect-duct:300x200']);
    expect(filterHvacFittings({ category: 'acoustic', query: 'neexistujici' })).toEqual([]);
  });

  it('returns only recognized component geometry and never invents meshes for catalog-only items', () => {
    expect(variants.filter(({ id }) => toHvacComponentPreset(id))).toHaveLength(338);
    expect(toHvacComponentPreset('rect-round-transition:600x400-355')).toEqual({
      medium: 'VZT', type: 'Redukce', shape: 'PRECHOD', width: 600, height: 400, diameter: 355, length: 350,
    });
    for (const family of HVAC_FITTING_CATALOG.filter(({ kind }) => kind === 'wye' || kind === 'cross')) {
      for (const { id } of family.variants) expect(toHvacComponentPreset(id)).toBeNull();
    }
    expect(toHvacComponentPreset('round-fire-damper:200')).toBeNull();
    expect(toHvacComponentPreset('not-a-catalog-id')).toBeNull();
  });

  it('keeps both straight segment payloads unchanged and maps only supported families', () => {
    const segments = variants.map(({ id }) => toHvacRouteSegment(id, 'up')).filter(Boolean);
    expect(segments.filter(({ type }) => type === 'straight')).toHaveLength(25);
    expect(segments.filter(({ type }) => type === 'elbow')).toHaveLength(125);
    expect(segments.filter(({ type }) => type === 'branch')).toHaveLength(82);
    expect([toHvacRouteSegment('spiro:200'), toHvacRouteSegment('rect-duct:500x300')]).toEqual([
      { type: 'straight', shape: 'round', dia: 200, length: 1000 },
      { type: 'straight', shape: 'rect', a: 500, b: 300, length: 1000 },
    ]);
    for (const id of ['round-elbow-45:200', 'y-branch:200', 'round-reducer:250-200', 'round-saddle:200', 'not-a-catalog-id']) {
      expect(toHvacRouteSegment(id)).toBeNull();
      expect(toHvacRouteSegment(id, 'invalid')).toBeNull();
    }
    expect(toHvacRouteSegment('round-saddle:200', 'left')).toBeNull();
    expect(toHvacRouteSegment('round-reducer:250-200', 'left')).toBeNull();
  });

  it.each([15, 30, 45, 60, 90])('maps round and rectangular %s° elbows with default or custom radius', (angle) => {
    expect(toHvacRouteSegment(`round-elbow-${angle}:200`, 'right')).toEqual({
      type: 'elbow', shape: 'round', dia: 200, dir: 'right', angle, radius: 200,
    });
    expect(toHvacRouteSegment(`rect-elbow-${angle}:500x300`, 'down', { radius: 151 })).toEqual({
      type: 'elbow', shape: 'rect', a: 500, b: 300, dir: 'down', angle, radius: 151,
    });
  });

  it('uses strict direction-specific lower bounds and an inclusive maximum for centerline radius', () => {
    for (const [id, direction, lower] of [
      ['round-elbow-45:200', 'up', 100], ['round-elbow-45:200', 'left', 100],
      ['rect-elbow-90:500x300', 'left', 250], ['rect-elbow-90:500x300', 'right', 250],
      ['rect-elbow-90:500x300', 'up', 150], ['rect-elbow-90:500x300', 'down', 150],
    ]) {
      for (const radius of [lower - 1, lower, 100000.1, NaN, Infinity, '', '400', null]) {
        expect(toHvacRouteSegment(id, direction, { radius })).toBeNull();
      }
      expect(toHvacRouteSegment(id, direction, { radius: lower + 0.01 }).radius).toBe(lower + 0.01);
      expect(toHvacRouteSegment(id, direction, { radius: 100000 }).radius).toBe(100000);
    }
  });

  it('maps regular and reduced tees and preserves stable IDs for round wyes and crosses', () => {
    expect(toHvacRouteSegment('round-tee:250-250', 'left')).toEqual({
      type: 'branch', kind: 'tee', shape: 'round', dia: 250, dir: 'left', angle: 90, branchDia: 250, length: 500, branchLength: 250,
    });
    expect(toHvacRouteSegment('round-reduced-tee:250-224', 'right')).toEqual({
      type: 'branch', kind: 'tee', shape: 'round', dia: 250, dir: 'right', angle: 90, branchDia: 224, length: 500, branchLength: 250,
    });
    expect(toHvacRouteSegment('rect-tee:500x300-500x300', 'up')).toEqual({
      type: 'branch', kind: 'tee', shape: 'rect', a: 500, b: 300, dir: 'up', angle: 90, branchA: 500, branchB: 300, length: 1000, branchLength: 500,
    });
    expect(toHvacRouteSegment('rect-reduced-tee:500x300-400x250', 'down')).toEqual({
      type: 'branch', kind: 'tee', shape: 'rect', a: 500, b: 300, dir: 'down', angle: 90, branchA: 400, branchB: 250, length: 1000, branchLength: 500,
    });
    expect(toHvacRouteSegment('y-branch:200', 'up')).toEqual({
      type: 'branch', kind: 'wye', shape: 'round', dia: 200, dir: 'up', angle: 45, branchDia: 200, length: 400, branchLength: 300,
    });
    expect(toHvacRouteSegment('cross:200', 'down')).toEqual({
      type: 'branch', kind: 'cross', shape: 'round', dia: 200, dir: 'down', angle: 90, branchDia: 200, length: 400, branchLength: 200,
    });
  });
});
