/**
 * Extrakce anotací a stavební struktury z entit 2D výkresu (DXF) pro převod 2D→3D.
 *
 * Rozpoznává:
 *  - rozměry potrubí z textových anotací (Ø400, 500×300, %%c400)
 *  - výšky montáže (VLH / osá / montáž + hodnota, např. „VLH +2.800“)
 *  - výšku stropu od podlahy (text obsahující „strop“ + hodnota)
 *  - podlaží („1. NP“, „2NP“, „3. poschodí“)
 *  - stavební strukturu: kruhové entity (sloupy) a uzavřené polyčáry (kandidáti
 *    na sloupy / stěny) — filtrování na reálné rozměry dělá volající po známém
 *    přepočtu jednotek výkresu na metry.
 *
 * Pozice jsou v jednotkách výkresu; převod do metrů provádí volající stejnou
 * normalizací jako u segmentů trasy (unitFactor + posun na střed).
 */

const MTEXT_LINE_BREAK = /\\P/gi;

/** Normalizace textu anotace: MTEXT řádky, DXF kód Ø (%%c), diakritika, velikost písma. */
export function normalizeAnnotationText(text) {
  return String(text ?? '')
    .replace(MTEXT_LINE_BREAK, ' ')
    .replace(/%%c/gi, 'Ø')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** Rozměr potrubí z textu: „Ø400“, „%%c 400“, „500×300“, „500 x 300“. */
export function parseDuctSize(text) {
  const rect = text.match(/(\d{3,4})\s*[x×]\s*(\d{3,4})/);
  if (rect) {
    const widthMm = Number(rect[1]);
    const heightMm = Number(rect[2]);
    if (widthMm >= 50 && widthMm <= 3000 && heightMm >= 50 && heightMm <= 3000) {
      return { shape: 'rect', widthMm, heightMm };
    }
  }
  const round = text.match(/[ø⌀]\s*(\d{2,4})/);
  if (round) {
    const diameterMm = Number(round[1]);
    if (diameterMm >= 50 && diameterMm <= 3000) return { shape: 'round', diameterMm };
  }
  return null;
}

/** Výšková hodnota z textu („+2.800“, „2,8 m“, „VLH +2.800“) v metrech, jinak null. */
export function parseElevationM(text) {
  const m = text.match(/([+-]?\d{1,2}[.,]\d{1,3})/);
  if (!m) return null;
  const value = Number(m[1].replace(',', '.'));
  if (!Number.isFinite(value) || value < -5 || value > 80) return null;
  return value;
}

const MOUNTING_RE = /\b(vlh|osa|mont)\b/;

/**
 * Klasifikace jednoho textu anotace (DXF i OCR) na typ s hodnotou.
 * Vrací { type, label, value, …} nebo null pro nerozpoznaný text.
 */
export function classifyAnnotationText(text) {
  const t = normalizeAnnotationText(text);
  const size = parseDuctSize(t);
  const elev = parseElevationM(t);

  if (/sloup/.test(t)) {
    const col = t.match(/[ø⌀]?\s*(\d{2,4})/);
    return { type: 'column', label: 'sloup', value: col ? `Ø${col[1]}` : '—', num: col ? Number(col[1]) : null };
  }
  if (size) {
    return {
      ...size, label: 'potrubí',
      value: size.shape === 'round' ? `Ø${size.diameterMm}` : `${size.widthMm}×${size.heightMm}`,
    };
  }
  if (elev != null && MOUNTING_RE.test(t)) return { type: 'mounting', label: 'výška montáže', value: `${elev} m`, m: elev };
  if (elev != null && /strop/.test(t)) return { type: 'ceiling', label: 'výška stropu', value: `${elev} m`, m: elev };

  const story = t.match(/\b(\d{1,2})\s*\.?\s*(?:np|n\.p\.)\b/) || (/poschod/.test(t) ? t.match(/\b(\d{1,2})\b/) : null);
  if (story) return { type: 'story', label: 'podlaží', value: `${story[1]}. NP`, lvl: Number(story[1]) };
  if (elev != null) return { type: 'level', label: 'úroveň', value: `${elev} m`, m: elev };
  return null;
}

/** Pozice entity pro anotaci (TEXT: startPoint, MTEXT: insertionPoint/position…). */
function annotationPoint(entity) {
  const p = entity.startPoint || entity.insertionPoint || entity.position
    || entity.center || (Array.isArray(entity.vertices) ? entity.vertices[0] : null);
  return p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)) ? { x: Number(p.x), y: Number(p.y) } : null;
}

