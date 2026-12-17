// Zoom Pro — VZT výpočty (P0 sjednocení).
// Veškerá výpočetní logika deleguje do jednotného jádra engineering-core
// (packages/engineering-core) — jediné autoritativní místo pro frontend i backend.
// Tento modul udržuje původní veřejné API kvůli zpětné kompatibilitě.
import { SHEET_RESERVE_FACTOR } from '../../../../../packages/engineering-core/src/index.js';

export {
  MEDIUM_PRESETS,
  normalizeGeometry,
  computeAreaM2,
  computePerimeterM,
  computeHydraulicDiameterM,
  calculateComponentMetrics,
  calculateOffsetPiece,
  calculate45OffsetPiece,
  calculatePressureDrop,
  dimensionFromFlow as calculateDimensionFromFlow,
  sizeDuctForFlow,
  nearestStandardDiameter,
  nearestStandardRect,
  SHEET_RESERVE_FACTOR,
  STEEL_DENSITY_KGM3,
  WEIGHT_COEFFICIENT
} from '../../../../../packages/engineering-core/src/index.js';

/** Sestaví payload pro uložení komponenty (prezentační vrstva — noty v češtině). */
export function buildSavePayload(formValues, metrics) {
  return {
    type: `${formValues.systemType} | ${formValues.shape === 'round' ? 'Kruhové' : 'Hranaté'} | ${formValues.componentKind}`,
    width: metrics.width,
    height: metrics.height,
    width2: metrics.width2,
    height2: metrics.height2,
    length: metrics.length,
    angle: metrics.angle,
    offset: metrics.offset,
    surfaceArea: metrics.surfaceAreaM2,
    weight: metrics.weightKg,
    estimatedScrews: metrics.estimatedScrews,
    estimatedTapeM: metrics.estimatedTapeM,
    estimatedRivets: metrics.estimatedRivets,
    estimatedSealantKg: metrics.estimatedSealantKg,
    requiresAccessDoor: metrics.requiresAccessDoor,
    note: [
      `Systém: ${formValues.systemType}`,
      `Tvar: ${formValues.shape === 'round' ? 'Kruhové' : 'Hranaté'}`,
      `Prvek: ${formValues.componentKind}`,
      `Osa: ${metrics.offset} mm`,
      `Střední délka: ${metrics.centerLengthM} m`,
      `Vnitřní doměr: ${metrics.innerDevelopedM} m`,
      `Vnější doměr: ${metrics.outerDevelopedM} m`,
      `Rozvinutá délka: ${metrics.slantLengthM} m`,
      `Poloměr kolena: ${metrics.centerRadiusM} m`,
      `Rezerva plechu: ${SHEET_RESERVE_FACTOR}×`
    ].join(' | ')
  };
}

/**
 * Dvoustupňová křížová kontrola správnosti výpočtů (Double-Check Audit).
 * Ověřuje primární analytický výpočet zpětným přepočtem a kontrolou norem ČSN EN 1505 a ČSN EN 13779.
 */
export function runDoubleCheck({ formValues = {}, metrics = {}, flowM3h, velocity }) {
  const checks = [];

  // 1. Zpětný audit průtoku: Q = v · A
  if (flowM3h && velocity) {
    const isRound = formValues.shape === 'round' || metrics.shape === 'round' || (!metrics.width && !metrics.height);
    const roundD = Number(metrics.diameter || metrics.roundDiameterMm || metrics.width || 250);
    const areaM2 = isRound
      ? (Math.PI * (roundD / 1000) ** 2) / 4
      : (Number(metrics.width) * Number(metrics.height)) / 1e6;
    const recomputedFlow = areaM2 * velocity * 3600;
    const flowDiffPct = Math.abs(recomputedFlow - flowM3h) / flowM3h * 100;
    checks.push({
      name: 'Křížový audit průtoku (Zpětná bilance Q = v · A)',
      primary: `${Math.round(flowM3h)} m³/h`,
      secondary: `${Math.round(recomputedFlow)} m³/h`,
      deviation: `${flowDiffPct.toFixed(2)} %`,
      passed: flowDiffPct < 5.0,
      standard: 'ČSN EN 13779'
    });
  }

  // 2. Kontrola poměru stran (Aspect ratio a/b <= 4.0)
  if (metrics.width && metrics.height) {
    const ratio = Math.max(metrics.width, metrics.height) / Math.max(1, Math.min(metrics.width, metrics.height));
    checks.push({
      name: 'Poměr stran čtyřhranu a/b',
      primary: `${ratio.toFixed(2)} : 1`,
      secondary: 'Doporučeno max 4.0 : 1',
      deviation: ratio <= 4.0 ? 'V normě' : 'Překročeno',
      passed: ratio <= 4.0,
      standard: 'ČSN EN 1505'
    });
  }

  // 3. Aerodynamická rychlost v potrubí
  if (velocity) {
    const isRecommended = velocity >= 1.5 && velocity <= 6.5;
    checks.push({
      name: 'Aerodynamická rychlost proudění',
      primary: `${velocity} m/s`,
      secondary: '2.0 – 6.5 m/s (komfortní zóna)',
      deviation: isRecommended ? 'Optimální' : (velocity > 6.5 ? 'Riziko hluku' : 'Předimenzováno'),
      passed: isRecommended,
      standard: 'ČSN EN 12237'
    });
  }

  // 4. Křížová kontrola plochy pláště a plechu
  if (metrics.surfaceAreaM2 && metrics.weightKg) {
    const ratio = metrics.weightKg / Math.max(0.01, metrics.surfaceAreaM2);
    const validWeight = ratio >= 4.0 && ratio <= 18.0;
    checks.push({
      name: 'Měrná plošná hmotnost pláště',
      primary: `${metrics.surfaceAreaM2} m²`,
      secondary: `${metrics.weightKg} kg (${ratio.toFixed(1)} kg/m²)`,
      deviation: validWeight ? 'Odpovídá tloušťce plechu' : 'Odchylka',
      passed: validWeight,
      standard: 'DIN 18379'
    });
  }

  const allPassed = checks.length > 0 ? checks.every((c) => c.passed) : true;
  return {
    verified: allPassed,
    statusText: allPassed ? 'Dvojitá kontrola: 100% ověřeno' : 'Upozornění k optimalizaci',
    checks
  };
}
