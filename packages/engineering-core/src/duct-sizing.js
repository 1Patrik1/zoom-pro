/**
 * Zoom Pro Engineering Core — dimenzování průřezů podle průtoku a rychlosti.
 * Sjednocuje dřívější calculateDimensionFromFlow (calculations.js) a sizeDuctForFlow (engine.js).
 */
import { num } from './validation.js';
import { round } from './rounding.js';
import { m3hToM3s } from './units.js';
import { STANDARD_ROUND_DIAMETERS_MM, STANDARD_RECT_SIZES_MM, nearestStandardDiameter, nearestStandardRect } from './standards.js';

/**
 * Surové rozměry z průtoku a cílové rychlosti (bez normalizace na EN řady).
 * Vrací průměr kruhového + hranatý rozměr s daným poměrem stran + ekvivalentní průměr.
 */
export function dimensionFromFlow({ flowM3h, targetVelocity, aspectRatio = 2 }) {
  const flowM3s = m3hToM3s(flowM3h);
  const velocity = Math.max(num(targetVelocity), 0.1);
  const areaRequiredM2 = flowM3s / velocity;
  const diameterM = Math.sqrt((4 * areaRequiredM2) / Math.PI);
  const ratio = Math.max(num(aspectRatio, 2), 1);
  const rectHeightM = Math.sqrt(areaRequiredM2 / ratio);
  const rectWidthM = rectHeightM * ratio;
  // Ekvivalentní průměr hybnosti (hydrodynamický průměr obdélníku)
  const equivalentRoundM = rectWidthM + rectHeightM > 0
    ? (1.3 * Math.pow(rectWidthM * rectHeightM, 0.625)) / Math.pow(rectWidthM + rectHeightM, 0.25)
    : 0;

  return {
    flowM3h: Math.max(0, num(flowM3h)),
    targetVelocity: velocity,
    areaRequiredM2: round(areaRequiredM2, 4),
    roundDiameterMm: Math.round(diameterM * 1000),
    rectWidthMm: Math.round((rectWidthM * 1000) / 50) * 50,
    rectHeightMm: Math.round((rectHeightM * 1000) / 50) * 50,
    equivalentRoundMm: Math.round(equivalentRoundM * 1000)
  };
}

/**
 * Návrh normalizovaného průřezu (EN 1505 / EN 1506 řady).
 * round → nejbližší standardní průměr; rect → pevná výška (fixedDim) × nejbližší standardní šířka.
 */
export function sizeDuctForFlow({ shape = 'round', flowM3h, maxVelocity = 5, fixedDim = null } = {}) {
  const Q = m3hToM3s(flowM3h);
  const v = Math.max(num(maxVelocity), 0.5);
  const areaNeeded = Q / v;

  if (shape === 'round') {
    const dRawMm = Math.sqrt((4 * areaNeeded) / Math.PI) * 1000;
    const dStd = nearestStandardDiameter(dRawMm);
    const areaActual = (Math.PI * (dStd / 1000) ** 2) / 4;
    const vActual = Q / areaActual;
    return {
      shape, diameterMm: dStd,
      rawDiameterMm: round(dRawMm, 1),
      areaM2: round(areaActual, 4),
      velocityMs: round(vActual, 2),
      flowM3h: Math.max(0, num(flowM3h))
    };
  }

  const bMm = Math.max(50, fixedDim === null ? 250 : num(fixedDim, 250));
  const aRawMm = (areaNeeded / (bMm / 1000)) * 1000;
  const aStd = nearestStandardRect(aRawMm);
  const areaActual = (aStd / 1000) * (bMm / 1000);
  const vActual = Q / areaActual;
  return {
    shape, widthMm: aStd, heightMm: bMm,
    rawWidthMm: round(aRawMm, 1),
    areaM2: round(areaActual, 4),
    velocityMs: round(vActual, 2),
    flowM3h: Math.max(0, num(flowM3h))
  };
}

export { STANDARD_ROUND_DIAMETERS_MM, STANDARD_RECT_SIZES_MM, nearestStandardDiameter, nearestStandardRect };
