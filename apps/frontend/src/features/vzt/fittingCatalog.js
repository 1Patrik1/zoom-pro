import { STANDARD_ROUND_DIAMETERS_MM } from './constants.js';

// Built-in design presets, not supplier SKUs or dimensional/engineering standards.
// Family and variant IDs are explicit/stable: never derive them from labels or array indexes.
export const HVAC_CATALOG_CATEGORIES = Object.freeze({
  duct: 'Potrubí', elbow: 'Kolena a oblouky', transition: 'Redukce a přechody',
  offset: 'Odsazení', branch: 'Odbočky a rozbočení', closure: 'Záslepky a spojovací díly',
  damper: 'Regulace a uzavírání', acoustic: 'Tlumení hluku', terminal: 'Distribuce vzduchu',
  filtration: 'Filtrace', equipment: 'Ventilátory a jednotky', accessories: 'Montáž a servis',
  fastener: 'Spojovací materiál',
});

const round = STANDARD_ROUND_DIAMETERS_MM.filter((d) => d >= 80 && d <= 630);
const rect = [[200, 150], [300, 200], [400, 250], [500, 300], [600, 400], [800, 400], [1000, 500], [1200, 600]];
const roundSizes = (make) => round.map((diameter) => make(diameter));
const rectSizes = (make) => rect.map(([width, height]) => make(width, height));
const dimension = (shape, values) => `${shape === 'KULATE' ? `Ø${values.diameter}` : `${values.width} × ${values.height}`}`;
const slug = (shape, v) => [
  shape === 'KULATE' ? `${v.diameter}` : `${v.width}x${v.height}`,
  v.diameter2 ?? (v.width2 && `${v.width2}x${v.height2}`) ?? (shape === 'PRECHOD' ? v.diameter : undefined),
  v.branchDiameter ?? (v.branchWidth && `${v.branchWidth}x${v.branchHeight}`),
].filter(Boolean).join('-');
const roundProfiles = (parameters = () => ({})) => roundSizes((diameter) => ({ diameter, ...parameters(diameter) }));
const rectProfiles = (parameters = () => ({})) => rectSizes((width, height) => ({ width, height, ...parameters(width, height) }));
const part = (id, category, label, shape, type, sizes, options = {}) => ({ id, category, label, shape, type, sizes, ...options });
const catalogOnly = (id, category, label, shape, sizes) => part(id, category, label, shape, null, sizes);
const branch = (id, label, shape, sizes, kind, angle) => part(id, 'branch', label, shape, kind === 'tee' ? 'T-Kus' : null, sizes, { route: 'branch', kind, angle });

export const HVAC_ROUTE_DIRECTIONS = Object.freeze({ left: 'Vlevo', right: 'Vpravo', up: 'Nahoru', down: 'Dolů' });
export const HVAC_MAX_ELBOW_RADIUS_MM = 100000;

// Orientační šroubové sady přírub (EN 1506): závit i počet rostou s průměrem potrubí.
const roundFlangeBolts = (diameter) => ({
  boltM: diameter <= 125 ? 6 : diameter <= 315 ? 8 : diameter <= 500 ? 10 : 12,
  count: diameter <= 125 ? 6 : diameter <= 315 ? 8 : diameter <= 500 ? 12 : 16,
});
// Rám EN 1505: počet šroubů z obvodu rámu, orientační rozteč 250 mm.
const rectFlangeBolts = (width, height) => ({
  boltM: width <= 300 ? 6 : width <= 600 ? 8 : 10,
  count: Math.max(4, Math.ceil(2 * (width + height) / 250)),
});

