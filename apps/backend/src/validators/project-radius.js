export const PROJECT_RADIUS_ERROR = 'radius musí být číslo od 0 do 1000 m včetně';

export function parseProjectRadius(value) {
  if (typeof value !== 'number' && (typeof value !== 'string'
    || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()))) return null;
  const radius = Number(value);
  return Number.isFinite(radius) && radius >= 0 && radius <= 1000 ? radius : null;
}
