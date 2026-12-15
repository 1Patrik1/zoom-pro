/**
 * Zoom Pro Engineering Core — tvarovky a metriky komponent.
 * Kolena, přechody/redukce, mezikusy (offset), plocha plechu, hmotnost, materiálové součty.
 * Jedna implementace pro frontend i backend (přeneseno z calculations.js, sjednoceno s engine.js).
 */
import { num } from './validation.js';
import { round, ROUNDING_PRECISION } from './rounding.js';
import { mmToM } from './units.js';
import {
  computeAreaM2, computePerimeterM, computeHydraulicDiameterM,
  computeTransitionDeltaM, bendSizeMm
} from './geometry.js';
import { SHEET_RESERVE_FACTOR, STEEL_DENSITY_KGM3, WEIGHT_COEFFICIENT, estimateFasteners } from './materials.js';

/**
 * Metriky komponenty (rovný díl / koleno / přesah / přechod).
 * Vstupy v mm; výstup deterministický, zaokrouhlený podle ROUNDING_PRECISION.
 */
export function calculateComponentMetrics(rawInputs = {}) {
  const shape = rawInputs.shape === 'round' ? 'round' : 'rect';
  const componentKind = rawInputs.componentKind || 'straight';
  const width = Math.max(0, num(shape === 'round' ? rawInputs.diameter : rawInputs.width));
  const height = Math.max(0, num(shape === 'round' ? rawInputs.diameter : rawInputs.height || rawInputs.width));
  const width2 = Math.max(0, num(shape === 'round' ? (rawInputs.diameter2 || rawInputs.diameter) : (rawInputs.width2 || rawInputs.width)));
  const height2 = Math.max(0, num(shape === 'round' ? (rawInputs.diameter2 || rawInputs.diameter) : (rawInputs.height2 || rawInputs.height || rawInputs.width)));
  const length = Math.max(0, num(rawInputs.length));
  const angle = Math.min(180, Math.max(0, num(rawInputs.angle)));
  const offset = Math.max(0, num(rawInputs.offset));
  const radiusRatio = Math.max(num(rawInputs.radiusRatio, 1.0), 0.6);

  const lengthM = length / 1000;
  const offsetM = offset / 1000;
  const areaStartM2 = computeAreaM2(shape, width, height);
  const areaEndM2 = computeAreaM2(shape, width2, height2);
  const perimeterStartM = computePerimeterM(shape, width, height);
  const perimeterEndM = computePerimeterM(shape, width2, height2);
  const hydraulicDiameterM = computeHydraulicDiameterM(shape, width, height);
  const avgPerimeterM = (perimeterStartM + perimeterEndM) / 2;
  const sizeForBendMm = bendSizeMm(shape, width, height);
  const centerRadiusM = (sizeForBendMm / 1000) * radiusRatio;
  const angleRad = (Math.PI / 180) * angle;

  let centerLengthM = lengthM;
  let innerDevelopedM = lengthM;
  let outerDevelopedM = lengthM;
  let slantLengthM = lengthM;

  if (componentKind === 'elbow' && angle > 0) {
    centerLengthM = centerRadiusM * angleRad;
    const halfSizeM = sizeForBendMm / 2000;
    innerDevelopedM = Math.max((centerRadiusM - halfSizeM) * angleRad, 0);
    outerDevelopedM = (centerRadiusM + halfSizeM) * angleRad;
    slantLengthM = centerLengthM;
  }

  if (componentKind === 'offset' || componentKind === 'transition') {
    const sizeDeltaM = computeTransitionDeltaM(shape, width, height, width2, height2);
    slantLengthM = Math.sqrt(lengthM * lengthM + offsetM * offsetM + sizeDeltaM * sizeDeltaM);
    centerLengthM = Math.sqrt(lengthM * lengthM + offsetM * offsetM);
    innerDevelopedM = lengthM;
    outerDevelopedM = slantLengthM;
  }

  const shellLengthM = componentKind === 'straight' ? lengthM : (componentKind === 'elbow' ? centerLengthM : slantLengthM);
  const surfaceAreaM2 = avgPerimeterM * shellLengthM * SHEET_RESERVE_FACTOR;
  const weightKg = surfaceAreaM2 * (0.6 / 1000) * 7850 * WEIGHT_COEFFICIENT;
  const requiresAccessDoor = (componentKind === 'straight' && lengthM >= 4) || (componentKind === 'elbow' && angle >= 45) || hydraulicDiameterM >= 0.6;

  const fasteners = estimateFasteners(avgPerimeterM, shellLengthM, { shape, componentKind });

  return {
    shape, componentKind,
    width, height, width2, height2, length, angle, offset, radiusRatio,
    areaStartM2: round(areaStartM2, ROUNDING_PRECISION.areaM2),
    areaEndM2: round(areaEndM2, ROUNDING_PRECISION.areaM2),
    perimeterStartM: round(perimeterStartM, ROUNDING_PRECISION.perimeterM),
    perimeterEndM: round(perimeterEndM, ROUNDING_PRECISION.perimeterM),
    hydraulicDiameterM: round(hydraulicDiameterM, ROUNDING_PRECISION.areaM2),
    centerRadiusM: round(centerRadiusM, ROUNDING_PRECISION.lengthM),
    centerLengthM: round(centerLengthM, ROUNDING_PRECISION.lengthM),
    innerDevelopedM: round(innerDevelopedM, ROUNDING_PRECISION.lengthM),
    outerDevelopedM: round(outerDevelopedM, ROUNDING_PRECISION.lengthM),
    slantLengthM: round(slantLengthM, ROUNDING_PRECISION.lengthM),
    surfaceAreaM2: round(surfaceAreaM2, ROUNDING_PRECISION.surfaceAreaM2),
    weightKg: round(weightKg, ROUNDING_PRECISION.weightKg),
    requiresAccessDoor,
    ...fasteners
  };
}

