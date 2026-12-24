import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { fileUrlToText, fileUrlToUint8Array } from '../plans/planDataUrl.js';

const DISCIPLINE_DEFAULTS = {
  VZT: { ifcType: 'IfcDuctSegment', shape: 'RECTANGULAR', widthMm: 500, heightMm: 300, diameterMm: 315, elevationM: 2.8, densityKgM2: 7.8 },
  VODA: { ifcType: 'IfcPipeSegment', shape: 'ROUND', widthMm: 50, heightMm: 50, diameterMm: 50, elevationM: 2.4, densityKgM2: 5.0 },
  TOPENI: { ifcType: 'IfcPipeSegment', shape: 'ROUND', widthMm: 32, heightMm: 32, diameterMm: 32, elevationM: 2.5, densityKgM2: 6.2 },
  ELEKTRO: { ifcType: 'IfcCableCarrierSegment', shape: 'RECTANGULAR', widthMm: 200, heightMm: 60, diameterMm: 60, elevationM: 3.0, densityKgM2: 5.6 }
};

function calcMetrics(shape, widthMm, heightMm, diameterMm, lengthMm, densityKgM2) {
  const lenM = Math.max(0.1, lengthMm / 1000);
  const surf = shape === 'ROUND'
    ? Math.PI * (diameterMm / 1000) * lenM
    : 2 * ((widthMm + heightMm) / 1000) * lenM;
  return {
    surfaceAreaM2: Math.round(surf * 100) / 100,
    weightKg: Math.round(surf * densityKgM2 * 10) / 10
  };
}

function makeSegmentElement(idx, seg, opts) {
  const discipline = (opts.discipline || 'VZT').toUpperCase();
  const def = DISCIPLINE_DEFAULTS[discipline] || DISCIPLINE_DEFAULTS.VZT;
  const shape = opts.shape || def.shape;
  const widthMm = Number(opts.widthMm) || def.widthMm;
  const heightMm = Number(opts.heightMm) || def.heightMm;
  const diameterMm = Number(opts.diameterMm) || def.diameterMm;
  const elevationM = Number.isFinite(Number(opts.elevationM)) ? Number(opts.elevationM) : def.elevationM;

  const dx = seg.x2 - seg.x1;
  const dz = seg.z2 - seg.z1;
  const lenM = Math.hypot(dx, dz);
  if (lenM < 0.15) return null;

  const lengthMm = Math.round(lenM * 1000);
  const { surfaceAreaM2, weightKg } = calcMetrics(shape, widthMm, heightMm, diameterMm, lengthMm, def.densityKgM2);
  const rotationY = -Math.atan2(dz, dx);

  return {
    guid: `2D3D-${discipline}-${String(idx + 1).padStart(3, '0')}`,
    discipline,
    name: `${opts.labelPrefix || '2D→3D'} #${idx + 1} (${shape === 'ROUND' ? `d${diameterMm}` : `${widthMm}x${heightMm}`})`,
    ifcType: def.ifcType,
    shape,
    widthMm: shape === 'ROUND' ? undefined : widthMm,
    heightMm: shape === 'ROUND' ? undefined : heightMm,
    diameterMm: shape === 'ROUND' ? diameterMm : undefined,
    lengthMm,
    surfaceAreaM2,
    weightKg,
    x: Number(((seg.x1 + seg.x2) / 2).toFixed(3)),
    y: elevationM,
    z: Number(((seg.z1 + seg.z2) / 2).toFixed(3)),
    rotationY: Number(rotationY.toFixed(4)),
    sourcePlanId: opts.planId || null
  };
}

/**
 * Převod surového DXF textu (LINE / LWPOLYLINE / POLYLINE) na 3D BIM segmenty
 * centrované v 3D prostoru kolem [0, elevationM, 0].
 */