const definitions = [
  part('spiro', 'duct', 'Rovné potrubí Spiro', 'KULATE', 'Rovné', roundProfiles(() => ({ length: 1000 })), { route: 'straight' }),
  part('rect-duct', 'duct', 'Rovné čtyřhranné potrubí', 'HRANATE', 'Rovné', rectProfiles(() => ({ length: 1000 })), { route: 'straight' }),
  catalogOnly('flex-duct', 'duct', 'Ohebná hadice', 'KULATE', roundProfiles()),
  catalogOnly('insulated-flex', 'duct', 'Izolovaná ohebná hadice', 'KULATE', roundProfiles()),
  ...[15, 30, 45, 60, 90].flatMap((angle) => [
    part(`round-elbow-${angle}`, 'elbow', `Kruhové koleno ${angle}°`, 'KULATE', 'Koleno', roundProfiles((diameter) => ({ angle, radius: diameter })), { route: 'elbow' }),
    part(`rect-elbow-${angle}`, 'elbow', `Čtyřhranný oblouk ${angle}°`, 'HRANATE', 'Koleno', rectProfiles((width) => ({ angle, radius: Math.round(width * 0.8) })), { route: 'elbow' }),
  ]),
  part('round-reducer', 'transition', 'Souosá kruhová redukce', 'KULATE', 'Redukce', [[125, 100], [160, 125], [200, 160], [250, 200], [315, 250], [400, 315], [500, 400], [630, 500]].map(([diameter, diameter2]) => ({ diameter, diameter2, length: 250 }))),
  part('rect-reducer', 'transition', 'Čtyřhranná redukce', 'HRANATE', 'Redukce', [[300, 200, 200, 150], [400, 250, 300, 200], [500, 300, 400, 250], [600, 400, 500, 300], [800, 400, 600, 400], [1000, 500, 800, 400], [1200, 600, 1000, 500]].map(([width, height, width2, height2]) => ({ width, height, width2, height2, length: 350 })), { note: 'Těleso je zjednodušené; výstupní rozměr označuje přírubu.' }),
  part('rect-round-transition', 'transition', 'Přechod čtyřhran → kruh', 'PRECHOD', 'Redukce', rect.map(([width, height], i) => ({ width, height, diameter: [160, 200, 250, 315, 355, 400, 500, 630][i], length: 350 })), { note: 'Prohlížeč používá zástupný kužel se zakončením, nikoli přesný přechod čtyřhran–kruh.' }),
  catalogOnly('eccentric-reducer', 'transition', 'Nesouosá kruhová redukce', 'KULATE', [[160, 125], [200, 160], [250, 200], [315, 250], [400, 315]].map(([diameter, diameter2]) => ({ diameter, diameter2 }))),
  part('round-offset', 'offset', 'Kruhová etážka', 'KULATE', 'Odsazení', roundProfiles(() => ({ length: 600, offset: 150 })), { note: 'Odsazení znázorňují zjednodušené segmenty.' }),
  part('rect-offset', 'offset', 'Čtyřhranná etážka', 'HRANATE', 'Odsazení', rectProfiles(() => ({ length: 600, offset: 200 })), { note: 'Odsazení znázorňují zjednodušené segmenty.' }),
  branch('round-tee', 'Kruhový T-kus 90°', 'KULATE', roundProfiles((diameter) => ({ length: diameter * 2, branchDiameter: diameter })), 'tee', 90),
  branch('round-reduced-tee', 'Kruhový T-kus 90° s menší větví', 'KULATE', round.slice(1).map((diameter, i) => ({ diameter, length: diameter * 2, branchDiameter: round[i] })), 'tee', 90),
  branch('rect-tee', 'Čtyřhranný T-kus 90°', 'HRANATE', rectProfiles((width, height) => ({ length: width * 2, branchWidth: width, branchHeight: height })), 'tee', 90),
  branch('rect-reduced-tee', 'Čtyřhranný T-kus 90° s menší větví', 'HRANATE', rect.slice(1).map(([width, height], i) => ({ width, height, length: width * 2, branchWidth: rect[i][0], branchHeight: rect[i][1] })), 'tee', 90),
  catalogOnly('round-saddle', 'branch', 'Kruhové odbočkové sedlo', 'KULATE', roundProfiles()),
  // Preserve the original Y/cross IDs: their branch diameter comes from the main profile.
  branch('y-branch', 'Kruhová Y-odbočka 45°', 'KULATE', roundProfiles((diameter) => ({ length: diameter * 2, branchLength: diameter * 1.5 })), 'wye', 45),
  branch('cross', 'Kruhový křížový kus 90°', 'KULATE', roundProfiles((diameter) => ({ length: diameter * 2 })), 'cross', 90),
  part('round-cap', 'closure', 'Kruhová záslepka', 'KULATE', 'Zaslepka', roundProfiles()),
  part('rect-cap', 'closure', 'Čtyřhranné koncové víko', 'HRANATE', 'Zaslepka', rectProfiles()),
  catalogOnly('round-male-coupler', 'closure', 'Vnitřní kruhová spojka (vsuvka)', 'KULATE', roundProfiles()),
  catalogOnly('round-female-coupler', 'closure', 'Vnější kruhová spojka (přesuvka)', 'KULATE', roundProfiles()),
  catalogOnly('round-flange', 'closure', 'Kruhová příruba', 'KULATE', roundProfiles()),
  catalogOnly('rect-flange', 'closure', 'Čtyřhranný přírubový rám', 'HRANATE', rectProfiles()),
  part('round-damper', 'damper', 'Kruhová regulační klapka', 'KULATE', 'Klapka', roundProfiles(() => ({ length: 300 })), { note: 'Poloha listu i těleso pohonu jsou pouze ilustrační.' }),
  part('rect-damper', 'damper', 'Čtyřhranná lamelová klapka', 'HRANATE', 'Klapka', rectProfiles(() => ({ length: 400 })), { note: 'Počet lamel, poloha a těleso pohonu jsou pouze ilustrační.' }),
  catalogOnly('backdraft-damper', 'damper', 'Zpětná klapka', 'KULATE', roundProfiles()),
  catalogOnly('round-fire-damper', 'damper', 'Kruhová požární klapka', 'KULATE', roundProfiles()),
  catalogOnly('rect-fire-damper', 'damper', 'Čtyřhranná požární klapka', 'HRANATE', rectProfiles()),
  catalogOnly('vav-round', 'damper', 'Kruhový regulátor proměnného průtoku (VAV)', 'KULATE', roundProfiles()),
  part('round-silencer', 'acoustic', 'Kruhový potrubní tlumič hluku', 'KULATE', 'Tlumic_Hluku', roundProfiles(() => ({ length: 900 })), { note: 'Náhled znázorňuje vnější plášť, nikoli perforaci či výplň.' }),
  part('rect-silencer', 'acoustic', 'Čtyřhranný kulisový tlumič hluku', 'HRANATE', 'Tlumic_Hluku', rectProfiles(() => ({ length: 900 })), { note: 'Kulisy jsou ilustrační; náhled neověřuje akustický útlum.' }),
  catalogOnly('flex-silencer', 'acoustic', 'Ohebný tlumič hluku', 'KULATE', roundProfiles()),
  catalogOnly('round-disc-valve', 'terminal', 'Talířový ventil', 'KULATE', roundProfiles()),
  catalogOnly('swirl-diffuser', 'terminal', 'Vířivá výustka', 'KULATE', roundProfiles()),
  catalogOnly('rect-grille', 'terminal', 'Čtyřhranná větrací mřížka', 'HRANATE', rectProfiles()),
  catalogOnly('weather-louvre', 'terminal', 'Protidešťová žaluzie', 'HRANATE', rectProfiles()),
  catalogOnly('slot-diffuser', 'terminal', 'Štěrbinová výustka', 'HRANATE', [[300, 50], [600, 50], [900, 75], [1200, 75]].map(([width, height]) => ({ width, height }))),
  catalogOnly('rect-plenum', 'terminal', 'Připojovací plenum', 'HRANATE', rectProfiles()),
  catalogOnly('round-plenum', 'terminal', 'Kruhové připojovací plenum', 'KULATE', roundProfiles()),
  catalogOnly('round-filter-box', 'filtration', 'Kruhový potrubní filtrační box', 'KULATE', roundProfiles()),
  catalogOnly('panel-filter', 'filtration', 'Panelový filtr', 'HRANATE', rectProfiles()),
  catalogOnly('bag-filter', 'filtration', 'Kapsový filtr', 'HRANATE', rectProfiles()),
  catalogOnly('hepa-housing', 'filtration', 'Skříň pro filtr HEPA', 'HRANATE', rectProfiles()),
  catalogOnly('inline-fan', 'equipment', 'Kruhový potrubní ventilátor', 'KULATE', roundProfiles()),
  catalogOnly('box-fan', 'equipment', 'Skříňový ventilátor', 'HRANATE', rectProfiles()),
  catalogOnly('air-handling-unit', 'equipment', 'Vzduchotechnická jednotka', 'HRANATE', rectProfiles()),
  catalogOnly('heat-recovery-unit', 'equipment', 'Rekuperační jednotka', 'HRANATE', rectProfiles()),
  catalogOnly('duct-coil', 'equipment', 'Potrubní výměník', 'HRANATE', rectProfiles()),
  catalogOnly('round-access-door', 'accessories', 'Revizní dvířka pro kruhové potrubí', 'KULATE', roundProfiles()),
  catalogOnly('rect-access-door', 'accessories', 'Revizní dvířka pro čtyřhranné potrubí', 'HRANATE', rectProfiles()),
  catalogOnly('round-hanger', 'accessories', 'Závěsná objímka potrubí', 'KULATE', roundProfiles()),
  catalogOnly('rect-flex-connector', 'accessories', 'Čtyřhranná pružná manžeta', 'HRANATE', rectProfiles()),
  catalogOnly('round-flex-connector', 'accessories', 'Kruhová pružná manžeta', 'KULATE', roundProfiles()),
  catalogOnly('adjustable-hanger', 'accessories', 'Nastavitelný závěs se svorkou', 'KULATE', roundProfiles()),
  catalogOnly('roof-penetration', 'accessories', 'Střešní přechod s plechovkou', 'KULATE', roundProfiles()),
  catalogOnly('fire-sleeve', 'accessories', 'Protipožární průchodka zdivem', 'KULATE', roundProfiles()),
  catalogOnly('thermal-insulation', 'accessories', 'Tepelná izolace potrubí', 'KULATE', roundProfiles((diameter) => ({ diameter, thickness: 25 })), { note: 'Tloušťka izolace 25 mm; k Ø potrubí se přičítá vnější průměr.' }),
  catalogOnly('condensate-drain', 'accessories', 'Kondenzační odpad s klopenkou', 'KULATE', roundProfiles()),
  part('butterfly-damper', 'damper', 'Motýlková klapka', 'KULATE', 'Klapka', roundProfiles(() => ({ length: 300 })), { note: 'Poloha listu i těleso pohonu jsou pouze ilustrační.' }),
  // --- Spojovací materiál: sady k přírubám, těsnění, spojky, závěsy, upevnění ---
  part('flange-bolt-set', 'fastener', 'Šroubová sada pro kruhovou přírubu', 'KULATE', null, roundProfiles((diameter) => ({ diameter, ...roundFlangeBolts(diameter) })), { note: 'Počty a závity šroubů jsou orientační (EN 1506); přesnou sadu stanoví výrobce příruby.' }),
  part('rect-flange-bolt-set', 'fastener', 'Šroubová sada pro čtyřhrannou přírubu', 'HRANATE', null, rectProfiles((width, height) => ({ width, height, ...rectFlangeBolts(width, height) })), { note: 'Počet šroubů vychází z obvodu rámu (orientační rozteč 250 mm).' }),
  part('round-gasket', 'fastener', 'Těsnění pro kruhovou přírubu', 'KULATE', null, roundProfiles((diameter) => ({ diameter, thickness: 3 }))),
  part('rect-gasket', 'fastener', 'Těsnění pro čtyřhranný přírubový rám', 'HRANATE', null, rectProfiles((width, height) => ({ width, height, thickness: 3 }))),
  part('threaded-rod', 'fastener', 'Závitová tyč', 'KULATE', null, [6, 8, 10, 12, 16].map((threadM) => ({ diameter: threadM, length: 1000 })), { note: 'Průměr udává závit M, délka tyče je 1000 mm.' }),
  part('self-drilling-screw', 'fastener', 'Samovrtávací šroub do plechu', 'KULATE', null, [[3.5, 13], [4.2, 16], [4.8, 25]].map(([diameter, length]) => ({ diameter, length })), { note: 'Průměr udává průměr šroubu, délka udává délku závitu.' }),
  part('band-coupling', 'fastener', 'Stočná spojka (svorka potrubí)', 'KULATE', null, roundProfiles()),
  part('aluminium-tape', 'fastener', 'Hliníková lepicí páska', 'KULATE', null, [48, 75].map((tapeWidth) => ({ diameter: tapeWidth })), { note: 'Průměr zde označuje šířku pásky.' }),
  part('sealant', 'fastener', 'Těsnicí hmota (kartuše)', 'KULATE', null, [{ diameter: 86, volume: 310 }], { note: 'Průměr odpovídá kartuši, objem 310 ml.' }),
];

