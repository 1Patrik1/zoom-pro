// Zoom Pro — VZT výpočetní engine podle EU norem (P0 sjednocení).
// Dimenzování a tlakové ztráty delegují do engineering-core (jedna implementace).
// Návrhové pomůcky (větrání místností, tepelné zátěže) zůstávají zde — nemají duplikát.
import { calculatePressureDrop } from '../../../../../packages/engineering-core/src/index.js';
import {
  AIR_PROPERTIES, DUCT_MATERIALS, IDA_CATEGORIES, BUILDING_TYPES, ROOM_TYPES,
  SOLAR_GAIN_WM2, HEAT_LOSS_COEFF_WKM3,
} from './constants.js';

export {
  sizeDuctForFlow,
} from '../../../../../packages/engineering-core/src/index.js';

function n(v, fb = 0) { const p = Number(v); return Number.isFinite(p) ? p : fb; }
function r(v, d = 2) { return Number(Number(v).toFixed(d)); }

// ---- Tlaková ztráta úseku (třecí + místní) — delegace do jádra, mapování původních klíčů ----
export function pressureDropSegment({
  shape = 'round', diameterMm = 0, widthMm = 0, heightMm = 0,
  lengthM = 1, flowM3h = 0, material = 'galvanized_steel', fittings = [],
} = {}) {
  const core = calculatePressureDrop({
    shape,
    diameter: diameterMm,
    width: widthMm,
    height: heightMm,
    flowM3h,
    lengthM,
    material,
    fittings,
  });
  return {
    shape,
    dhMm: r(core.hydraulicDiameterM * 1000, 1),
    areaM2: core.areaM2,
    velocityMs: core.velocityMS,
    reynolds: core.reynolds,
    frictionFactor: core.frictionFactor,
    dynamicPressurePa: core.dynamicPressurePa,
    frictionPa: core.straightLossPa,
    localPa: core.fittingLossPa,
    totalPa: core.totalLossPa,
  };
}

// ---- Průtok potřebný pro místnost ----
export function requiredAirflowM3h({
  areaM2, heightM, occupants = 0, ida = 'IDA2', roomType = null, buildingType = null,
}) {
  const A = Math.max(0, n(areaM2)), H = Math.max(0, n(heightM));
  const volume = A * H;

  let ach = 4;
  if (roomType && ROOM_TYPES[roomType]) ach = ROOM_TYPES[roomType].achRec;
  else if (buildingType && BUILDING_TYPES[buildingType]) ach = BUILDING_TYPES[buildingType].achDefault;

  const byAch = volume * ach;

  const idaCfg = IDA_CATEGORIES[ida] || IDA_CATEGORIES.IDA2;
  const byIda = occupants * idaCfg.perPersonM3h + A * idaCfg.perM2M3h;

  const design = Math.max(byAch, byIda);
  return {
    volumeM3: r(volume, 2),
    achUsed: ach,
    byAchM3h: Math.round(byAch),
    byIdaM3h: Math.round(byIda),
    designFlowM3h: Math.round(design),
    driver: byIda >= byAch ? 'IDA (EN 13779)' : 'ACH (typ místnosti)',
    idaCategory: ida,
  };
}

// ---- Tepelná zátěž místnosti (chlazení + topení) — zjednodušený návrh ----
export function roomThermalLoads({
  areaM2, heightM, buildingType = 'office', orientation = 'S', outdoorWinterC = -12, indoorC = 22,
}) {
  const A = Math.max(0, n(areaM2)), H = Math.max(0, n(heightM));
  const bt = BUILDING_TYPES[buildingType] || BUILDING_TYPES.office;
  const peopleW = A * bt.peoplePerM2 * 100;   // 100 W / os. senzibilní
  const equipmentW = A * bt.equipmentWm2;
  const lightingW = A * bt.lightingWm2;
  const solarW = A * (SOLAR_GAIN_WM2[orientation] || 50);

  const coolingKw = (peopleW + equipmentW + lightingW + solarW) / 1000;
  const heatingKw = (A * H * HEAT_LOSS_COEFF_WKM3 * Math.max(0, n(indoorC) - n(outdoorWinterC))) / 1000;

  return {
    peopleW: Math.round(peopleW),
    equipmentW: Math.round(equipmentW),
    lightingW: Math.round(lightingW),
    solarW: Math.round(solarW),
    coolingKw: r(coolingKw, 2),
    heatingKw: r(heatingKw, 2),
  };
}

// ---- Sanity check rychlosti ----
export function velocityCheck(velocityMs, category = 'branch_duct') {
  const map = {
    main_duct:      [4, 8], branch_duct:  [2, 5], terminal_duct: [1.5, 3],
    low_noise:      [1, 2.5], extraction_kitchen: [5, 10],
  };
  const [min, max] = map[category] || [2, 5];
  if (velocityMs < min) return { level: 'warn', text: `Rychlost ${velocityMs} m/s je pod doporučeným minimem ${min} m/s.` };
  if (velocityMs > max) return { level: 'error', text: `Rychlost ${velocityMs} m/s překračuje ${max} m/s → hluk a ztráty.` };
  return { level: 'ok', text: `Rychlost ${velocityMs} m/s je v rozsahu ${min}–${max} m/s.` };
}