export function convertDxfTextTo3DElements(dxfText, opts = {}, DxfParserCtor = null) {
  if (!dxfText || typeof dxfText !== 'string') {
    throw new Error('DXF soubor je prázdný.');
  }
  const Parser = DxfParserCtor;
  if (!Parser) throw new Error('DXF parser není načten.');
  const parsed = new Parser().parseSync(dxfText);
  const rawSegments = [];

  for (const entity of parsed?.entities || []) {
    const type = String(entity.type || '').toUpperCase();
    if (type === 'LINE') {
      const a = entity.start || entity.vertices?.[0];
      const b = entity.end || entity.vertices?.[1];
      if (a && b) {
        rawSegments.push({ x1: Number(a.x) || 0, y1: Number(a.y) || 0, x2: Number(b.x) || 0, y2: Number(b.y) || 0 });
      }
    } else if ((type === 'LWPOLYLINE' || type === 'POLYLINE') && Array.isArray(entity.vertices) && entity.vertices.length >= 2) {
      for (let i = 1; i < entity.vertices.length; i += 1) {
        const a = entity.vertices[i - 1];
        const b = entity.vertices[i];
        rawSegments.push({ x1: Number(a.x) || 0, y1: Number(a.y) || 0, x2: Number(b.x) || 0, y2: Number(b.y) || 0 });
      }
      if (entity.shape || entity.closed) {
        const a = entity.vertices[entity.vertices.length - 1];
        const b = entity.vertices[0];
        rawSegments.push({ x1: Number(a.x) || 0, y1: Number(a.y) || 0, x2: Number(b.x) || 0, y2: Number(b.y) || 0 });
      }
    }
  }

  if (!rawSegments.length) {
    throw new Error('DXF neobsahuje žádné čáry (LINE/POLYLINE) pro 2D→3D převod.');
  }

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of rawSegments) {
    minX = Math.min(minX, s.x1, s.x2);
    maxX = Math.max(maxX, s.x1, s.x2);
    minY = Math.min(minY, s.y1, s.y2);
    maxY = Math.max(maxY, s.y1, s.y2);
  }
  const span = Math.max(maxX - minX, maxY - minY, 1);
  // Automatická detekce jednotek DXF (mm vs m) + přepočet do rozumného 3D prostoru
  const unitFactor = opts.unitToMeters || (span > 500 ? 0.001 : 1);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const maxElements = Number(opts.maxElements) || 60;

  const normalized = rawSegments
    .map((s) => ({
      x1: (s.x1 - cx) * unitFactor,
      z1: -(s.y1 - cy) * unitFactor,
      x2: (s.x2 - cx) * unitFactor,
      z2: -(s.y2 - cy) * unitFactor
    }))
    .filter((s) => Math.hypot(s.x2 - s.x1, s.z2 - s.z1) >= 0.2)
    .sort((a, b) => Math.hypot(b.x2 - b.x1, b.z2 - b.z1) - Math.hypot(a.x2 - a.x1, a.z2 - a.z1))
    .slice(0, maxElements);

  const elements = normalized
    .map((seg, idx) => makeSegmentElement(idx, seg, opts))
    .filter(Boolean);

  return {
    elements,
    widthM: Math.max(4, Number(((maxX - minX) * unitFactor).toFixed(2))),
    depthM: Math.max(4, Number(((maxY - minY) * unitFactor).toFixed(2)))
  };
}

/**
 * Převod 2D značek na výkresu (markers [0..1, 0..1]) na 3D trasu nad podkladovým plánem.
 * Pokud výkres nemá alespoň 2 značky, vytvoří výchozí páteřní trasu dle rozměrů podkladu.
 */
export function convertPlanMarkersTo3DElements(markers = [], { widthM = 16, depthM = 11, ...opts } = {}) {
  const valid = (Array.isArray(markers) ? markers : []).filter(
    (m) => Number.isFinite(Number(m?.positionX)) && Number.isFinite(Number(m?.positionY))
  );

  const segments = [];
  if (valid.length >= 2) {
    for (let i = 1; i < valid.length; i += 1) {
      const a = valid[i - 1];
      const b = valid[i];
      segments.push({
        x1: (Number(a.positionX) - 0.5) * widthM,
        z1: (Number(a.positionY) - 0.5) * depthM,
        x2: (Number(b.positionX) - 0.5) * widthM,
        z2: (Number(b.positionY) - 0.5) * depthM
      });
    }
  } else {
    // Základní páteřní + odbočná trasa přes reálný rozměr 2D podkladu
    const halfW = widthM * 0.35;
    const halfD = depthM * 0.25;
    segments.push(
      { x1: -halfW, z1: -halfD, x2: halfW, z2: -halfD },
      { x1: 0, z1: -halfD, x2: 0, z2: halfD },
      { x1: halfW * 0.5, z1: -halfD, x2: halfW * 0.5, z2: halfD * 0.8 }
    );
  }

  return segments
    .map((seg, idx) => makeSegmentElement(idx, seg, opts))
    .filter(Boolean);
}

/**
 * Vyrenderuje 2D PDF nebo IMAGE výkres na texturu (dataUrl) + spočítá reálné rozměry v metrech
 * podle zvoleného měřítka (např. scaleDenom = 100 znamená 1:100).
 */
