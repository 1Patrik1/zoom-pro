/**
 * Zoom Pro Engineering Core — hmotnosti a materiálové součty.
 */
import { num } from './validation.js';
import { round } from './rounding.js';

/** Hustota konstrukční oceli / plechu [kg/m³]. */
export const STEEL_DENSITY_KGM3 = 7850;

/** Empirický koeficient hmotnosti plechovky (svařování, překryvy, zesílení odečteno). */
export const WEIGHT_COEFFICIENT = 0.9;

/** Rezerva plechu na zápočet a rány (×1.15). */
export const SHEET_RESERVE_FACTOR = 1.15;

/** Hmotnost plechové skořepiny [kg] z plochy [m²] a tloušťky [mm]. */
export function sheetWeightKg(surfaceAreaM2, thicknessMm = 0.6) {
  const area = Math.max(0, num(surfaceAreaM2));
  const t = Math.max(0, num(thicknessMm, 0.6)) / 1000;
  return area * t * STEEL_DENSITY_KGM3 * WEIGHT_COEFFICIENT;
}

/** Odhad spojovacího materiálu z obvodu a délky skořepiny. */
export function estimateFasteners(avgPerimeterM, shellLengthM, { shape = 'rect', componentKind = 'straight' } = {}) {
  const per = Math.max(0, num(avgPerimeterM));
  const len = Math.max(0, num(shellLengthM));
  return {
    estimatedScrews: Math.max(8, Math.ceil(per * 12)),
    estimatedTapeM: round(per * (componentKind === 'straight' ? 1 : 1.5), 2),
    estimatedRivets: Math.max(0, Math.ceil(per * 8)),
    estimatedSealantKg: round((shape === 'round' ? 0.15 : 0.22) * len, 2)
  };
}
