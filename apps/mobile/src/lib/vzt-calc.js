// Sjednoceno 1:1 s packages/engineering-core (EN 1505 / EN 1506 / EN 12237 / EN 13779 / Colebrook-White)

export const STANDARD_ROUND_DIAMETERS_MM = [
  63, 80, 100, 125, 140, 160, 180, 200, 224, 250, 280, 315,
  355, 400, 450, 500, 560, 630, 710, 800, 900, 1000, 1120, 1250
];

export const MEDIUM_PRESETS = {
  vzt: { label: 'VZT / vzduch', density: 1.2, viscosity: 1.81e-5, roughness: 0.00015, maxVel: 5 },
  water: { label: 'Voda', density: 998, viscosity: 0.001, roughness: 0.000045, maxVel: 1.5 },
  heating: { label: 'Topení', density: 983, viscosity: 0.00047, roughness: 0.000045, maxVel: 1.0 }
};

export const DUCT_MATERIALS = {
  galvanized_steel: { label: 'Pozinkovaný plech', roughnessM: 0.00009 },
  spiro: { label: 'Spiro', roughnessM: 0.00015 },
  stainless_steel: { label: 'Nerez', roughnessM: 0.000015 },
  aluminum: { label: 'Hliník', roughnessM: 0.00003 },
  pvc: { label: 'PVC / plast', roughnessM: 0.000007 },
  flexible_duct: { label: 'Flexi hadice', roughnessM: 0.003 }
};

export const VELOCITY_CATEGORIES = {
  main_duct: { label: 'Hlavní tah (4–8 m/s)', min: 4, max: 8 },
  branch_duct: { label: 'Odbočka (2–5 m/s)', min: 2, max: 5 },
  terminal_duct: { label: 'Před koncovkou (1.5–3 m/s)', min: 1.5, max: 3 },
  low_noise: { label: 'Tichý provoz (1–2.5 m/s)', min: 1, max: 2.5 }
};

export const STEEL_DENSITY_KGM3 = 7850;
export const WEIGHT_COEFFICIENT = 0.9;

function num(v, fb = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
}

export function round(v, digits = 2) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  const f = Math.pow(10, digits);
  return Math.round((n + Number.EPSILON) * f) / f;
}

export function computeAreaM2(shape, aMm, bMm) {
  const a = Math.max(0, num(aMm)) / 1000;
  if (!a) return 0;
  if (shape === 'round') return (Math.PI * a * a) / 4;
  const b = Math.max(0, num(bMm)) / 1000;
  return a * b;
}

export function computePerimeterM(shape, aMm, bMm) {
  const a = Math.max(0, num(aMm)) / 1000;
  if (!a) return 0;
  if (shape === 'round') return Math.PI * a;
  const b = Math.max(0, num(bMm)) / 1000;
  return b > 0 ? 2 * (a + b) : 0;
}

export function computeHydraulicDiameterM(shape, aMm, bMm) {
  const area = computeAreaM2(shape, aMm, bMm);
  const perim = computePerimeterM(shape, aMm, bMm);
  return area > 0 && perim > 0 ? (4 * area) / perim : 0;
}

export function computeEquivalentDiameterMm(aMm, bMm) {
  const a = Math.max(0, num(aMm));
  const b = Math.max(0, num(bMm));
  if (!a || !b) return 0;
  return (1.3 * Math.pow(a * b, 0.625)) / Math.pow(a + b, 0.25);
}

export function frictionFactorColebrook(reynolds, roughnessM, dhM) {
  if (reynolds <= 0) return 0;
  if (reynolds < 2300) return 64 / Math.max(reynolds, 1);
  const relRough = roughnessM / Math.max(dhM, 0.001);
  let lambda = 0.02;
  for (let i = 0; i < 30; i++) {
    const rhs = -2 * Math.log10(relRough / 3.7 + 2.51 / (reynolds * Math.sqrt(lambda)));
    const next = 1 / (rhs * rhs);
    if (Math.abs(next - lambda) < 1e-6) return next;
    lambda = next;
  }
  return lambda;
}

export function recommendedSpiroMm(flowM3h, maxVelocityMs) {
  const q = Math.max(0, num(flowM3h)) / 3600;
  const vMax = Math.max(0.2, num(maxVelocityMs, 5));
  const rawMm = Math.sqrt((4 * q) / (Math.PI * vMax)) * 1000;
  return STANDARD_ROUND_DIAMETERS_MM.find((d) => d >= rawMm) || STANDARD_ROUND_DIAMETERS_MM[STANDARD_ROUND_DIAMETERS_MM.length - 1];
}

