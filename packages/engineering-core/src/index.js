/**
 * Zoom Pro Engineering Core — veřejné API jednotného výpočtového jádra.
 * Jediné autoritativní místo pro VZT/HVAC výpočty — frontend i backend importují odsud.
 */
export { round, roundBy, ROUNDING_PRECISION } from './rounding.js';
export { num, validateDimensions, normalizeGeometry } from './validation.js';
export {
  mmToM, mToM, m3hToM3s, m3sToM3h, cToK
} from './units.js';
export {
  computeAreaM2, computePerimeterM, computeHydraulicDiameterM,
  hydraulicDiameterMm, computeTransitionDeltaM, bendSizeMm
} from './geometry.js';
export {
  STEEL_DENSITY_KGM3, WEIGHT_COEFFICIENT, SHEET_RESERVE_FACTOR,
  sheetWeightKg, estimateFasteners
} from './materials.js';
export {
  STANDARD_ROUND_DIAMETERS_MM, STANDARD_RECT_SIZES_MM,
  nearestStandardDiameter, nearestStandardRect,
  dimensionFromFlow, sizeDuctForFlow
} from './duct-sizing.js';
export {
  MEDIUM_PRESETS, DUCT_MATERIALS, FITTING_ZETA, AIR_PROPERTIES,
  frictionFactor, frictionFactorSwameeJain, sumFittingLossPa, calculatePressureDrop
} from './pressure-drop.js';
export {
  calculateComponentMetrics, calculateOffsetPiece, calculate45OffsetPiece
} from './fittings.js';
export {
  VERIFY_TOLERANCE, verifyComponentPayload, authoritativeComponentPayload
} from './verify.js';