/**
 * Mezikus mezi dvěma stejnými koleny (15–75°).
 * offset_total = 2·R·(1−cos α) + L·sin α; projected = 2·R·sin α + L·cos α.
 */
export function calculateOffsetPiece({
  shape = 'round', width = 0, height = 0, diameter = 0,
  offset = 0, angleDeg = 45, radiusRatio = 1.0, flangeAllowance = 0, totalAxialMm = null
} = {}) {
  const w = Math.max(0, shape === 'round' ? num(diameter) : num(width));
  const h = Math.max(0, shape === 'round' ? num(diameter) : num(height || width));
  const size = shape === 'round' ? w : Math.max(w, h);
  const ratio = Math.max(num(radiusRatio, 1.0), 0.6);
  const R = size * ratio;

  const alphaDeg = Math.min(Math.max(num(angleDeg, 45), 5), 75);
  const alpha = (alphaDeg * Math.PI) / 180;
  const cosA = Math.cos(alpha);
  const sinA = Math.sin(alpha);

  const twoElbowsOffset = 2 * R * (1 - cosA);
  const twoElbowsProjected = 2 * R * sinA;

  let pieceLengthMm;
  let projectedRunMm;
  const off = Math.max(0, num(offset));
  const safeFlangeAllowance = Math.max(0, num(flangeAllowance));
  const requestedAxialMm = Math.max(0, num(totalAxialMm));

  if (requestedAxialMm > twoElbowsProjected + 2 * safeFlangeAllowance) {
    pieceLengthMm = (requestedAxialMm - twoElbowsProjected - 2 * safeFlangeAllowance) / cosA;
    projectedRunMm = requestedAxialMm;
  } else if (off > twoElbowsOffset) {
    pieceLengthMm = (off - twoElbowsOffset) / sinA;
    projectedRunMm = twoElbowsProjected + pieceLengthMm * cosA;
  } else {
    pieceLengthMm = 0;
    projectedRunMm = twoElbowsProjected;
  }

  const pieceLengthNetMm = Math.max(0, pieceLengthMm - 2 * safeFlangeAllowance);
  const diagonalMm = Math.sqrt(off * off + projectedRunMm * projectedRunMm);

  const perimeterM = computePerimeterM(shape, w, h);
  const surfaceAreaM2 = perimeterM * (pieceLengthMm / 1000) * SHEET_RESERVE_FACTOR;
  const weightKg = surfaceAreaM2 * 0.6 * 7.85 * WEIGHT_COEFFICIENT; // (t[mm]·hustota[t/m³]) — kompatibilní s původní konvencí

  const elbowArcMm = R * alpha;
  const elbowSurfaceM2 = ((perimeterM * elbowArcMm) / 1000) * SHEET_RESERVE_FACTOR;
  const elbowWeightKg = elbowSurfaceM2 * 0.6 * 7.85 * WEIGHT_COEFFICIENT;

  const minimumOffsetPossibleMm = Math.round(twoElbowsOffset);
  const canRealize = pieceLengthMm > 0 || off <= twoElbowsOffset + 0.5;
  const warning = off < twoElbowsOffset
    ? `Požadovaný přesah ${off} mm je menší než minimální (${minimumOffsetPossibleMm} mm) pro ${alphaDeg}° kolena. Zvol menší úhel nebo menší R.`
    : null;

  const suggestions = [15, 30, 45, 60].map((deg) => {
    const a = (deg * Math.PI) / 180;
    const min = 2 * R * (1 - Math.cos(a));
    return { angleDeg: deg, minOffsetMm: Math.round(min), fits: off >= min };
  });

  return {
    shape, angleDeg: alphaDeg,
    inputs: { width: w, height: h, offset: off, radiusRatio: ratio, flangeAllowance: safeFlangeAllowance },
    elbowCenterRadiusMm: round(R, 1),
    elbowArcMm: round(elbowArcMm, 1),
    elbowSideMm: round(R * sinA, 1),
    elbowRunMm: round(R * (1 - cosA), 1),
    elbowSurfaceM2: round(elbowSurfaceM2, 3),
    elbowWeightKg: round(elbowWeightKg, 2),
    pieceLengthMm: round(pieceLengthMm, 1),
    pieceLengthNetMm: round(pieceLengthNetMm, 1),
    totalAxialMm: round(2 * R * sinA + pieceLengthMm * cosA + 2 * safeFlangeAllowance, 1),
    projectedRunMm: round(projectedRunMm, 1),
    diagonalMm: round(diagonalMm, 1),
    minimumOffsetPossibleMm,
    surfaceAreaM2: round(surfaceAreaM2, 3),
    weightKg: round(weightKg, 2),
    totalAssemblyWeightKg: round(weightKg + 2 * elbowWeightKg, 2),
    totalAssemblySurfaceM2: round(surfaceAreaM2 + 2 * elbowSurfaceM2, 3),
    canRealize, warning, suggestions,
    formula: `L = (offset − 2·R·(1 − cos ${alphaDeg}°)) / sin ${alphaDeg}°`
  };
}

/** Zpětná kompatibilita: 45° mezikus. */
export function calculate45OffsetPiece(params) {
  return calculateOffsetPiece({ ...params, angleDeg: 45 });
}