export function calculatePressureDropMobile({
  medium = 'vzt',
  shape = 'round',
  diameter = 250,
  width = 400,
  height = 200,
  flowM3h = 800,
  lengthM = 10,
  material = 'galvanized_steel',
  zetaSum = 0,
  sheetThicknessMm = 0.8
} = {}) {
  const preset = MEDIUM_PRESETS[medium] || MEDIUM_PRESETS.vzt;
  const mat = medium === 'vzt' ? (DUCT_MATERIALS[material] || DUCT_MATERIALS.galvanized_steel) : null;
  const eps = mat ? mat.roughnessM : preset.roughness;

  const w = shape === 'round' ? Math.max(0, num(diameter)) : Math.max(0, num(width));
  const h = shape === 'round' ? w : Math.max(0, num(height));
  const area = computeAreaM2(shape, w, h);
  const perim = computePerimeterM(shape, w, h);
  const dh = computeHydraulicDiameterM(shape, w, h);
  const q = Math.max(0, num(flowM3h)) / 3600;
  const velocity = area > 0 ? q / area : 0;
  const reynolds = preset.viscosity > 0 ? (preset.density * velocity * dh) / preset.viscosity : 0;
  const lambda = frictionFactorColebrook(reynolds, eps, dh);
  const dynamicPressurePa = 0.5 * preset.density * velocity * velocity;
  const L = Math.max(0, num(lengthM));
  const frictionPerMeterPa = dh > 0 ? lambda * (1 / dh) * dynamicPressurePa : 0;
  const straightLossPa = frictionPerMeterPa * L;
  const fittingLossPa = Math.max(0, num(zetaSum)) * dynamicPressurePa;
  const totalLossPa = straightLossPa + fittingLossPa;

  const surfaceAreaM2 = perim * L;
  const tM = Math.max(0, num(sheetThicknessMm, 0.8)) / 1000;
  const weightCoreKg = surfaceAreaM2 * tM * STEEL_DENSITY_KGM3 * WEIGHT_COEFFICIENT;
  const weightPureKg = surfaceAreaM2 * tM * STEEL_DENSITY_KGM3;

  return {
    areaM2: round(area, 4),
    hydraulicDiameterMm: round(dh * 1000, 1),
    equivalentDiameterMm: shape === 'rect' ? Math.round(computeEquivalentDiameterMm(w, h)) : Math.round(w),
    velocityMs: round(velocity, 3),
    reynolds: Math.round(reynolds),
    frictionFactor: round(lambda, 4),
    dynamicPressurePa: round(dynamicPressurePa, 2),
    frictionPerMeterPa: round(frictionPerMeterPa, 2),
    straightLossPa: round(straightLossPa, 2),
    fittingLossPa: round(fittingLossPa, 2),
    totalLossPa: round(totalLossPa, 2),
    surfaceAreaM2: round(surfaceAreaM2, 2),
    weightCoreKg: round(weightCoreKg, 2),
    weightPureKg: round(weightPureKg, 2)
  };
}

// 1:1 shodne s packages/engineering-core/src/fittings.js -> calculateOffsetPiece
export function calculateOffsetPieceMobile({
  shape = 'rect',
  diameter = 250,
  width = 400,
  height = 200,
  offset = 350,
  angleDeg = 45,
  radiusRatio = 1.0,
  flangeAllowance = 0
} = {}) {
  const w = Math.max(0, shape === 'round' ? num(diameter) : num(width));
  const h = Math.max(0, shape === 'round' ? num(diameter) : num(height || width));
  const size = shape === 'round' ? w : Math.max(w, h);
  const ratio = Math.max(num(radiusRatio, 1.0), 0.6);
  const R = Math.max(size * ratio, 50);
  const alphaDeg = Math.min(Math.max(num(angleDeg, 45), 5), 75);
  const alpha = (alphaDeg * Math.PI) / 180;
  const cosA = Math.cos(alpha);
  const sinA = Math.sin(alpha);
  const twoElbowsOffset = 2 * R * (1 - cosA);
  const off = Math.max(0, num(offset));
  const flange = Math.max(0, num(flangeAllowance));

  const pieceLengthMm = off > twoElbowsOffset ? (off - twoElbowsOffset) / sinA : 0;
  const pieceLengthNetMm = Math.max(0, pieceLengthMm - 2 * flange);
  const projectedRunMm = 2 * R * sinA + pieceLengthMm * cosA;
  const minOffsetMm = Math.round(twoElbowsOffset);
  const warning = off < twoElbowsOffset
    ? `Požadované vyosení ${off} mm je menší než minimum dvou ${alphaDeg}° kolen (${minOffsetMm} mm). Zvol menší úhel.`
    : null;

  return {
    elbowCenterRadiusMm: Math.round(R),
    minimumOffsetPossibleMm: minOffsetMm,
    pieceLengthMm: round(pieceLengthMm, 1),
    pieceLengthNetMm: round(pieceLengthNetMm, 1),
    projectedRunMm: round(projectedRunMm, 1),
    warning
  };
}
