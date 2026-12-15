/**
 * Zoom Pro Engineering Core — tlakové ztráty.
 * Sjednocuje dřívější calculatePressureDrop (calculations.js) a pressureDropSegment (engine.js)
 * do jediné implementace: laminární 64/Re, turbulentní Colebrook (iteračně) + Swamee–Jain
 * pro přímý výpočet, místní ztráty přes ζ součty nebo přímé Pa na tvarovce.
 */
import { num } from './validation.js';
import { round, ROUNDING_PRECISION } from './rounding.js';
import { m3hToM3s } from './units.js';
import { computeAreaM2, computeHydraulicDiameterM } from './geometry.js';
import { dimensionFromFlow } from './duct-sizing.js';

/** Vlastnosti médií (20 °C, 101 325 Pa). */
export const MEDIUM_PRESETS = Object.freeze({
  vzt: { label: 'VZT / vzduch', density: 1.2, viscosity: 1.81e-5, roughness: 0.00015, designVelocity: 4.5, recommendedVelocity: 'hlavní tah 4–6 m/s, odbočky 2–4 m/s' },
  water: { label: 'Voda', density: 998, viscosity: 0.001, roughness: 0.000045, designVelocity: 1.2, recommendedVelocity: '0.8–1.8 m/s' },
  heating: { label: 'Topení', density: 983, viscosity: 0.00047, roughness: 0.000045, designVelocity: 0.8, recommendedVelocity: '0.4–1.2 m/s' }
});

/** Drsnost materiálů potrubí [m]. */
export const DUCT_MATERIALS = Object.freeze({
  galvanized_steel: { label: 'Pozinkovaný plech', roughnessM: 0.00009 },
  stainless_steel: { label: 'Nerez', roughnessM: 0.000015 },
  aluminum: { label: 'Hliník', roughnessM: 0.00003 },
  pvc: { label: 'PVC / plast', roughnessM: 0.000007 },
  flexible_duct: { label: 'Flexi hadice', roughnessM: 0.003 },
  spiro: { label: 'Spiro', roughnessM: 0.00015 }
});

/** ζ hodnoty typových tvarovek (VDI 2087 / ASHRAE). Filtry jsou přímo Pa. */
export const FITTING_ZETA = Object.freeze({
  elbow_90_round: 0.30, elbow_45_round: 0.15, elbow_90_rect: 0.35, elbow_45_rect: 0.20,
  tee_branch: 1.20, tee_straight: 0.30, reducer: 0.20, expansion: 0.35,
  entry: 1.00, outlet: 1.00, damper_open: 0.20,
  filter_g4: 50, filter_f7: 120, filter_h13: 250
});

/** Vlastnosti vzduchu 20 °C. */
export const AIR_PROPERTIES = Object.freeze({
  densityKgM3: 1.2041,
  dynamicViscosityPaS: 1.825e-5,
  kinematicViscosityM2S: 1.516e-5,
  specificHeatJkgK: 1005
});

/** Součinitel tření λ: laminární 64/Re, turbulentní Colebrook iteračně. */
export function frictionFactor(reynolds, roughnessM, dhM) {
  if (reynolds < 2300) return 64 / Math.max(reynolds, 1);
  const relRough = roughnessM / (dhM || 0.001);
  let lambda = 0.02;
  for (let i = 0; i < 30; i++) {
    const rhs = -2 * Math.log10(relRough / 3.7 + 2.51 / (reynolds * Math.sqrt(lambda)));
    const next = 1 / (rhs * rhs);
    if (Math.abs(next - lambda) < 1e-6) return next;
    lambda = next;
  }
  return lambda;
}

/** Swamee–Jain explicitní vzorec (používaný pro rychlé ověření / srnutí s Colebrookem). */
export function frictionFactorSwameeJain(reynolds, roughnessM, dhM) {
  if (reynolds < 2300) return 64 / Math.max(reynolds, 1);
  const rel = roughnessM / (dhM || 0.001);
  return 0.25 / Math.pow(Math.log10(rel / 3.7 + 5.74 / Math.pow(reynolds, 0.9)), 2);
}

/** Součet ζ z položek [{type|zeta, count}] nebo přímé ztráty [{paDirect, count}]. */
export function sumFittingLossPa(fittings, dynamicPressurePa) {
  return (fittings || []).reduce((acc, f) => {
    const count = Math.max(0, num(f.count, 1));
    if (f.paDirect != null) return acc + Math.max(0, num(f.paDirect)) * count;
    const zeta = f.zeta != null ? num(f.zeta) : (FITTING_ZETA[f.type] || 0);
    return acc + Math.max(0, zeta) * count * dynamicPressurePa;
  }, 0);
}