export async function buildPlanUnderlayTexture(plan, { scaleDenom = 100 } = {}) {
  if (!plan?.fileUrl) throw new Error('Výkres neobsahuje data.');

  if (plan.format === 'PDF') {
    const [pdfjs, workerMod, bytes] = await Promise.all([
      import('pdfjs-dist'),
      Promise.resolve({ default: pdfWorkerUrl }),
      fileUrlToUint8Array(plan.fileUrl)
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
    const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
    const page = await doc.getPage(1);
    const baseVp = page.getViewport({ scale: 1 });
    const renderScale = Math.min(2, 1800 / Math.max(baseVp.width, baseVp.height));
    const vp = page.getViewport({ scale: renderScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext('2d');
    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;

    // 1 PDF bod = 1/72 palce = 0.00035278 m na papíře; * měřítko = reálné metry stavby
    const paperM = 0.0254 / 72;
    const rawW = baseVp.width * paperM * (Number(scaleDenom) || 100);
    const rawD = baseVp.height * paperM * (Number(scaleDenom) || 100);
    // Omezíme do pohodlného rozsahu 3D scény (6m..45m) při zachování poměru stran
    const clampFactor = rawW > 40 ? 40 / rawW : rawW < 6 ? 6 / rawW : 1;

    return {
      planId: plan.id,
      title: plan.title,
      format: 'PDF',
      dataUrl: canvas.toDataURL('image/png'),
      widthM: Number((rawW * clampFactor).toFixed(2)),
      depthM: Number((rawD * clampFactor).toFixed(2)),
      scaleDenom
    };
  }

  if (plan.format === 'IMAGE') {
    const dims = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth || 1600, h: img.naturalHeight || 1100 });
      img.onerror = () => resolve({ w: 1600, h: 1100 });
      img.src = plan.fileUrl;
    });
    const ratio = dims.h / Math.max(1, dims.w);
    const widthM = Math.max(8, Math.min(36, 18 * ((Number(scaleDenom) || 100) / 100)));
    return {
      planId: plan.id,
      title: plan.title,
      format: 'IMAGE',
      dataUrl: plan.fileUrl,
      widthM: Number(widthM.toFixed(2)),
      depthM: Number((widthM * ratio).toFixed(2)),
      scaleDenom
    };
  }

  return null;
}

/** Kompletní převod 2D výkresu (DXF / PDF / IMAGE) do 3D BIM scény */
export async function convertPlanTo3D(plan, markers = [], options = {}) {
  if (!plan) throw new Error('Vyberte výkres pro převod.');
  const opts = {
    planId: plan.id,
    discipline: options.discipline || (['VZT', 'VODA', 'TOPENI', 'ELEKTRO'].includes(plan.discipline) ? plan.discipline : 'VZT'),
    shape: options.shape,
    widthMm: options.widthMm,
    heightMm: options.heightMm,
    diameterMm: options.diameterMm,
    elevationM: options.elevationM ?? 2.8,
    scaleDenom: options.scaleDenom || 100,
    labelPrefix: plan.title?.slice(0, 18) || '2D→3D'
  };

  if (plan.format === 'DXF') {
    const [{ default: DxfParser }, text] = await Promise.all([
      import('dxf-parser'),
      fileUrlToText(plan.fileUrl)
    ]);
    const res = convertDxfTextTo3DElements(text, opts, DxfParser);
    return {
      underlay: null,
      elements: res.elements,
      summary: `Převedeno ${res.elements.length} 3D segmentů z vektorového DXF výkresu „${plan.title}“.`
    };
  }

  if (plan.format === 'PDF' || plan.format === 'IMAGE') {
    const underlay = await buildPlanUnderlayTexture(plan, { scaleDenom: opts.scaleDenom });
    const elements = convertPlanMarkersTo3DElements(markers, {
      ...opts,
      widthM: underlay.widthM,
      depthM: underlay.depthM
    });
    const usedMarkers = (markers || []).length >= 2;
    return {
      underlay,
      elements,
      summary: usedMarkers
        ? `2D podklad „${plan.title}“ (${underlay.widthM}×${underlay.depthM} m) vložen do 3D a vygenerováno ${elements.length} 3D tras z vašich značek.`
        : `2D podklad „${plan.title}“ (${underlay.widthM}×${underlay.depthM} m) vložen do 3D a připravena výchozí 3D trasa (${elements.length} úseky). Tip: přidejte ve Výkresech 2+ značky pro přesnou trasu.`
    };
  }

  throw new Error('DWG je proprietární formát — pro 2D→3D převod nahrajte výkres v PDF, DXF nebo obrázku.');
}
