/**
 * Zoom Pro Engineering Core — převody jednotek.
 * Konvence systému: uživatelské vstupy v mm, m³/h; interní výpočty v m, m³/s, Pa.
 */

const MM_PER_M = 1000;
const SECONDS_PER_HOUR = 3600;

/** mm → m (bezpečně, nečíselné vstupy → fallback). */
export function mmToM(mm, fallback = 0) {
  const v = Number(mm);
  return Number.isFinite(v) ? v / MM_PER_M : fallback;
}

/** m → mm. */
export function mToM(m, fallback = 0) {
  const v = Number(m);
  return Number.isFinite(v) ? v * MM_PER_M : fallback;
}

/** m³/h → m³/s. */
export function m3hToM3s(flowM3h, fallback = 0) {
  const v = Number(flowM3h);
  return Number.isFinite(v) ? v / SECONDS_PER_HOUR : fallback;
}

/** m³/s → m³/h. */
export function m3sToM3h(flowM3s, fallback = 0) {
  const v = Number(flowM3s);
  return Number.isFinite(v) ? v * SECONDS_PER_HOUR : fallback;
}

/** Pevný převod teploty °C → K (pro budoucí rozšíření). */
export function cToK(c) {
  return Number(c) + 273.15;
}