/**
 * Kompletní výpočet tlakové ztráty úseku. Rozměry v mm, průtok m³/h, délka m.
 * Jediná implementace pro frontend i backend.
 */
export function calculatePressureDrop({
  medium = 'vzt',
  shape = 'round',
  width, height, diameter,
  flowM3h,
  lengthM = 0,
  material = null,
  elbows90 = 0, elbows45 = 0, tees = 0, valves = 0, reducers = 0,
  fittings = [],
  roughness = null
} = {}) {
  const preset = MEDIUM_PRESETS[medium] || MEDIUM_PRESETS.vzt;
  const mat = material ? (DUCT_MATERIALS[material] || DUCT_MATERIALS.galvanized_steel) : null;
  const eps = Math.max(0, roughness != null ? num(roughness) : (mat ? mat.roughnessM : preset.roughness));

  const dimWidth = Math.max(0, shape === 'round' ? num(diameter) : num(width));
  const dimHeight = Math.max(0, shape === 'round' ? num(diameter) : num(height || width));
  const area = computeAreaM2(shape, dimWidth, dimHeight);
  const dh = computeHydraulicDiameterM(shape, dimWidth, dimHeight);
  const flowM3s = m3hToM3s(flowM3h);
  const velocity = area > 0 ? flowM3s / area : 0;
  const reynolds = preset.viscosity > 0 ? (preset.density * velocity * dh) / preset.viscosity : 0;

  let frictionFactorValue = 0;
  if (reynolds > 0 && reynolds < 2300) {
    frictionFactorValue = 64 / reynolds;
  } else if (reynolds >= 2300 && dh > 0) {
    frictionFactorValue = frictionFactorSwameeJain(reynolds, eps, dh);
  }

  const dynamicPressurePa = 0.5 * preset.density * velocity * velocity;
  const safeLengthM = Math.max(0, num(lengthM));
  const straightLossPa = dh > 0 ? frictionFactorValue * (safeLengthM / dh) * dynamicPressurePa : 0;

  // Zjednodušené ζ pro pojmenované počty tvarovek (zpětná kompatibilita s původním API)
  const zetaTotal = 0.9 * Math.max(0, num(elbows90)) + 0.4 * Math.max(0, num(elbows45))
    + 1.8 * Math.max(0, num(tees)) + 0.2 * Math.max(0, num(valves)) + 0.25 * Math.max(0, num(reducers));
  const namedLossPa = zetaTotal * dynamicPressurePa;
  const listLossPa = sumFittingLossPa(fittings, dynamicPressurePa);
  const fittingLossPa = namedLossPa + listLossPa;
  const totalLossPa = straightLossPa + fittingLossPa;

  let recommendation = 'Rychlost je v přijatelném rozsahu.';
  if (medium === 'vzt' && velocity > 7) recommendation = 'Rychlost je vysoká, čekej vyšší hluk i tlakovou ztrátu.';
  if ((medium === 'water' || medium === 'heating') && velocity > 2) recommendation = 'Rychlost je pro kapalinu vysoká, zvaž větší dimenzi.';
  if ((medium === 'water' || medium === 'heating') && velocity < 0.25) recommendation = 'Rychlost je nízká, může hrozit špatné odvzdušnění / přenos.';

  return {
    medium, shape,
    areaM2: round(area, ROUNDING_PRECISION.areaM2),
    hydraulicDiameterM: round(dh, ROUNDING_PRECISION.areaM2),
    velocityMS: round(velocity, ROUNDING_PRECISION.velocityMS),
    reynolds: Math.round(reynolds),
    frictionFactor: round(frictionFactorValue, ROUNDING_PRECISION.frictionFactor),
    dynamicPressurePa: round(dynamicPressurePa, ROUNDING_PRECISION.pressurePa),
    straightLossPa: round(straightLossPa, ROUNDING_PRECISION.pressurePa),
    fittingLossPa: round(fittingLossPa, ROUNDING_PRECISION.pressurePa),
    totalLossPa: round(totalLossPa, ROUNDING_PRECISION.pressurePa),
    totalLossPerMeterPa: safeLengthM > 0 ? round(totalLossPa / safeLengthM, ROUNDING_PRECISION.pressurePa) : 0,
    zetaTotal: round(zetaTotal, 2),
    recommendedVelocity: preset.recommendedVelocity,
    recommendation
  };
}
