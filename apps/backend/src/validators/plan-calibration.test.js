import { describe, it, expect } from 'vitest';
import { validators } from './request-validators.js';

describe('planCalibrationUpdate & svislé ductType validátory', () => {
  it('povolí platnou DB kalibraci a zamítne hodnoty mimo rozsah', () => {
    expect(validators.planCalibrationUpdate({ calibratedWidthM: 24.5, calibratedDepthM: 17.3, scaleDenom: 100 })).toEqual([]);
    expect(validators.planCalibrationUpdate({ calibratedWidthM: 0, calibratedDepthM: 10 }).length).toBeGreaterThan(0);
    expect(validators.planCalibrationUpdate({ calibratedWidthM: 20, calibratedDepthM: 9999 }).length).toBeGreaterThan(0);
  });

  it('povolí svislou stoupačku (RISER) a svislá kolena v planZoneCreate', () => {
    const errs = validators.planZoneCreate({
      x1: 0.2, y1: 0.2, x2: 0.3, y2: 0.3,
      code: 'P-10', label: 'Stoupačka V1',
      discipline: 'VZT', systemType: 'PRIVOD', ductType: 'RISER',
      shape: 'RECTANGULAR', widthMm: 500, heightMm: 300, lengthMm: 1200,
      mountHeightMm: 2800, heightRef: 'UK', ceilingHeightMm: 4500
    });
    expect(errs).toEqual([]);
  });
});
