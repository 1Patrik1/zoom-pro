/**
 * Zoom Pro P1 — rozpoznávání VZT prvků z IFC modelu.
 * Čisté funkce (bez DB) — jednotkově testovatelné. Rozměry IFC jsou v metrech,
 * systém pracuje v mm: konverze probíhá ZDE (jedno místo).
 * Zdroj: zadání P1 (IfcDuctSegment, IfcDuctFitting, IfcDuctAccessory, IfcAirTerminal,
 * IfcFlowSegment, IfcDistributionElement).
 */

/** IFC délkové jednotky → mm. */
export function ifcLengthToMm(meters) {
  const v = Number(meters);
  if (!Number.isFinite(v)) return null;
  return v * 1000;
}

/**
 * Rozpozná druh prvku podle IFC třídy a PredefinedType.
 * Vrací { kind, isVzt } — kind je hodnota ifc_element_kind_enum.
 */
export function recognizeElementType(ifcType, predefinedType = '') {
  const t = String(ifcType || '').toLowerCase();
  const p = String(predefinedType || '').toUpperCase();
  if (t === 'ifcductsegment') return { kind: 'DUCT_SEGMENT', isVzt: true };
  if (t === 'ifcductfitting') return { kind: 'DUCT_FITTING', isVzt: true };
  if (t === 'ifcductaccessory') return { kind: 'DUCT_ACCESSORY', isVzt: true };
  if (t === 'ifcairterminal' || t === 'ifcairterminalbox') return { kind: 'AIR_TERMINAL', isVzt: true };
  if (t === 'ifcflowsegment') return { kind: 'FLOW_SEGMENT', isVzt: true };
  if (t === 'ifcdistributionelement' || t === 'ifcdistributioncontrolelement') return { kind: 'DISTRIBUTION_ELEMENT', isVzt: true };
  if (t === 'ifcflowfitting') return { kind: 'DUCT_FITTING', isVzt: true };
  if (t === 'ifcflowterminal') return { kind: 'AIR_TERMINAL', isVzt: true };
  if (t === 'ifcflowcontroller' && p.includes('DAMPER')) return { kind: 'DUCT_ACCESSORY', isVzt: true };
  if (t === 'ifcflowmovicedevice' && (p.includes('FAN') || p.includes('VENTILATOR'))) return { kind: 'DISTRIBUTION_ELEMENT', isVzt: true };
  return { kind: 'OTHER', isVzt: false };
}

/**
 * Detekuje tvar průřezu z PredefinedType a vlastností (IFC4: IfcDuctSegmentTypeEnum
 * RIGIDSEGMENT/FLEXIBLESEGEMENT; rozměry přes IfcShapeAspect / QuantitySety).
 * Čistá funkce nad objektem vlastností.
 */
export function recognizeShape({ predefinedType = '', props = {}, hasDiameter = false } = {}) {
  if (hasDiameter) return 'ROUND';
  const p = String(predefinedType || '').toUpperCase();
  const flat = JSON.stringify(props || {}).toUpperCase();
  if (p.includes('ROUND') || p.includes('CIRCULAR')) return 'ROUND';
  if (p.includes('RECT') || p.includes('RECTANGULAR')) return 'RECT';
  if (flat.includes('"DIAMETER"')) return 'ROUND';
  if (flat.includes('"WIDTH"') && flat.includes('"HEIGHT"')) return 'RECT';
  return 'UNKNOWN';
}

/**
 * Extrahuje rozměry (v mm) z IFC property struktury.
 * Akceptuje: roviný objekt { Width, Height, Length, Diameter, Perimeter }
 * nebo zanořené psety { Qto_BodyGeometryBase: { Width: { LengthValue: 0.5 } } }.
 * Vrací { widthMm, heightMm, lengthMm, diameterMm } s null pro chybějící.
 */
export function extractDimensions(props) {
  const out = { widthMm: null, heightMm: null, lengthMm: null, diameterMm: null };
  if (!props || typeof props !== 'object') return out;

  const resolve = (value) => {
    if (value == null) return null;
    if (typeof value === 'number') return ifcLengthToMm(value);
    if (typeof value === 'object') {
      if ('LengthValue' in value) return ifcLengthToMm(value.LengthValue);
      if ('value' in value) return ifcLengthToMm(value.value);
    }
    const n = Number(value);
    return Number.isFinite(n) ? ifcLengthToMm(n) : null;
  };

  const flat = {};
  for (const [k, v] of Object.entries(props)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && !('LengthValue' in v) && !('value' in v)) {
      Object.assign(flat, v); // pset → rozbal na jednu úroveň
    } else {
      flat[k] = v;
    }
  }

  const pick = (...keys) => {
    for (const key of keys) {
      for (const [k, v] of Object.entries(flat)) {
        if (k.toLowerCase() === key.toLowerCase()) {
          const val = resolve(v);
          if (val != null && val > 0) return val;
        }
      }
    }
    return null;
  };

  out.diameterMm = pick('Diameter', 'OuterDiameter', 'NominalDiameter');
  out.widthMm = pick('Width');
  out.heightMm = pick('Height');
  out.lengthMm = pick('Length');
  if (out.diameterMm != null && out.widthMm == null) out.widthMm = out.diameterMm;
  return out;
}

/**
 * Určí druh tvarovky (koleno/redukce/odbočka) z názvu a PredefinedType —
 * pro mapování na Engineering Core componentKind.
 */
export function inferComponentKind({ ifcType = '', name = '', predefinedType = '' } = {}) {
  const hay = `${ifcType} ${name} ${predefinedType}`.toLowerCase();
  if (/reduk|reduc|transition|přechod/.test(hay)) return 'transition';
  if (/elbow|koleno|bend/.test(hay)) return 'elbow';
  if (/offset|odsazen|z-shape/.test(hay)) return 'offset';
  if (/tee|t-kus|tkus|t kus|odboč|branch|wye/.test(hay)) return 'tee';
  return 'straight';
}
