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
