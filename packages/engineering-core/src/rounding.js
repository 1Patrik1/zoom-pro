/**
 * Zoom Pro Engineering Core — zaokrouhlování.
 * Jediné místo, které definuje, na kolik desetinných míst se which výstup zaokrouhluje.
 * Výpočty MUSÍ být deterministické: stejné vstupy → stejné výstupy na frontendu i backendu.
 */

/** Preciznost výstupů (počet desetinných míst) — sjednoceno napříč systémem. */
export const ROUNDING_PRECISION = Object.freeze({
  areaM2: 4,        // průřezová plocha [m²]
  perimeterM: 3,    // obvod [m]
  lengthM: 3,       // délky (střednice, doměry) [m]
  surfaceAreaM2: 2, // plocha plechu [m²]
  weightKg: 2,      // hmotnost [kg]
  velocityMS: 3,    // rychlost [m/s]
  pressurePa: 2,    // tlak / tlaková ztráta [Pa]
  frictionFactor: 4,
  reynolds: 0
});

/**
 * Zaokrouhlí číslo na zadaný počet desetinných míst.
 * Vrací vždy konečné číslo; NaN/Infinity → fallback (default 0).
 */
export function round(value, digits = 2, fallback = 0) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  const factor = Math.pow(10, digits);
  return Math.round((num + Number.EPSILON) * factor) / factor;
}

/** Rychlé zaokrouhlení s precizností z ROUNDING_PRECISION. */
export function roundBy(value, key) {
  const digits = ROUNDING_PRECISION[key];
  if (digits === undefined) throw new Error(`roundBy: neznámá preciznost '${key}'`);
  return round(value, digits);
}