function describeSize({ shape, route, kind }, parameters) {
  const v = parameters;
  const primary = dimension(shape, v);
  if (shape === 'PRECHOD') return `${primary} → Ø${v.diameter} mm`;
  if (v.diameter2) return `${primary} → Ø${v.diameter2} mm`;
  if (v.width2) return `${primary} → ${v.width2} × ${v.height2} mm`;
  if (route === 'branch') {
    const outlet = shape === 'KULATE' ? `Ø${v.branchDiameter ?? v.diameter}` : `${v.branchWidth} × ${v.branchHeight}`;
    return `Hlavní ${primary} mm / ${kind === 'cross' ? 'větve' : 'větev'} ${outlet} mm`;
  }
  return `${primary} mm`;
}

export const HVAC_FITTING_CATALOG = Object.freeze(definitions.map(({ sizes, ...family }) => Object.freeze({
  ...family,
  variants: Object.freeze(sizes.map((parameters) => {
    const sizeId = slug(family.shape, parameters);
    return Object.freeze({
      id: `${family.id}:${sizeId}`,
      sizeLabel: describeSize(family, parameters),
      parameters: Object.freeze(parameters),
    });
  })),
})));

const variants = new Map(HVAC_FITTING_CATALOG.flatMap((family) => family.variants.map((variant) => [variant.id, { family, variant }])));
const searchable = (value) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/(\d)\s*[x×]\s*(?=\d)/g, '$1x').replace(/ø\s*(?=\d)/g, 'ø');
const matchesTerm = (text, term) => {
  // A size search for 200 must not select Ø1200 or the 2000-mm profile.
  if (/^ø?\d+(?:x\d+)?$/.test(term)) {
    return new RegExp(`(?:^|[^\\d])${term}(?!\\d)`).test(text);
  }
  return text.includes(term);
};