/**
 * Sběr anotací z naparsovaných entit DXF.
 * Vrací { annotations, ductSizes, elevations, ceilingHeightM, stories } — pozice
 * v jednotkách výkresu, rozměry potrubí v mm, výšky v m.
 */
export function extractPlanAnnotations(entities) {
  const annotations = [];
  const ductSizes = [];
  const elevations = [];
  const stories = [];
  let ceilingHeightM = null;

  for (const entity of entities || []) {
    const type = String(entity.type || '').toUpperCase();
    if (type !== 'TEXT' && type !== 'MTEXT') continue;
    const rawText = String(entity.text || '').trim();
    if (!rawText) continue;
    const point = annotationPoint(entity);
    if (!point) continue;

    const text = normalizeAnnotationText(rawText);
    annotations.push({ text: rawText, x: point.x, y: point.y, heightMm: Number(entity.textHeight) || null });

    const size = parseDuctSize(text);
    if (size) ductSizes.push({ ...size, x: point.x, y: point.y, text: rawText });

    const elevation = parseElevationM(text);
    if (elevation != null) {
      if (MOUNTING_RE.test(text)) elevations.push({ kind: 'mounting', valueM: elevation, x: point.x, y: point.y, text: rawText });
      else if (/strop/.test(text) && elevation > 1.5) ceilingHeightM = Math.max(ceilingHeightM ?? 0, elevation);
      else elevations.push({ kind: 'level', valueM: elevation, x: point.x, y: point.y, text: rawText });
    }

    const story = text.match(/\b(\d{1,2})\s*\.?\s*(?:np|n\.p\.)\b/) || (/poschod/.test(text) ? text.match(/\b(\d{1,2})\b/) : null);
    if (story) stories.push({ level: Number(story[1]), x: point.x, y: point.y, text: rawText });
  }

  return { annotations, ductSizes, elevations, ceilingHeightM, stories };
}

/**
 * Sběr kandidátů stavební struktury z naparsovaných entit DXF (bez filtrování
 * velikosti — ten dělá volající po přepočtu jednotek). Každý kandidát nese
 * entityIndex, aby volající mohl tyto entity vyřadit z potrubních segmentů:
 *  - circles: CIRCLE entity (sloupy jsou v plánech často kruhové)
 *  - closedPolys: uzavřené LWPOLYLINE/POLYLINE s obálkou {cx, cy, w, h}
 */
export function extractPlanStructure(entities) {
  const circles = [];
  const closedPolys = [];

  (entities || []).forEach((entity, entityIndex) => {
    const type = String(entity.type || '').toUpperCase();

    if (type === 'CIRCLE' && entity.center && Number.isFinite(Number(entity.radius))) {
      circles.push({ x: Number(entity.center.x), y: Number(entity.center.y), r: Number(entity.radius), entityIndex });
      return;
    }

    if ((type === 'LWPOLYLINE' || type === 'POLYLINE')
      && Array.isArray(entity.vertices) && entity.vertices.length >= 3
      && (entity.shape || entity.closed)) {
      let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
      for (const vertex of entity.vertices) {
        const x = Number(vertex?.x); const y = Number(vertex?.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
      if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return;
      closedPolys.push({ cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY, entityIndex });
    }
  });

  return { circles, closedPolys };
}
