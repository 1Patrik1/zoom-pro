import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { fileUrlToText, fileUrlToUint8Array } from '../plans/planDataUrl.js';
import { classifyAnnotationText, extractPlanAnnotations, extractPlanStructure } from './planAnnotations.js';

const DISCIPLINE_DEFAULTS = {
  VZT: { ifcType: 'IfcDuctSegment', shape: 'RECTANGULAR', widthMm: 500, heightMm: 300, diameterMm: 315, elevationM: 2.8, densityKgM2: 7.8 },
  VODA: { ifcType: 'IfcPipeSegment', shape: 'ROUND', widthMm: 50, heightMm: 50, diameterMm: 50, elevationM: 2.4, densityKgM2: 5.0 },
  TOPENI: { ifcType: 'IfcPipeSegment', shape: 'ROUND', widthMm: 32, heightMm: 32, diameterMm: 32, elevationM: 2.5, densityKgM2: 6.2 },
  ELEKTRO: { ifcType: 'IfcCableCarrierSegment', shape: 'RECTANGULAR', widthMm: 200, heightMm: 60, diameterMm: 60, elevationM: 3.0, densityKgM2: 5.6 }
};

// Výchozí výška stavební struktury, pokud výkres neuvádí výšku stropu.
const DEFAULT_STRUCTURE_HEIGHT_M = 3.0;

// OCR pro rasterové výkresy (PDF/IMAGE) — tesseract.js se načítá z CDN až při
// prvním použití, aby nezatěžoval hlavní bundle ani build (žádná npm závislost).
const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
export const OCR_MIN_CONFIDENCE = 40;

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

