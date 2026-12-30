import {
  calculateComponentMetrics,
  calculatePressureDrop,
  nearestStandardDiameter,
  nearestStandardRect
} from '../../../../../packages/engineering-core/src/index.js';
import { recalcElementMetrics } from '../ifc/ifcElementActions.js';
import { inferDuctType } from '../ifc/vzt3dGeometry.js';

const TO_CALC_KEY = 'zoompro:bridge:to-calc:v1';
const TO_3D_KEY = 'zoompro:bridge:to-3d:v1';

function safeGet(storage, key) {
  try { return storage?.getItem(key) || null; } catch { return null; }
}

function safeSet(storage, key, val) {
  try { storage?.setItem(key, val); return true; } catch { return false; }
}

function safeRemove(storage, key) {
  try { storage?.removeItem(key); } catch { /* ignore */ }
}

/** Odeslání trasy/prvků z 3D BIM nebo Výkresů přímo do Kalkulačky (bez CSV mezi-kroku). */
export function sendElementsToCalculator(elements = [], { source = '3D BIM', title = 'VZT trasa', flowM3h = 2500 } = {}) {
  const payload = {
    source,
    title,
    flowM3h: Number(flowM3h) || 2500,
    sentAt: new Date().toISOString(),
    elements: (Array.isArray(elements) ? elements : []).filter((e) => e && String(e.discipline || 'VZT').toUpperCase() !== 'STRUKTURA')
  };
  const json = JSON.stringify(payload);
  if (typeof window !== 'undefined') {
    safeSet(window.sessionStorage, TO_CALC_KEY, json);
    safeSet(window.localStorage, TO_CALC_KEY, json);
  }
  return payload;
}

