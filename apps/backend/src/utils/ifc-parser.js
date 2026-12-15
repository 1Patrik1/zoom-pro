/**
 * Zoom Pro P1 — serverový IFC parser (web-ifc přes WASM).
 * web-ifc je volitelná závislost: při instalaci (`npm install web-ifc` v apps/backend)
 * proběhne plný serverový parse; bez ní vrací jasnou chybu, nikdy nespadne.
 * IFC soubory se NIKDY neberou jako instrukce pro AI ani jako důvěryhodný vstup —
 * toto je čistě strukturní extrakce geometrie a typů.
 */

/** IFC entity, které rozpoznáváme (IFC2x3 + IFC4 názvosloví). */
export const SUPPORTED_IFC_TYPES = new Set([
  'IfcDuctSegment', 'IfcDuctFitting', 'IfcDuctAccessory', 'IfcAirTerminal',
  'IfcAirTerminalBox', 'IfcFlowSegment', 'IfcFlowFitting', 'IfcFlowTerminal',
  'IfcFlowController', 'IfcFlowMovingDevice', 'IfcDistributionElement', 'IfcDistributionControlElement'
]);

async function loadWebIfc() {
  try {
    const mod = await import('web-ifc');
    return mod;
  } catch {
    const err = new Error('web-ifc není nainstalován — nainstalujte v apps/backend (`npm install web-ifc`).');
    err.code = 'IFC_PARSER_UNAVAILABLE';
    throw err;
  }
}

/**
 * Vykreslí strukturu z načteného modelu (výstup web-ifc IfcAPI) na seznam prvků
 * pro rozpoznávač + Engineering Core. Nezávisí na konkrétní minor verzi web-ifc:
 * čte přes webifc.GetLine / GetAllLines API pokud existuje.
 */
export async function parseIfcFile(buffer, { schemaHint = null } = {}) {
  const webifc = await loadWebIfc();
  const IfcAPI = webifc.IfcAPI || webifc.default?.IfcAPI;
  if (!IfcAPI) throw new Error('web-ifc: nenalezena třída IfcAPI');
  const api = new IfcAPI();
  api.Init();
  const modelID = api.OpenModel(new Uint8Array(buffer));
  try {
    const schema = (api.GetModelSchema?.(modelID) || schemaHint || 'IFC4').toUpperCase().includes('2X3') ? 'IFC2X3' : 'IFC4';
    const lines = api.GetLineIDsWithType === undefined ? [] : null;
    // Univerzální cesta: projdeme všechny IfcProduct entity přes jejich typy
    const elements = [];
    const typeCache = new Map();
    for (const typeName of SUPPORTED_IFC_TYPES) {
      const typeConst = webifc[typeName] ?? api[`GetLineIDsWithType`];
      if (typeConst === undefined) continue;
      let ids;
      try {
        const t = webifc[typeName] ?? webifc[`${typeName}EnumPlaceholder`];
        if (t === undefined) continue;
        ids = api.GetLineIDsWithType(modelID, t);
      } catch { continue; }
      for (let i = 0; i < ids.size(); i++) {
        const id = ids.get(i);
        const line = api.GetLine(modelID, id, true);
        if (!line) continue;
        typeCache.set(id, line);
        elements.push(normalizeWebIfcLine(line, schema));
      }
    }
    void lines;
    return { schema, elements };
  } finally {
    api.CloseModel(modelID);
  }
}

/** Normalizuje jeden řádek web-ifc na { guid, ifcType, name, predefinedType, props }. */
export function normalizeWebIfcLine(line, schema) {
  const props = {};
  for (const key of ['Width', 'Height', 'Length', 'Diameter', 'Perimeter', 'OuterDiameter', 'NominalDiameter']) {
    if (line[key] != null) props[key] = line[key];
  }
  return {
    guid: line.GlobalId || line.globalId || null,
    ifcType: String(line.constructor?.name || line.type || '').replace(/^Ifc/, 'Ifc'),
    name: line.Name?.value ?? line.Name ?? null,
    predefinedType: line.PredefinedType?.value ?? line.PredefinedType ?? '',
    props,
    schema
  };
}