function makeSegmentElement(idx, seg, opts, annotate = {}) {
  const discipline = (opts.discipline || 'VZT').toUpperCase();
  const def = DISCIPLINE_DEFAULTS[discipline] || DISCIPLINE_DEFAULTS.VZT;
  // Rozměry: explicitní volba → anotace z výkresu (vektor i OCR) → profil disciplíny.
  const size = annotate.size;
  const shape = size ? (size.shape === 'round' ? 'ROUND' : 'RECTANGULAR') : (opts.shape || def.shape);
  const widthMm = size?.shape === 'rect' ? size.widthMm : (Number(opts.widthMm) || def.widthMm);
  const heightMm = size?.shape === 'rect' ? size.heightMm : (Number(opts.heightMm) || def.heightMm);
  const diameterMm = size?.shape === 'round' ? size.diameterMm : (Number(opts.diameterMm) || def.diameterMm);
  const elevationM = annotate.elevationM ?? (Number.isFinite(Number(opts.elevationM)) ? Number(opts.elevationM) : def.elevationM);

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
 * Klasifikace kandidátů struktury po přepočtu jednotek výkresu na metry:
 * kruhový sloup (r 0,08–0,9 m), obdélníkový sloup (obě osy 0,15–1,2 m),
 * stěna (tenká 0,08–0,7 m a dlouhá ≥ 1,0 m). entityIndex slouží k vyloučení
 * těchto entit z potrubních segmentů trasy.
 */
function classifyStructure(structureModel, unitFactor) {
  const items = [];

  for (const circle of structureModel.circles) {
    const radiusM = circle.r * unitFactor;
    if (radiusM >= 0.08 && radiusM <= 0.9) {
      items.push({ kind: 'column', type: 'circle', circle, entityIndex: circle.entityIndex });
    }
  }

  for (const poly of structureModel.closedPolys) {
    const widthM = poly.w * unitFactor;
    const depthM = poly.h * unitFactor;
    const smallM = Math.min(widthM, depthM);
    const bigM = Math.max(widthM, depthM);
    if (smallM >= 0.15 && bigM <= 1.2) items.push({ kind: 'column', type: 'rect', poly, entityIndex: poly.entityIndex });
    else if (smallM >= 0.08 && smallM <= 0.7 && bigM >= 1.0) items.push({ kind: 'wall', poly, entityIndex: poly.entityIndex });
  }

  return items;
}

/** Stavební struktura (sloupy, stěny) jako poloprůhledná referenční tělesa ve 3D scéně. */
function makeStructureElements(structureItems, { cx, cy, ceilingHeightM }) {
  const heightM = ceilingHeightM || DEFAULT_STRUCTURE_HEIGHT_M;
  const elements = [];

  for (const item of structureItems) {
    if (item.kind === 'column' && item.type === 'circle') {
      const diameterMm = Math.round(2 * item.circle.r * item.circle.unitFactor * 1000);
      elements.push({
        guid: `2D3D-STRUKTURA-COL-${String(elements.length + 1).padStart(3, '0')}`,
        discipline: 'STRUKTURA',
        kind: 'column',
        name: `Sloup Ø${diameterMm}`,
        widthMm: diameterMm,
        heightMm: Math.round(heightM * 1000),
        lengthMm: diameterMm,
        x: Number(((item.circle.x - cx) * item.circle.unitFactor).toFixed(3)),
        y: Number((heightM / 2).toFixed(3)),
        z: Number((-(item.circle.y - cy) * item.circle.unitFactor).toFixed(3)),
        rotationY: 0,
        surfaceAreaM2: null,
        weightKg: null
      });
      continue;
    }

    const poly = item.poly;
    const widthM = poly.w * poly.unitFactor;
    const depthM = poly.h * poly.unitFactor;
    if (item.kind === 'column') {
      const aMm = Math.round(widthM * 1000);
      const bMm = Math.round(depthM * 1000);
      elements.push({
        guid: `2D3D-STRUKTURA-COL-${String(elements.length + 1).padStart(3, '0')}`,
        discipline: 'STRUKTURA',
        kind: 'column',
        name: `Sloup ${aMm}×${bMm}`,
        widthMm: aMm,
        heightMm: Math.round(heightM * 1000),
        lengthMm: bMm,
        x: Number(((poly.cx - cx) * poly.unitFactor).toFixed(3)),
        y: Number((heightM / 2).toFixed(3)),
        z: Number((-(poly.cy - cy) * poly.unitFactor).toFixed(3)),
        rotationY: 0,
        surfaceAreaM2: null,
        weightKg: null
      });
    } else {
      // Stěna — tenká a dlouhá; délka jde v prohlížeči podél osy X, otočení přes rotationY.
      const lengthMm = Math.round(Math.max(widthM, depthM) * 1000);
      const thicknessMm = Math.round(Math.min(widthM, depthM) * 1000);
      elements.push({
        guid: `2D3D-STRUKTURA-WALL-${String(elements.filter((e) => e.kind === 'wall').length + 1).padStart(3, '0')}`,
        discipline: 'STRUKTURA',
        kind: 'wall',
        name: `Stěna ${thicknessMm}×${lengthMm}`,
        widthMm: thicknessMm,
        heightMm: Math.round(heightM * 1000),
        lengthMm,
        x: Number(((poly.cx - cx) * poly.unitFactor).toFixed(3)),
        y: Number((heightM / 2).toFixed(3)),
        z: Number((-(poly.cy - cy) * poly.unitFactor).toFixed(3)),
        rotationY: widthM >= depthM ? 0 : Math.PI / 2,
        surfaceAreaM2: null,
        weightKg: null
      });
    }
  }

  return elements;
}

/** Najde nejbližší anotaci do maxDistM od bodu (xm, zm), jinak null. */
function nearestHit(hits, xm, zm, maxDistM) {
  let best = null;
  let bestDist = maxDistM;
  for (const hit of hits || []) {
    const dist = Math.hypot(hit.x - xm, hit.z - zm);
    if (dist <= bestDist) { best = hit; bestDist = dist; }
  }
  return best;
}

/**
 * Načte tesseract.js z CDN (jen v prohlížeči, líně při prvním OCR).
 */
function loadTesseract() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('OCR je dostupné jen v prohlížeči.'));
  }
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = TESSERACT_CDN;
    script.onload = () => (window.Tesseract
      ? resolve(window.Tesseract)
      : reject(new Error('Tesseract CDN se načetl, ale neexpozoval window.Tesseract.')));
    script.onerror = () => reject(new Error('Tesseract CDN není dostupný — OCR vyžaduje připojení k internetu.'));
    document.head.appendChild(script);
  });
}

/**
 * OCR rasterového výkresu (canvas, dataURL nebo URL obrázku/PDF renderu).
 * Seskupí rozpoznaná slova do řádků dle svislé blízkosti a vrátí je s pozicemi
 * v pixelech zdrojového obrazu: { lines: [{text, px, py}], wordCount }.
 */
export async function extractAnnotationsViaOcr(
  imageSource,
  { onProgress, minConfidence = OCR_MIN_CONFIDENCE, lang = 'eng', includeCzech = false } = {}
) {
  const Tesseract = await loadTesseract();
  const workerOpts = {
    logger: (m) => { if (m?.status === 'recognizing text' && onProgress) onProgress(Number(m.progress) || 0); },
  };
  const requestedLang = includeCzech ? 'eng+ces' : (lang || 'eng');
  let worker;
  try {
    worker = await Tesseract.createWorker(requestedLang, 1, workerOpts);
  } catch (err) {
    if (requestedLang === 'eng') throw err;
    worker = await Tesseract.createWorker('eng', 1, workerOpts);
  }
  try {
    const { data } = await worker.recognize(imageSource);
    const words = (data.words || []).filter((w) => (w.confidence ?? 0) > minConfidence && String(w.text || '').trim());
    const rows = [];
    for (const w of [...words].sort((a, b) => a.bbox.y0 - b.bbox.y0)) {
      const centerY = (w.bbox.y0 + w.bbox.y1) / 2;
      const tolerance = Math.max(12, (w.bbox.y1 - w.bbox.y0) * 0.8);
      const row = rows.find((r) => Math.abs(r.y - centerY) < tolerance);
      if (row) {
        row.text += ` ${w.text}`;
        row.x0 = Math.min(row.x0, w.bbox.x0);
        row.x1 = Math.max(row.x1, w.bbox.x1);
        row.y0 = Math.min(row.y0, w.bbox.y0);
        row.y1 = Math.max(row.y1, w.bbox.y1);
        row.y = (row.y0 + row.y1) / 2;
        row.px = (row.x0 + row.x1) / 2;
      } else {
        rows.push({ text: w.text, x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1, y: centerY, px: (w.bbox.x0 + w.bbox.x1) / 2 });
      }
    }
    return { lines: rows.map((r) => ({ text: r.text.trim(), px: Math.round(r.px), py: Math.round(r.y) })), wordCount: words.length };
  } finally {
    await worker.terminate();
  }
}

