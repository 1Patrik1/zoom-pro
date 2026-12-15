/**
 * Zoom Pro Engineering Core — serverová verifikace výpočtů.
 * Backend NIKDY nesmí důvěřovat hodnotám (plocha, hmotnost, spotřební materiál)
 * zaslaným klientem: vždy je přepočítá a porovná s tolerancí.
 */
import { calculateComponentMetrics } from './fittings.js';
import { validateDimensions } from './validation.js';

/** Relativní tolerance shody (zaokrouhlení na 2 desetinná místa dává ±0.005; bereme 1 %). */
export const VERIFY_TOLERANCE = 0.01;

function closeEnough(a, b, tolerance = VERIFY_TOLERANCE) {
  const x = Number(a);
  const y = Number(b);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (x === 0 && y === 0) return true;
  return Math.abs(x - y) <= tolerance * Math.max(Math.abs(x), Math.abs(y), 1e-9);
}

/**
 * Ověří payload z klienta proti přepočtu v engineering-core.
 * Vrací { valid, recomputed, mismatches[] }.
 * Kritické veličiny: surfaceArea, weight (+ odhady šroubů, pásky, nýtů, tmelu).
 */
export function verifyComponentPayload(payload = {}) {
  const dimCheck = validateDimensions({
    width: payload.width, height: payload.height,
    length: payload.length, angle: payload.angle
  });
  const recomputed = calculateComponentMetrics({
    shape: payload.shape === 'round' ? 'round' : 'rect',
    componentKind: payload.componentKind || inferComponentKind(payload.note || payload.type || ''),
    width: payload.width, height: payload.height,
    width2: payload.width2, height2: payload.height2,
    diameter: payload.diameter, diameter2: payload.diameter2,
    length: payload.length, angle: payload.angle, offset: payload.offset,
    radiusRatio: payload.radiusRatio
  });

  const mismatches = [];
  const checks = [
    ['surfaceArea', payload.surfaceArea, recomputed.surfaceAreaM2],
    ['weight', payload.weight, recomputed.weightKg],
    ['estimatedScrews', payload.estimatedScrews, recomputed.estimatedScrews],
    ['estimatedTapeM', payload.estimatedTapeM, recomputed.estimatedTapeM],
    ['estimatedRivets', payload.estimatedRivets, recomputed.estimatedRivets],
    ['estimatedSealantKg', payload.estimatedSealantKg, recomputed.estimatedSealantKg]
  ];
  for (const [field, submitted, expected] of checks) {
    if (submitted == null) continue; // pole klient neposlal — backend použije přepočet
    if (!closeEnough(submitted, expected)) {
      mismatches.push({ field, submitted, expected });
    }
  }

  return {
    valid: mismatches.length === 0 && (!dimCheck || dimCheck.valid),
    geometryErrors: dimCheck.valid ? [] : dimCheck.errors,
    mismatches,
    recomputed
  };
}

/** Best-effort odvození druhu komponenty z typu/noty uložené klientem. */
function inferComponentKind(text) {
  const t = String(text).toLowerCase();
  if (t.includes('koleno') || t.includes('elbow')) return 'elbow';
  if (t.includes('přechod') || t.includes('redukce') || t.includes('transition')) return 'transition';
  if (t.includes('přesah') || t.includes('offset')) return 'offset';
  return 'straight';
}

/**
 * Politika backendu: vždy přepočítat kritické hodnoty na serveru a použít PŘEPOČÍTANÉ
 * hodnoty (deterministické jádro). Nesouhlas se zaznamená do auditu.
 */
export function authoritativeComponentPayload(payload = {}) {
  const verification = verifyComponentPayload(payload);
  const r = verification.recomputed;
  return {
    ...payload,
    surfaceArea: r.surfaceAreaM2,
    weight: r.weightKg,
    estimatedScrews: r.estimatedScrews,
    estimatedTapeM: r.estimatedTapeM,
    estimatedRivets: r.estimatedRivets,
    estimatedSealantKg: r.estimatedSealantKg,
    requiresAccessDoor: r.requiresAccessDoor,
    _verification: {
      valid: verification.valid,
      mismatchedFields: verification.mismatches.map((m) => m.field),
      geometryErrors: verification.geometryErrors
    }
  };
}
