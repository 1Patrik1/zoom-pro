/**
 * Zoom Pro P1 — výpočet položky výkazu výměr z IFC prvku.
 * Využívá VÝHRADNĚ engineering-core (žádná druhá implementace výpočtů).
 */
import { calculateComponentMetrics } from '../../../../packages/engineering-core/src/index.js';
import { inferComponentKind } from './ifc-recognizer.js';

/**
 * Z IfcElement (řádek DB nebo objekt z rozpoznávače) spočítá položku výkazu.
 * shape: 'ROUND' | 'RECT' | 'UNKNOWN'; rozměry v mm.
 * mappingRule: { normHours, materialCategory } volitelně.
 */
export function computeTakeoffItem(element, mappingRule = null) {
  const shape = String(element.shape || 'UNKNOWN').toUpperCase() === 'ROUND' ? 'round' : 'rect';
  const componentKind = inferComponentKind({
    ifcType: element.ifcType || '',
    name: element.name || '',
    predefinedType: element.predefinedType || ''
  });

  const metrics = calculateComponentMetrics({
    shape,
    componentKind: componentKind === 'tee' ? 'transition' : componentKind,
    diameter: element.diameterMm,
    diameter2: element.diameterMm,
    width: element.widthMm,
    height: element.heightMm,
    width2: element.widthMm,
    height2: element.heightMm,
    length: element.lengthMm,
    angle: element.angleDeg || 90,
    radiusRatio: 1.0
  });

  return {
    kind: element.kind || 'OTHER',
    shape: shape === 'round' ? 'ROUND' : 'RECT',
    componentKind,
    description: element.name || element.ifcType || 'IFC prvek',
    sourceGuid: element.guid || null,
    quantity: 1,
    unit: componentKind === 'straight' ? 'm' : 'ks',
    surfaceAreaM2: metrics.surfaceAreaM2,
    weightKg: metrics.weightKg,
    normHours: mappingRule ? Number(mappingRule.normHours) || 0 : 0,
    engineeringData: {
      areaStartM2: metrics.areaStartM2,
      perimeterStartM: metrics.perimeterStartM,
      hydraulicDiameterM: metrics.hydraulicDiameterM,
      centerLengthM: metrics.centerLengthM,
      estimatedScrews: metrics.estimatedScrews,
      estimatedSealantKg: metrics.estimatedSealantKg,
      requiresAccessDoor: metrics.requiresAccessDoor,
      componentKind,
      source: 'engineering-core'
    }
  };
}