/**
 * Mapuje OCR řádky (pozice v pixelech obrazu výkresu) na anotace v metrách plánu.
 * Souřadnice obrazu [0..imgW, 0..imgH] → střed plánu [0,0] a metráž widthM × depthM
 * (shodná orientace jako podkladová textura: osa Z je negace Y).
 * Vrací hit strukturu ve shodném tvaru jako vektorová cesta z DXF:
 * { hits, ducts: [{shape, diameterMm, widthMm, heightMm, x, z}],
 *   mounts/levels: [{valueM, x, z}], columns, ceiling }.
 */
export function mapOcrLinesToPlanHits(lines, { widthM, depthM, imgW, imgH } = {}) {
  const wM = Number(widthM) || 0;
  const dM = Number(depthM) || 0;
  const pxW = Math.max(1, Number(imgW) || 1);
  const pxH = Math.max(1, Number(imgH) || 1);

  const hits = [];
  for (const line of lines || []) {
    const hit = classifyAnnotationText(line?.text);
    if (!hit) continue;
    const x = ((Number(line.px) || 0) / pxW - 0.5) * wM;
    const z = -((Number(line.py) || 0) / pxH - 0.5) * dM;
    // normalizace záporné nuly (py přesně ve středu obrazu), aby se nenesla do 3D pozic
    hits.push({ hit, x: x || 0, z: z || 0 });
  }
  const byType = (type) => hits.filter((h) => h.hit.type === type);
  return {
    hits,
    ducts: hits.filter((h) => h.hit.shape).map((h) => ({
      shape: h.hit.shape,
      diameterMm: h.hit.shape === 'round' ? h.hit.diameterMm : null,
      widthMm: h.hit.shape === 'rect' ? h.hit.widthMm : null,
      heightMm: h.hit.shape === 'rect' ? h.hit.heightMm : null,
      x: h.x, z: h.z,
    })),
    mounts: byType('mounting').map((h) => ({ valueM: h.hit.m, x: h.x, z: h.z })),
    levels: byType('level').map((h) => ({ valueM: h.hit.m, x: h.x, z: h.z })),
    columns: byType('column').filter((h) => (h.hit.num || 0) >= 100),
    ceiling: byType('ceiling').map((h) => ({ valueM: h.hit.m, x: h.x, z: h.z }))[0] || null,
  };
}

/**
 * Převod surového DXF textu (LINE / LWPOLYLINE / POLYLINE) na 3D BIM segmenty
 * centrované v 3D prostoru kolem [0, elevationM, 0].
 *
 * Kromě geometrie čar čte z výkresu i anotace (rozměry potrubí, výšky montáže,
 * výšku stropu, podlaží) a stavební strukturu (sloupy, stěny) — z nich složí
 * kompletní 3D trasu i s kontextem budovy. Úseky patřící stěnám a sloupům
 * do potrubní trasy nepatří a vylučují se.
 */