export const HVAC_PROFILE_LABELS = Object.freeze({ KULATE: 'Kruhový', HRANATE: 'Čtyřhranný', PRECHOD: 'Čtyřhran → kruh' });

export function filterHvacFittings({ category = '', shape = '', query = '' } = {}) {
  const terms = searchable(query).trim().split(/\s+/).filter(Boolean);
  return HVAC_FITTING_CATALOG.flatMap((family) => {
    if ((category && family.category !== category) || (shape && family.shape !== shape)) return [];
    const text = searchable(`${family.label} ${family.id} ${HVAC_CATALOG_CATEGORIES[family.category]} ${HVAC_PROFILE_LABELS[family.shape]}`);
    const matches = family.variants.filter((variant) => {
      const size = searchable(`${variant.sizeLabel} ${variant.id}`);
      return terms.every((term) => matchesTerm(text, term) || matchesTerm(size, term));
    });
    return matches.length ? [{ family, variants: matches }] : [];
  });
}

export function getHvacFittingVariant(variantId) {
  return variants.get(variantId) ?? null;
}

// This intentionally returns only geometry parameters, never a saved VztComponent record.
export function toHvacComponentPreset(variantId) {
  const selection = getHvacFittingVariant(variantId);
  if (!selection?.family.type) return null;
  const { family, variant } = selection;
  return { medium: 'VZT', type: family.type, shape: family.shape, ...variant.parameters };
}