export function loadPendingCalculatorRoute() {
  if (typeof window === 'undefined') return null;
  const raw = safeGet(window.sessionStorage, TO_CALC_KEY) || safeGet(window.localStorage, TO_CALC_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.elements) && parsed.elements.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function clearPendingCalculatorRoute() {
  if (typeof window === 'undefined') return;
  safeRemove(window.sessionStorage, TO_CALC_KEY);
  safeRemove(window.localStorage, TO_CALC_KEY);
}

/** Převede formulář z Kalkulačky (rovný díl / koleno / etážka / přechod) na přesný 3D BIM element. */
export function convertCalculatorFormTo3DElement(form = {}, metrics = null, nextIndex = 1) {
  const shapeRaw = String(form.shape || 'rect').toLowerCase();
  const isRound = shapeRaw === 'round' || shapeRaw === 'circular';
  const kindRaw = String(form.componentKind || 'straight').toLowerCase();
  const angle = Number(form.angle) || 90;

  let ductType = 'STRAIGHT';
  if (kindRaw.includes('elbow') || kindRaw.includes('bend') || kindRaw.includes('koleno')) {
    ductType = angle <= 60 ? 'ELBOW_45' : 'ELBOW_90';
  } else if (kindRaw.includes('transition') || kindRaw.includes('reducer') || kindRaw.includes('prechod')) {
    ductType = 'REDUCER';
  } else if (kindRaw.includes('offset') || kindRaw.includes('etaz')) {
    ductType = 'OFFSET';
  } else if (kindRaw.includes('tee')) {
    ductType = 'TEE';
  } else if (kindRaw.includes('damper')) {
    ductType = 'DAMPER';
  } else if (kindRaw.includes('silencer')) {
    ductType = 'SILENCER';
  }

  const widthMm = isRound ? undefined : Math.max(80, Math.round(Number(form.width ?? form.widthMm) || 500));
  const heightMm = isRound ? undefined : Math.max(80, Math.round(Number(form.height ?? form.heightMm) || 300));
  const diameterMm = isRound ? Math.max(63, Math.round(Number(form.diameter ?? form.diameterMm) || 250)) : undefined;
  const lengthMm = Math.max(150, Math.round(Number(form.length ?? form.lengthMm) || (ductType === 'REDUCER' ? 500 : 1500)));

  const radiusRatio = Math.max(0.6, Number(form.radiusRatio) || 1.0);
  const bendRadiusMm = (ductType === 'ELBOW_90' || ductType === 'ELBOW_45')
    ? Math.round((isRound ? diameterMm : widthMm) * radiusRatio)
    : undefined;

  const targetShape = ductType === 'REDUCER' ? (form.shape2 === 'round' ? 'ROUND' : (isRound ? 'ROUND' : 'RECTANGULAR')) : undefined;
  const targetWidthMm = ductType === 'REDUCER' && targetShape === 'RECTANGULAR'
    ? Math.max(80, Math.round(Number(form.width2) || widthMm * 0.75))
    : undefined;
  const targetHeightMm = ductType === 'REDUCER' && targetShape === 'RECTANGULAR'
    ? Math.max(80, Math.round(Number(form.height2) || heightMm * 0.75))
    : undefined;
  const targetDiameterMm = ductType === 'REDUCER' && targetShape === 'ROUND'
    ? Math.max(63, Math.round(Number(form.diameter2) || (diameterMm || widthMm) * 0.75))
    : undefined;

  const dimLabel = isRound ? `Ø${diameterMm}` : `${widthMm}×${heightMm}`;
  const kindLabels = {
    STRAIGHT: 'Kanál',
    ELBOW_90: 'Koleno 90°',
    ELBOW_45: 'Koleno 45°',
    REDUCER: 'Přechod',
    OFFSET: 'Etážka',
    TEE: 'T-kus',
    DAMPER: 'Klapka',
    SILENCER: 'Tlumič'
  };

  const base = recalcElementMetrics({
    guid: `CALC-${Date.now().toString(36)}-${nextIndex}`,
    discipline: 'VZT',
    systemType: String(form.systemType || 'PRIVOD').toUpperCase(),
    ductType,
    ifcType: ductType === 'STRAIGHT' ? 'IfcDuctSegment' : 'IfcDuctFitting',
    name: `Kalkulačka: ${kindLabels[ductType] || 'VZT'} ${dimLabel}`,
    shape: isRound ? 'ROUND' : 'RECTANGULAR',
    widthMm,
    heightMm,
    diameterMm,
    lengthMm,
    bendRadiusMm,
    targetShape,
    targetWidthMm,
    targetHeightMm,
    targetDiameterMm,
    x: 0,
    y: 2.8,
    z: 0,
    rotationY: 0,
    ceilingHeightMm: 3500,
    note: form.note || 'Odesláno přímo z VZT kalkulačky (engineering-core)'
  });

  if (metrics && Number.isFinite(Number(metrics.surfaceAreaM2 || metrics.areaM2))) {
    base.surfaceAreaM2 = Number(Number(metrics.surfaceAreaM2 ?? metrics.areaM2).toFixed(2));
  }
  if (metrics && Number.isFinite(Number(metrics.weightKg))) {
    base.weightKg = Number(Number(metrics.weightKg).toFixed(1));
  }
  return base;
}

/** Odeslání 1 nebo více elementů z Kalkulačky přímo do 3D BIM (otevře záložku BIM). */
export function sendCalculatorItemsTo3D(items = [], { mode = 'append', title = 'Z kalkulačky' } = {}) {
  const payload = {
    mode,
    title,
    sentAt: new Date().toISOString(),
    elements: Array.isArray(items) ? items : [items]
  };
  if (typeof window !== 'undefined') {
    safeSet(window.sessionStorage, TO_3D_KEY, JSON.stringify(payload));
    safeSet(window.sessionStorage, 'zoompro:scenes3d:selected', 'bim');
  }
  return payload;
}

export function consumePending3DFromCalculator() {
  if (typeof window === 'undefined') return null;
  const raw = safeGet(window.sessionStorage, TO_3D_KEY);
  if (!raw) return null;
  safeRemove(window.sessionStorage, TO_3D_KEY);
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.elements) && parsed.elements.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

/** Převede DB zóny z PlanViewerPage na unifikované elementy pro přímý audit v Kalkulačce. */
export function planZonesToRouteElements(zones = []) {
  return (Array.isArray(zones) ? zones : []).map((z, idx) => recalcElementMetrics({
    guid: z.id || `ZONE-${idx + 1}`,
    zoneId: z.id || null,
    discipline: z.discipline || 'VZT',
    systemType: z.systemType || 'PRIVOD',
    ductType: z.ductType || 'STRAIGHT',
    name: `${z.code || `P-${idx + 1}`} ${z.label || ''}`.trim(),
    shape: z.shape || 'RECTANGULAR',
    widthMm: z.widthMm,
    heightMm: z.heightMm,
    diameterMm: z.diameterMm,
    lengthMm: z.lengthMm || 1500,
    ceilingHeightMm: z.ceilingHeightMm || 3400,
    note: z.note || ''
  }));
}

/**
 * Autoritativní přepočet celé VZT trasy přes packages/engineering-core:
 * - ČSN EN 1505 / DIN 18379 plocha a hmotnost plechu + nářezový list (1,5 m / 3 m) + příruby P20/P30
 * - Hydraulický průměr dh, rychlost vzduchu v (m/s), tlaková ztráta Δp (Pa) a hluková varování
 */
export function auditRouteWithEngineeringCore(elements = [], { flowM3h = 2500, material = 'galvanized' } = {}) {
  const safeFlow = Math.max(50, Number(flowM3h) || 2500);
  const rows = [];
  let totalAreaM2 = 0;
  let totalWeightKg = 0;
  let totalPressureDropPa = 0;
  let maxVelocityMs = 0;
  let warningCount = 0;
  let totalFlangesP20 = 0;
  let totalFlangesP30 = 0;
  let totalSpiroCouplers = 0;

  for (const el of (Array.isArray(elements) ? elements : [])) {
    if (!el || String(el.discipline || 'VZT').toUpperCase() === 'STRUKTURA') continue;
    const isRound = Boolean(el.isRound || el.shape === 'ROUND' || (!el.heightMm && el.diameterMm));
    const ductType = inferDuctType(el);
    const width = isRound ? undefined : Math.max(80, Number(el.widthMm) || 500);
    const height = isRound ? undefined : Math.max(80, Number(el.heightMm) || 300);
    const diameter = isRound ? Math.max(63, Number(el.diameterMm) || 250) : undefined;
    const length = Math.max(150, Number(el.lengthMm) || 1500);

    const componentKind = ductType === 'ELBOW_90' || ductType === 'ELBOW_45'
      ? 'elbow'
      : ductType === 'REDUCER'
        ? 'transition'
        : ductType === 'OFFSET'
          ? 'offset'
          : 'straight';

    const compMetrics = calculateComponentMetrics({
      shape: isRound ? 'round' : 'rect',
      componentKind,
      width,
      height,
      diameter,
      width2: el.targetWidthMm || width,
      height2: el.targetHeightMm || height,
      diameter2: el.targetDiameterMm || diameter,
      length,
      angle: ductType === 'ELBOW_45' ? 45 : 90,
      offset: ductType === 'OFFSET' ? 250 : 0,
      radiusRatio: el.bendRadiusMm && (width || diameter) ? el.bendRadiusMm / (width || diameter) : 1.0
    });

    const dp = calculatePressureDrop({
      medium: 'vzt',
      shape: isRound ? 'round' : 'rect',
      width,
      height,
      diameter,
      lengthM: length / 1000,
      flowM3h: safeFlow,
      material: material === 'galvanized' ? 'galvanized_steel' : material,
      elbows90: ductType === 'ELBOW_90' ? 1 : 0,
      elbows45: ductType === 'ELBOW_45' ? 1 : 0,
      tees: ductType === 'TEE' ? 1 : 0,
      valves: ductType === 'DAMPER' ? 1 : 0,
      reducers: ductType === 'REDUCER' ? 1 : 0
    });

    const velocityMs = Number((dp?.velocityMS ?? dp?.velocityMs ?? 0).toFixed(2));
    const pressureDropPa = Number((dp?.totalLossPa ?? 0).toFixed(1));
    const areaM2 = Number((compMetrics?.surfaceAreaM2 ?? el.surfaceAreaM2 ?? 0).toFixed(2));
    const weightKg = Number((compMetrics?.weightKg ?? el.weightKg ?? 0).toFixed(1));
    const dhM = Number(compMetrics?.hydraulicDiameterM ?? dp?.hydraulicDiameterM ?? 0);
    const dhMm = dhM > 0
      ? Math.round(dhM * 1000)
      : Math.round(isRound ? diameter : (2 * width * height) / (width + height));

    // DIN 18379 výrobní nářezový list
    let cutPlan = '';
    let flangeProfile = isRound ? 'SPIRO' : (Math.max(width, height) >= 1000 ? 'P30' : 'P20');
    if (ductType === 'STRAIGHT') {
      if (isRound) {
        const fullRods = Math.floor(length / 3000);
        const rem = length % 3000;
        const couplers = Math.max(1, Math.ceil(length / 3000));
        totalSpiroCouplers += couplers;
        cutPlan = fullRods > 0
          ? (rem > 0 ? `${fullRods}×3000 + 1×${rem} mm (${couplers} spojek)` : `${fullRods}×3000 mm (${couplers} spojek)`)
          : `1×${length} mm (1 spojka)`;
      } else {
        const fullPcs = Math.floor(length / 1500);
        const rem = length % 1500;
        const pieces = Math.max(1, Math.ceil(length / 1500));
        const flanges = pieces + 1;
        if (flangeProfile === 'P30') totalFlangesP30 += flanges;
        else totalFlangesP20 += flanges;
        cutPlan = fullPcs > 0
          ? (rem > 0 ? `${fullPcs}×1500 + 1×${rem} mm (${flanges}× ${flangeProfile})` : `${fullPcs}×1500 mm (${flanges}× ${flangeProfile})`)
          : `1×${length} mm (2× ${flangeProfile})`;
      }
    } else {
      if (isRound) totalSpiroCouplers += 1;
      else if (flangeProfile === 'P30') totalFlangesP30 += 2;
      else totalFlangesP20 += 2;
      cutPlan = `Tvarovka 1 ks (${flangeProfile})`;
    }

    const noiseLevel = velocityMs > 8 ? 'CRITICAL' : velocityMs > 5 ? 'WARNING' : 'OK';
    if (noiseLevel !== 'OK') warningCount += 1;

    totalAreaM2 += areaM2;
    totalWeightKg += weightKg;
    totalPressureDropPa += pressureDropPa;
    if (velocityMs > maxVelocityMs) maxVelocityMs = velocityMs;

    rows.push({
      guid: el.guid,
      name: el.name || el.guid,
      ductType,
      shape: isRound ? 'ROUND' : 'RECTANGULAR',
      dimLabel: isRound ? `Ø${diameter}` : `${width}×${height}`,
      lengthMm: length,
      dhMm,
      velocityMs,
      pressureDropPa,
      areaM2,
      weightKg,
      flangeProfile,
      cutPlan,
      noiseLevel,
      original: el
    });
  }

  return {
    flowM3h: safeFlow,
    rows,
    totals: {
      count: rows.length,
      areaM2: Number(totalAreaM2.toFixed(2)),
      weightKg: Number(totalWeightKg.toFixed(1)),
      pressureDropPa: Number(totalPressureDropPa.toFixed(1)),
      maxVelocityMs: Number(maxVelocityMs.toFixed(2)),
      warningCount,
      flangesP20: totalFlangesP20,
      flangesP30: totalFlangesP30,
      spiroCouplers: totalSpiroCouplers
    }
  };
}

/** 1-klik optimalizace prvků trasy s nadměrnou rychlostí na cílovou rychlost (výchozí 4,8 m/s). */
export function optimizeElementsForVelocity(elements = [], { flowM3h = 2500, targetVelocityMs = 4.8 } = {}) {
  const flowM3s = Math.max(50, Number(flowM3h) || 2500) / 3600;
  const reqAreaM2 = flowM3s / Math.max(1.5, Number(targetVelocityMs) || 4.8);

  return (Array.isArray(elements) ? elements : []).map((el) => {
    if (!el || String(el.discipline || 'VZT').toUpperCase() === 'STRUKTURA') return el;
    const isRound = Boolean(el.isRound || el.shape === 'ROUND' || (!el.heightMm && el.diameterMm));
    if (isRound) {
      const curD = (Number(el.diameterMm) || 250) / 1000;
      const curArea = Math.PI * (curD / 2) ** 2;
      if (curArea >= reqAreaM2 * 0.95) return el;
      const reqDmm = Math.sqrt((4 * reqAreaM2) / Math.PI) * 1000;
      const nextD = nearestStandardDiameter(reqDmm);
      return recalcElementMetrics({
        ...el,
        shape: 'ROUND',
        diameterMm: nextD,
        name: String(el.name || '').replace(/Ø\d+/, `Ø${nextD}`)
      });
    }
    const curW = (Number(el.widthMm) || 500) / 1000;
    const curH = (Number(el.heightMm) || 300) / 1000;
    if (curW * curH >= reqAreaM2 * 0.95) return el;
    const aspect = Math.max(1, Math.min(2.5, curW / Math.max(0.1, curH)));
    const reqHmm = Math.sqrt(reqAreaM2 / aspect) * 1000;
    const reqWmm = reqHmm * aspect;
    const nextW = Number(nearestStandardRect(reqWmm)) || Math.ceil(reqWmm / 50) * 50;
    const nextH = Number(nearestStandardRect(reqHmm)) || Math.ceil(reqHmm / 50) * 50;
    return recalcElementMetrics({
      ...el,
      shape: 'RECTANGULAR',
      widthMm: nextW,
      heightMm: nextH,
      name: String(el.name || '').replace(/\d+\s*[x×]\s*\d+/, `${nextW}×${nextH}`)
    });
  });
}