export function convertDxfTextTo3DElements(dxfText, opts = {}, DxfParserCtor = null) {
  if (!dxfText || typeof dxfText !== 'string') {
    throw new Error('DXF soubor je prázdný.');
  }
  const Parser = DxfParserCtor;
  if (!Parser) throw new Error('DXF parser není načten.');
  const parsed = new Parser().parseSync(dxfText);
  const entities = parsed?.entities || [];
  const rawSegments = [];

  entities.forEach((entity, entityIndex) => {
    const type = String(entity.type || '').toUpperCase();
    if (type === 'LINE') {
      const a = entity.start || entity.vertices?.[0];
      const b = entity.end || entity.vertices?.[1];
      if (a && b) {
        rawSegments.push({ x1: Number(a.x) || 0, y1: Number(a.y) || 0, x2: Number(b.x) || 0, y2: Number(b.y) || 0, entityIndex });
      }
    } else if ((type === 'LWPOLYLINE' || type === 'POLYLINE') && Array.isArray(entity.vertices) && entity.vertices.length >= 2) {
      for (let i = 1; i < entity.vertices.length; i += 1) {
        const a = entity.vertices[i - 1];
        const b = entity.vertices[i];
        rawSegments.push({ x1: Number(a.x) || 0, y1: Number(a.y) || 0, x2: Number(b.x) || 0, y2: Number(b.y) || 0, entityIndex });
      }
      if (entity.shape || entity.closed) {
        const a = entity.vertices[entity.vertices.length - 1];
        const b = entity.vertices[0];
        rawSegments.push({ x1: Number(a.x) || 0, y1: Number(a.y) || 0, x2: Number(b.x) || 0, y2: Number(b.y) || 0, entityIndex });
      }
    }
  });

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

  // Anotace a struktura z výkresu (pozice normalizované stejně jako segmenty).
  const annotations = extractPlanAnnotations(entities);
  const structureModel = extractPlanStructure(entities);
  const structureItems = classifyStructure(structureModel, unitFactor).map((item) => (
    item.type === 'circle'
      ? { ...item, circle: { ...item.circle, unitFactor } }
      : { ...item, poly: { ...item.poly, unitFactor } }
  ));
  const structureEntityIndexes = new Set(structureItems.map((item) => item.entityIndex).filter((idx) => idx != null));

  const toPlanM = (x, y) => ({ x: (x - cx) * unitFactor, z: -(y - cy) * unitFactor });
  const ductHits = annotations.ductSizes.map((size) => ({
    shape: size.shape, diameterMm: size.shape === 'round' ? size.diameterMm : null,
    widthMm: size.shape === 'rect' ? size.widthMm : null, heightMm: size.shape === 'rect' ? size.heightMm : null,
    ...toPlanM(size.x, size.y),
  }));
  const mountingHits = annotations.elevations
    .filter((elevation) => elevation.kind === 'mounting')
    .map((elevation) => ({ valueM: elevation.valueM, ...toPlanM(elevation.x, elevation.y) }));
  const levelHits = annotations.elevations
    .filter((elevation) => elevation.kind === 'level')
    .map((elevation) => ({ valueM: elevation.valueM, ...toPlanM(elevation.x, elevation.y) }));

  const normalized = rawSegments
    .filter((s) => !structureEntityIndexes.has(s.entityIndex))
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
    .map((seg, idx) => {
      const midX = (seg.x1 + seg.x2) / 2;
      const midZ = (seg.z1 + seg.z2) / 2;
      const size = nearestHit(ductHits, midX, midZ, 2.5);
      const mounting = nearestHit(mountingHits, seg.x1, seg.z1, 3) ?? nearestHit(levelHits, seg.x1, seg.z1, 3);
      return makeSegmentElement(idx, seg, opts, {
        size,
        elevationM: mounting ? mounting.valueM : null,
      });
    })
    .filter(Boolean);

  const structure = makeStructureElements(structureItems, { cx, cy, ceilingHeightM: annotations.ceilingHeightM });

  return {
    elements,
    structure,
    planInfo: {
      annotationCount: annotations.annotations.length,
      ductSizeAnnotationCount: annotations.ductSizes.length,
      mountingElevationsM: [...new Set(mountingHits.map((hit) => Number(hit.valueM.toFixed(3))))],
      ceilingHeightM: annotations.ceilingHeightM,
      storyLevels: [...new Set(annotations.stories.map((story) => story.level))].sort((a, b) => a - b),
      columnCount: structure.filter((item) => item.kind === 'column').length,
      wallCount: structure.filter((item) => item.kind === 'wall').length,
    },
    widthM: Math.max(4, Number(((maxX - minX) * unitFactor).toFixed(2))),
    depthM: Math.max(4, Number(((maxY - minY) * unitFactor).toFixed(2)))
  };
}

/**
 * Převod 2D značek na výkresu (markers [0..1, 0..1]) na 3D trasu nad podkladovým plánem.
 * Pokud výkres nemá alespoň 2 značky, vytvoří výchozí páteřní trasu dle rozměrů podkladu.
 *
 * S annotationContext ({ducts, mounts, levels} z OCR nebo vektorových anotací) si
 * každý úsek vezme rozměr potrubí od nejbližší anotace (do 2,5 m od středu) a výšku
 * montáže od nejbližší anotace VLH/osy/montáže (do 3 m od začátku úseku).
 */
export function convertPlanMarkersTo3DElements(markers = [], { widthM = 16, depthM = 11, annotationContext = null, ...opts } = {}) {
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

  const ctx = annotationContext
    && ((annotationContext.ducts?.length || 0) + (annotationContext.mounts?.length || 0) + (annotationContext.levels?.length || 0)) > 0
    ? annotationContext : null;

  return segments
    .map((seg, idx) => {
      if (!ctx) return makeSegmentElement(idx, seg, opts);
      const midX = (seg.x1 + seg.x2) / 2;
      const midZ = (seg.z1 + seg.z2) / 2;
      const size = nearestHit(ctx.ducts, midX, midZ, 2.5);
      const mounting = nearestHit(ctx.mounts, seg.x1, seg.z1, 3) ?? nearestHit(ctx.levels, seg.x1, seg.z1, 3);
      return makeSegmentElement(idx, seg, opts, {
        size,
        elevationM: mounting ? mounting.valueM : null,
      });
    })
    .filter(Boolean);
}