// The centerline radius must leave a positive inner bend radius.
export function getHvacElbowRadiusLowerBound(variantId, direction) {
  const selection = getHvacFittingVariant(variantId);
  if (selection?.family.route !== 'elbow' || !Object.hasOwn(HVAC_ROUTE_DIRECTIONS, direction)) return null;
  const { diameter, width, height } = selection.variant.parameters;
  return (diameter ?? (direction === 'left' || direction === 'right' ? width : height)) / 2;
}

// Geometry parameters only; the route builder assigns identity and path IDs.
export function toHvacRouteSegment(variantId, direction, { radius } = {}) {
  const selection = getHvacFittingVariant(variantId);
  if (!selection?.family.route) return null;
  const { family, variant: { parameters } } = selection;
  const profile = family.shape === 'KULATE'
    ? { shape: 'round', dia: parameters.diameter }
    : { shape: 'rect', a: parameters.width, b: parameters.height };
  if (family.route === 'straight') return { type: 'straight', ...profile, length: parameters.length };
  if (!Object.hasOwn(HVAC_ROUTE_DIRECTIONS, direction)) return null;
  if (family.route === 'elbow') {
    const centerlineRadius = radius === undefined ? parameters.radius : radius;
    const lowerBound = getHvacElbowRadiusLowerBound(variantId, direction);
    if (!Number.isFinite(centerlineRadius) || centerlineRadius <= lowerBound || centerlineRadius > HVAC_MAX_ELBOW_RADIUS_MM) return null;
    return { type: 'elbow', ...profile, dir: direction, angle: parameters.angle, radius: centerlineRadius };
  }
  if (family.route === 'branch') {
    const outlet = profile.shape === 'round'
      ? { branchDia: parameters.branchDiameter ?? parameters.diameter }
      : { branchA: parameters.branchWidth, branchB: parameters.branchHeight };
    // Lengths are nominal: length spans the main run, branchLength starts at its center.
    const { length, branchLength = length / 2 } = parameters;
    return { type: 'branch', kind: family.kind, ...profile, dir: direction, angle: family.angle, ...outlet, length, branchLength };
  }
  return null;
}
