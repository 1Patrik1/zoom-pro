/**
 * Zoom Pro Engineering Core — normalizované řady rozměrů potrubí.
 * Přeneseno z apps/frontend/src/features/vzt/constants.js (EN 1505 / EN 1506 / EN 12237).
 */

/** EN 1506 / EN 12237 — řady kruhových průměrů [mm]. */
export const STANDARD_ROUND_DIAMETERS_MM = Object.freeze([
  63, 80, 100, 125, 140, 160, 180, 200, 224, 250, 280, 315,
  355, 400, 450, 500, 560, 630, 710, 800, 900, 1000, 1120, 1250
]);

/** EN 1505 — základní řada hranatých rozměrů [mm]. */
export const STANDARD_RECT_SIZES_MM = Object.freeze([
  100, 150, 200, 250, 300, 400, 500, 600, 700, 800, 900, 1000, 1200, 1400, 1600, 2000
]);

/** Nejbližší standardní kruhový průměr [mm]. */
export function nearestStandardDiameter(mm) {
  const target = Number(mm);
  if (!Number.isFinite(target) || target <= 0) return STANDARD_ROUND_DIAMETERS_MM[0];
  return STANDARD_ROUND_DIAMETERS_MM.reduce((prev, curr) =>
    (Math.abs(curr - target) < Math.abs(prev - target) ? curr : prev));
}

/** Nejbližší standardní hranatý rozměr [mm]. */
export function nearestStandardRect(mm) {
  const target = Number(mm);
  if (!Number.isFinite(target) || target <= 0) return STANDARD_RECT_SIZES_MM[0];
  return STANDARD_RECT_SIZES_MM.reduce((prev, curr) =>
    (Math.abs(curr - target) < Math.abs(prev - target) ? curr : prev));
}