/**
 * Vyrenderuje 2D PDF nebo IMAGE výkres na texturu (dataUrl) + spočítá reálné rozměry v metrech
 * podle zvoleného měřítka (např. scaleDenom = 100 znamená 1:100). Vrací i pixelové rozměry
 * obrazu (pixelWidth/pixelHeight) pro přepočet OCR pozic.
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
    const renderScale = Math.min(3.5, 3600 / Math.max(baseVp.width, baseVp.height));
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
      sourceFileUrl: plan.fileUrl,
      dataUrl: canvas.toDataURL('image/png'),
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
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
      pixelWidth: dims.w,
      pixelHeight: dims.h,
      widthM: Number(widthM.toFixed(2)),
      depthM: Number((widthM * ratio).toFixed(2)),
      scaleDenom
    };
  }

  return null;
}

/**
 * Dvoubodová kalibrace měřítka podkladu (PDF/IMAGE) podle reálné délky úseku A–B v metrech.
 * Přepočítá widthM/depthM podkladu a uloží calibratedPxPerM do planInfo i podkladu.
 */
export function calibratePlanUnderlay(underlay, { ptA, ptB, realLengthM, planInfo = null } = {}) {
  const pxW = Number(underlay?.pixelWidth);
  const pxH = Number(underlay?.pixelHeight);
  if (!(pxW > 0) || !(pxH > 0)) {
    throw new Error('Podklad neobsahuje platné rozměry obrazu pro kalibraci.');
  }
  const lenM = Number(realLengthM);
  if (!Number.isFinite(lenM) || lenM <= 0 || lenM > 5000) {
    throw new Error('Zadejte platnou reálnou délku úseku A–B v metrech (0 < L ≤ 5000).');
  }
  if (!ptA || !ptB || ![ptA.x, ptA.y, ptB.x, ptB.y].every(Number.isFinite)) {
    throw new Error('Vyberte dva body A a B přímo na výkresu.');
  }
  const pxDist = Math.hypot(ptB.x - ptA.x, ptB.y - ptA.y);
  if (!(pxDist > 0)) {
    throw new Error('Body A a B nesmí být totožné.');
  }
  const rawPxPerM = pxDist / lenM;
  const calibratedPxPerM = Number(rawPxPerM.toFixed(2));
  const widthM = Number((pxW / rawPxPerM).toFixed(2));
  const depthM = Number((pxH / rawPxPerM).toFixed(2));
  const scaleFactor = Number(underlay.widthM) > 0 ? widthM / Number(underlay.widthM) : 1;

  return {
    calibratedPxPerM,
    scaleFactor,
    underlay: {
      ...underlay,
      widthM,
      depthM,
      calibratedPxPerM,
    },
    planInfo: {
      ...(planInfo || {}),
      calibratedPxPerM,
      widthM,
      depthM,
    },
  };
}


/**
 * Převod označených 2D zón výkresu s VZT výpisem (rozměr, typ, UK/OSA/OK výška,
 * odsazení od stěn) přímo do 3D BIM elementů + referenčních stěn v reálných metrech.
 */
