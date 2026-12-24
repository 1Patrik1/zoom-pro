import { describe, expect, it } from 'vitest';
import { validators } from './request-validators.js';

describe('project validators GPS coordinates (M03)', () => {
  it('accepts valid boundary coordinates including zero', () => {
    expect(validators.projectCreate({ name: 'Stavba A', lat: 0, lng: 0, radius: 100 })).toEqual([]);
    expect(validators.projectCreate({ name: 'Stavba B', lat: -90, lng: 180, radius: 0 })).toEqual([]);
    expect(validators.projectCreate({ name: 'Stavba C', lat: 50.7671, lng: 15.0562, radius: 250 })).toEqual([]);
  });

  it('rejects out-of-range latitude and longitude', () => {
    const errors = validators.projectCreate({ name: 'Stavba X', lat: 91, lng: -181, radius: 100 });
    expect(errors).toEqual(expect.arrayContaining([
      expect.stringContaining('lat'),
      expect.stringContaining('lng')
    ]));
  });

  it('rejects non-numeric coordinates', () => {
    const errors = validators.projectCreate({ name: 'Stavba Y', lat: 'abc', lng: 'xyz', radius: 100 });
    expect(errors.length).toBeGreaterThanOrEqual(2);
  });
});
