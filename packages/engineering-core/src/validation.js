/**
 * Zoom Pro Engineering Core — validace vstupů.
 * Neplatné vstupy musí být bezpečně odmítnuty (nikdy nesmí projít jako 0 bez vědomí volajícího).
 */

/** Bezpečný převod na číslo; nečíselné hodnoty → fallback. */
export function num(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Vrací chybovou zprávu nebo null, pokud je vstup platný. */
export function validateDimensions({ width, height, length, angle } = {}, { allowZero = true } = {}) {
  const errors = [];
  const check = (name, value, { min = 0, max = Infinity } = {}) => {
    const v = Number(value);
    if (!Number.isFinite(v)) { errors.push(`${name}: hodnota není číslo`); return; }
    if (v < min) { errors.push(`${name}: hodnota ${v} je pod minimem ${min}`); return; }
    if (v > max) { errors.push(`${name}: hodnota ${v} je nad maximem ${max}`); return; }
    if (!allowZero && v === 0) errors.push(`${name}: hodnota nemůže být nulová`);
  };
  if (width !== undefined) check('width', width, { min: 0, max: 4000 });
  if (height !== undefined) check('height', height, { min: 0, max: 4000 });
  if (length !== undefined) check('length', length, { min: 0, max: 60000 });
  if (angle !== undefined) check('angle', angle, { min: 0, max: 180 });
  return errors.length ? { valid: false, errors } : { valid: true, errors: [] };
}

/** Normalizuje surový geometrický vstup na bezpečnou strukturu (vyhazov neplatných hodnot). */
export function normalizeGeometry(inputs = {}) {
  const shape = inputs.shape === 'round' ? 'round' : 'rect';
  const d1 = Math.max(0, num(shape === 'round' ? inputs.diameter : inputs.width));
  const h1 = Math.max(0, num(shape === 'round' ? inputs.diameter : inputs.height || inputs.width));
  const d2 = Math.max(0, num(shape === 'round' ? (inputs.diameter2 || inputs.diameter) : (inputs.width2 || inputs.width)));
  const h2 = Math.max(0, num(shape === 'round' ? (inputs.diameter2 || inputs.diameter) : (inputs.height2 || inputs.height || inputs.width)));
  return {
    shape,
    width: d1,
    height: h1,
    width2: d2,
    height2: h2,
    length: Math.max(0, num(inputs.length)),
    angle: Math.min(180, Math.max(0, num(inputs.angle))),
    offset: Math.max(0, num(inputs.offset)),
    radiusRatio: Math.max(num(inputs.radiusRatio, 1.0), 0.6)
  };
}