export function convertPlanZonesTo3DElements(zones = [], { widthM = 16, depthM = 11, planId = null, labelPrefix = 'Zóna' } = {}) {
  const valid = (Array.isArray(zones) ? zones : []).filter(
    (z) => z && Number.isFinite(Number(z.x1)) && Number.isFinite(Number(z.y1))
  );
  const elements = [];
  const structure = [];

  valid.forEach((zone, idx) => {
    const discipline = String(zone.discipline || 'VZT').toUpperCase();
    const def = DISCIPLINE_DEFAULTS[discipline] || DISCIPLINE_DEFAULTS.VZT;
    const shape = String(zone.shape || 'RECTANGULAR').toUpperCase();
    const isRound = shape === 'ROUND';
    const widthMm = isRound ? undefined : Math.max(50, Number(zone.widthMm) || def.widthMm);
    const heightMm = isRound ? undefined : Math.max(50, Number(zone.heightMm) || def.heightMm);
    const diameterMm = isRound ? Math.max(50, Number(zone.diameterMm) || def.diameterMm) : undefined;
    const ductHeightMm = isRound ? diameterMm : heightMm;
    const ductWidthMm = isRound ? diameterMm : widthMm;

    const x1 = Number(zone.x1);
    const y1 = Number(zone.y1);
    const x2 = Number.isFinite(Number(zone.x2)) ? Number(zone.x2) : x1;
    const y2 = Number.isFinite(Number(zone.y2)) ? Number(zone.y2) : y1;

    const spanXM = Math.abs(x2 - x1) * widthM;
    const spanZM = Math.abs(y2 - y1) * depthM;
    const autoLenMm = Math.max(500, Math.round(Math.max(spanXM, spanZM) * 1000));
    const lengthMm = Math.max(100, Number(zone.lengthMm) || autoLenMm);

    const dirDeg = Number.isFinite(Number(zone.directionDeg))
      ? Number(zone.directionDeg)
      : (spanZM > spanXM ? 90 : 0);
    const rad = (dirDeg * Math.PI) / 180;
    const rotationY = Number((-rad).toFixed(4));

    const ductTypeNorm = String(zone.ductType || 'STRAIGHT').toUpperCase();
    const verticalSpanMm = ductTypeNorm === 'RISER' ? lengthMm : ductHeightMm;
    const mountMm = Number.isFinite(Number(zone.mountHeightMm)) ? Number(zone.mountHeightMm) : Math.round(def.elevationM * 1000);
    const heightRef = String(zone.heightRef || 'UK').toUpperCase();
    const centerMm = heightRef === 'UK'
      ? mountMm + verticalSpanMm / 2
      : heightRef === 'OK'
        ? mountMm - verticalSpanMm / 2
        : mountMm;
    const ukMm = Math.round(centerMm - ductHeightMm / 2);
    const okMm = Math.round(centerMm + ductHeightMm / 2);
    const ceilingMm = Math.max(1500, Number(zone.ceilingHeightMm) || 3200);
    const hangerLengthMm = Math.max(0, ceilingMm - okMm);

    const x = Number((((x1 + x2) / 2 - 0.5) * widthM).toFixed(3));
    const z = Number((((y1 + y2) / 2 - 0.5) * depthM).toFixed(3));
    const y = Number((centerMm / 1000).toFixed(3));

    const { surfaceAreaM2, weightKg } = calcMetrics(
      isRound ? 'ROUND' : 'RECTANGULAR',
      widthMm || diameterMm,
      heightMm || diameterMm,
      diameterMm || widthMm,
      lengthMm,
      def.densityKgM2
    );

    const dimLabel = isRound ? `Ø${diameterMm}` : `${widthMm}×${heightMm}`;
    const code = zone.code || `P-${String(idx + 1).padStart(2, '0')}`;

    elements.push({
      guid: `2D3D-ZONE-${code}-${String(idx + 1).padStart(3, '0')}`,
      zoneId: zone.id || null,
      code,
      discipline,
      systemType: zone.systemType || 'PRIVOD',
      ductType: zone.ductType || 'STRAIGHT',
      ...(zone.note && /R\s*osy\s*(\d{2,4})/i.test(zone.note) ? { bendRadiusMm: Number(zone.note.match(/R\s*osy\s*(\d{2,4})/i)[1]) } : {}),
      ...(() => {
        const targetDimMatch = zone.note && zone.note.match(/Přechod na\s+(?:Ø(\d{2,4})|(\d{2,4})\s*[x×]\s*(\d{2,4}))/i);
        if (!targetDimMatch) return {};
        if (targetDimMatch[1]) return { targetShape: 'ROUND', targetDiameterMm: Number(targetDimMatch[1]) };
        return { targetShape: 'RECTANGULAR', targetWidthMm: Number(targetDimMatch[2]), targetHeightMm: Number(targetDimMatch[3]) };
      })(),
      name: `${code} ${zone.label || labelPrefix} (${dimLabel}, UK +${ukMm} mm)`,
      ifcType: def.ifcType,
      shape: isRound ? 'ROUND' : 'RECTANGULAR',
      widthMm,
      heightMm,
      diameterMm,
      lengthMm,
      insulationMm: Number(zone.insulationMm) || 0,
      surfaceAreaM2,
      weightKg,
      x,
      y,
      z,
      rotationY,
      ukMm,
      osaMm: Math.round(centerMm),
      okMm,
      ceilingHeightMm: ceilingMm,
      hangerLengthMm,
      distWallLeftMm: zone.distWallLeftMm ?? null,
      distWallRightMm: zone.distWallRightMm ?? null,
      distWallBackMm: zone.distWallBackMm ?? null,
      distWallFrontMm: zone.distWallFrontMm ?? null,
      sourcePlanId: planId || zone.planId || null
    });

    const lenM = lengthMm / 1000;
    const wM = ductWidthMm / 1000;
    const halfExtX = (Math.abs(Math.cos(rad)) * lenM + Math.abs(Math.sin(rad)) * wM) / 2;
    const halfExtZ = (Math.abs(Math.sin(rad)) * lenM + Math.abs(Math.cos(rad)) * wM) / 2;
    const wallThickMm = 150;
    const wallThickM = wallThickMm / 1000;
    const wallHeightM = ceilingMm / 1000;

    const addRefWall = (sideKey, sideLabel, wx, wz, wLenMm, wRotY, distMm) => {
      structure.push({
        guid: `2D3D-STRUKTURA-ZONE-${code}-${sideKey}`,
        discipline: 'STRUKTURA',
        kind: 'wall',
        name: `Stěna ${sideLabel} (${code}, odstup ${distMm} mm)`,
        widthMm: wallThickMm,
        heightMm: ceilingMm,
        lengthMm: Math.max(1500, Math.round(wLenMm)),
        x: Number(wx.toFixed(3)),
        y: Number((wallHeightM / 2).toFixed(3)),
        z: Number(wz.toFixed(3)),
        rotationY: wRotY,
        surfaceAreaM2: null,
        weightKg: null
      });
    };

    const spanXWallMm = (halfExtX * 2 + 1.6) * 1000;
    const spanZWallMm = (halfExtZ * 2 + 1.6) * 1000;

    if (zone.distWallLeftMm != null && Number.isFinite(Number(zone.distWallLeftMm))) {
      const d = Number(zone.distWallLeftMm);
      addRefWall('L', 'levá', x - halfExtX - d / 1000 - wallThickM / 2, z, spanZWallMm, Math.PI / 2, d);
    }
    if (zone.distWallRightMm != null && Number.isFinite(Number(zone.distWallRightMm))) {
      const d = Number(zone.distWallRightMm);
      addRefWall('R', 'pravá', x + halfExtX + d / 1000 + wallThickM / 2, z, spanZWallMm, Math.PI / 2, d);
    }
    if (zone.distWallBackMm != null && Number.isFinite(Number(zone.distWallBackMm))) {
      const d = Number(zone.distWallBackMm);
      addRefWall('B', 'zadní', x, z - halfExtZ - d / 1000 - wallThickM / 2, spanXWallMm, 0, d);
    }
    if (zone.distWallFrontMm != null && Number.isFinite(Number(zone.distWallFrontMm))) {
      const d = Number(zone.distWallFrontMm);
      addRefWall('F', 'přední', x, z + halfExtZ + d / 1000 + wallThickM / 2, spanXWallMm, 0, d);
    }
  });

  return { elements, structure };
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

  const activeZones = Array.isArray(options.zones) ? options.zones : [];
  if (activeZones.length > 0 && (plan.format === 'PDF' || plan.format === 'IMAGE' || plan.format === 'DXF')) {
    const rawUnderlay = (plan.format === 'PDF' || plan.format === 'IMAGE')
      ? await buildPlanUnderlayTexture(plan, { scaleDenom: Number(plan.scaleDenom) || opts.scaleDenom })
      : null;
    const widthM = Number(plan.calibratedWidthM) > 0 ? Number(plan.calibratedWidthM) : (rawUnderlay?.widthM || 16);
    const depthM = Number(plan.calibratedDepthM) > 0 ? Number(plan.calibratedDepthM) : (rawUnderlay?.depthM || 11);
    const underlay = rawUnderlay ? { ...rawUnderlay, widthM, depthM } : null;
    const { elements, structure } = convertPlanZonesTo3DElements(activeZones, {
      widthM,
      depthM,
      planId: plan.id,
      labelPrefix: opts.labelPrefix
    });
    const maxCeilM = Math.max(...activeZones.map((z) => Number(z.ceilingHeightMm) || 0), 0) / 1000 || null;
    return {
      underlay,
      elements,
      structure,
      planInfo: {
        fromZones: true,
        zoneCount: activeZones.length,
        ductSizeAnnotationCount: elements.length,
        mountingElevationsM: [...new Set(elements.map((e) => Number((e.ukMm / 1000).toFixed(3))))],
        ceilingHeightM: maxCeilM,
        storyLevels: [],
        columnCount: 0,
        wallCount: structure.length
      },
      summary: `Převedeno ${elements.length} označených VZT pozic z výkresu „${plan.title}“ do 3D (${structure.length} referenčních stěn z kót odsazení).`
    };
  }

  if (plan.format === 'DXF') {
    const [{ default: DxfParser }, text] = await Promise.all([
      import('dxf-parser'),
      fileUrlToText(plan.fileUrl)
    ]);
    const res = convertDxfTextTo3DElements(text, opts, DxfParser);
    const info = res.planInfo;
    const parts = [`Převedeno ${res.elements.length} 3D segmentů z vektorového DXF výkresu „${plan.title}“.`];
    if (info.ductSizeAnnotationCount) parts.push(`Rozměry potrubí převzaty z ${info.ductSizeAnnotationCount} anotací výkresu.`);
    if (info.mountingElevationsM.length) parts.push(`Výšky montáže z anotací: ${info.mountingElevationsM.map((value) => `${value.toFixed(2)} m`).join(', ')}.`);
    if (info.ceilingHeightM) parts.push(`Výška stropu od podlahy: ${info.ceilingHeightM.toFixed(2)} m.`);
    if (info.storyLevels.length) parts.push(`Podlaží na výkresu: ${info.storyLevels.map((level) => `${level}. NP`).join(', ')}.`);
    if (info.columnCount || info.wallCount) parts.push(`Stavební struktura ve 3D: ${info.columnCount} sloupů, ${info.wallCount} stěn${info.ceilingHeightM ? '' : ' (výška 3,0 m dle výchozí hodnoty)'}.`);
    return {
      underlay: null,
      elements: res.elements,
      structure: res.structure,
      planInfo: res.planInfo,
      summary: parts.join(' ')
    };
  }

  if (plan.format === 'PDF' || plan.format === 'IMAGE') {
    const underlay = await buildPlanUnderlayTexture(plan, { scaleDenom: opts.scaleDenom });

    // OCR rasteru (PDF render i obrázku): rozměry potrubí, výšky montáže, strop, sloupy.
    let ocr = { hits: [], ducts: [], mounts: [], levels: [], columns: [], ceiling: null };
    let ocrNote = '';
    if (options.useOcr !== false) {
      try {
        const imageSource = plan.format === 'PDF' ? underlay.dataUrl : plan.fileUrl;
        const { lines, wordCount } = await extractAnnotationsViaOcr(imageSource, {
          onProgress: options.onOcrProgress,
          minConfidence: options.ocrMinConfidence ?? OCR_MIN_CONFIDENCE,
          lang: options.ocrLang || 'eng',
          includeCzech: Boolean(options.includeCzechOcr),
        });
        ocr = mapOcrLinesToPlanHits(lines, {
          widthM: underlay.widthM, depthM: underlay.depthM,
          imgW: underlay.pixelWidth, imgH: underlay.pixelHeight,
        });
        const found = [
          `${ocr.ducts.length} rozměrů potrubí`,
          `${ocr.mounts.length} výšek montáže`,
          ocr.ceiling ? `strop ${ocr.ceiling.valueM.toFixed(2)} m` : null,
          ocr.columns.length ? `${ocr.columns.length} sloupů` : null,
        ].filter(Boolean).join(', ');
        ocrNote = wordCount
          ? ` OCR přečetl ${wordCount} slov a našel: ${found || 'žádné známé anotace'}.`
          : ' OCR nenašel žádný čitelný text — zkontrolujte kvalitu skenu.';
      } catch (err) {
        ocrNote = ` OCR neprobehl: ${err?.message || err}. Trasa vychází ze značek a výchozího profilu.`;
      }
    }

    const elements = convertPlanMarkersTo3DElements(markers, {
      ...opts,
      widthM: underlay.widthM,
      depthM: underlay.depthM,
      annotationContext: { ducts: ocr.ducts, mounts: ocr.mounts, levels: ocr.levels },
    });

    const ceilingM = ocr.ceiling ? ocr.ceiling.valueM : null;
    const structure = ocr.columns.map((col, i) => ({
      guid: `2D3D-STRUKTURA-OCR-${String(i + 1).padStart(3, '0')}`,
      discipline: 'STRUKTURA',
      kind: 'column',
      name: `Sloup Ø${col.hit.num}`,
      widthMm: col.hit.num,
      heightMm: Math.round((ceilingM || DEFAULT_STRUCTURE_HEIGHT_M) * 1000),
      lengthMm: col.hit.num,
      x: Number(col.x.toFixed(3)),
      y: Number(((ceilingM || DEFAULT_STRUCTURE_HEIGHT_M) / 2).toFixed(3)),
      z: Number(col.z.toFixed(3)),
      rotationY: 0,
      surfaceAreaM2: null,
      weightKg: null
    }));

    const usedMarkers = (markers || []).length >= 2;
    return {
      underlay,
      elements,
      structure,
      planInfo: {
        ocrApplied: ocr.hits.length > 0,
        ductSizeAnnotationCount: ocr.ducts.length,
        mountingElevationsM: [...new Set(ocr.mounts.map((m) => Number(m.valueM.toFixed(3))))],
        ceilingHeightM: ceilingM,
        storyLevels: [...new Set(ocr.hits.filter((h) => h.hit.type === 'story').map((h) => h.hit.lvl))].sort((a, b) => a - b),
        columnCount: structure.length,
        wallCount: 0,
      },
      summary: (usedMarkers
        ? `2D podklad „${plan.title}“ (${underlay.widthM}×${underlay.depthM} m) vložen do 3D a vygenerováno ${elements.length} 3D tras z vašich značek.`
        : `2D podklad „${plan.title}“ (${underlay.widthM}×${underlay.depthM} m) vložen do 3D a připravena výchozí 3D trasa (${elements.length} úseky). Tip: přidejte ve Výkresech 2+ značky pro přesnou trasu.`)
      + ocrNote
    };
  }

  throw new Error('DWG je proprietární formát — pro 2D→3D převod nahrajte výkres v PDF, DXF nebo obrázku.');
}
