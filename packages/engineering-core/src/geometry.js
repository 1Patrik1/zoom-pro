/**
 * Zoom Pro Engineering Core — geometrie průřezů a potrubí.
 * Konvence: rozměry na vstupu v mm, výsledky v m / m².
 */
import { num } from './validation.js';
import { round, ROUNDING_PRECISION } from './rounding.js';
import { mmToM } from './units.js';

/** Plocha průřezu [m²] z rozměrů v mm. */
export function computeAreaM2(shape, widthMm, heightMm) {
  const widthM = Math.max(0, mmToM(num(widthMm)));
  if (!widthM) return 0;
  if (shape === 'round') return (Math.PI * widthM * widthM) / 4;
  const heightM = Math.max(0, mmToM(num(heightMm)));
  if (!heightM) return 0;
  return widthM * heightM;
}

/** Obvod průřezu [m] (rozvin plechu na jednotku délky) z rozměrů v mm. */
export function computePerimeterM(shape, widthMm, heightMm) {
  const widthM = Math.max(0, mmToM(num(widthMm)));
  if (!widthM) return 0;
  if (shape === 'round') return Math.PI * widthM;
  const heightM = Math.max(0, mmToM(num(heightMm)));
  if (!heightM) return 0;
  return 2 * (widthM + heightM);
}

/** Hydraulický průměr [m] — Dh = 4A/P. */
export function computeHydraulicDiameterM(shape, widthMm, heightMm) {
  const area = computeAreaM2(shape, widthMm, heightMm);
  const perimeter = computePerimeterM(shape, widthMm, heightMm);
  if (!area || !perimeter) return 0;
  return (4 * area) / perimeter;
}

/** Hydraulický průměr přímo v mm (pro frontend zobrazení). */
export function hydraulicDiameterMm(shape, aMm, bMm) {
  const a = Math.max(0, num(aMm));
  const b = Math.max(0, num(bMm));
  if (shape === 'round') return a;
  if (!a || !b) return 0;
  return (2 * a * b) / (a + b);
}

/** Rozměrový krok přechodu / redukce [m] mezi počátečním a koncovým průřezem. */
export function computeTransitionDeltaM(shape, widthMm, heightMm, width2Mm, height2Mm) {
  if (shape === 'round') return Math.abs((num(width2Mm) - num(widthMm)) / 2000);
  const dw = Math.abs((Math.max(0, num(width2Mm)) - Math.max(0, num(widthMm))) / 2000);
  const dh = Math.abs((Math.max(0, num(height2Mm)) - Math.max(0, num(heightMm))) / 2000);
  return Math.sqrt(dw * dw + dh * dh);
}

/** Řídící rozměr pro ohyb (kruhový → průměr, hranatý → větší strana) v mm. */
export function bendSizeMm(shape, widthMm, heightMm) {
  return shape === 'round' ? num(widthMm) : Math.max(num(widthMm), num(heightMm));
}

export { round, ROUNDING_PRECISION };
