import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { fileUrlToText, fileUrlToUint8Array } from './planDataUrl.js';
import { extractAnnotationsViaOcr } from '../ifc/plan2dTo3d.js';

function normText(s) {
  return String(s || '')
    .replace(/\\P/gi, ' ')
    .replace(/%%c/gi, 'Ø')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase();
}

function toMm(rawVal, explicitUnit = '') {
  const n = Number(String(rawVal).replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  const u = String(explicitUnit || '').toLowerCase();
  if (u === 'mm') return Math.round(n);
  if (u === 'cm') return Math.round(n * 10);
  if (u === 'm') return Math.round(n * 1000);
  // Bez jednotky: hodnoty <= 30 bereme jako metry (např. +2,85 -> 2850 mm)
  return Math.abs(n) <= 30 ? Math.round(n * 1000) : Math.round(n);
}

function detectSystemType(textNorm) {
  if (/\b(ZUL|ZULUFT|ZU|SUP|PRIVOD|VZT[\s-]?P)\b/.test(textNorm)) return 'PRIVOD';
  if (/\b(ABL|ABLUFT|AB|ETA|ODVOD|VZT[\s-]?O)\b/.test(textNorm)) return 'ODVOD';
  if (/\b(FOL|FORTLUFT|FO|EHA|VYFUK)\b/.test(textNorm)) return 'VYFUK';
  if (/\b(AUL|AUSSENLUFT|AU|ODA|CERSTVY)\b/.test(textNorm)) return 'CERSTVY';
  if (/\b(UML|UMLUFT|CIRKULACE|CIRK)\b/.test(textNorm)) return 'CIRKULACE';
  return null;
}

function detectDuctType(textNorm) {
  if (/\b(BSK|BPK|KLAPKA|RKL|VSR|DROSSEL|BRANDSCHUTZ)\b/.test(textNorm)) return 'DAMPER';
  if (/\b(SD|SCHALLD|TLUMIC)\b/.test(textNorm)) return 'SILENCER';
  if (/\b(BOGEN\s*90|KOLENO\s*90|90\s*°)\b/.test(textNorm)) return 'ELBOW_90';
  if (/\b(BOGEN\s*45|KOLENO\s*45|45\s*°)\b/.test(textNorm)) return 'ELBOW_45';
  if (/\b(T[\s-]?STUCK|T[\s-]?KUS|ABZWEIG|ODBOCKA)\b/.test(textNorm)) return 'TEE';
  if (/\b(UBERGANG|REDUKCE|PRECHOD)\b/.test(textNorm)) return 'REDUCER';
  if (/\b(ETAGE|ETAZKA|VERSPRUNG|ODSKOK)\b/.test(textNorm)) return 'OFFSET';
  return null;
}

function parseDuctDimensionsFromText(rawText) {
  const cleaned = String(rawText || '').replace(/%%c/gi, 'Ø');
  const results = [];

  // Čtyřhranné: 500x300, 500×300, 500/300, 500*300 (min 80 mm, max 3500 mm; vyloučí měřítka 1/100 a data)
  const rectRe = /(?:^|[^\d])(\d{2,4})\s*[x×/*]\s*(\d{2,4})(?!\d)/gi;
  let m;
  while ((m = rectRe.exec(cleaned)) !== null) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a >= 80 && a <= 3500 && b >= 80 && b <= 3500) {
      // Pokud je oddělovač '/', vyfiltruj zjevné kódy typu 1900/2026
      if (m[0].includes('/') && (a > 2000 || b > 2000)) continue;
      results.push({ shape: 'RECTANGULAR', widthMm: a, heightMm: b, diameterMm: null });
    }
  }

  // Kruhové / SPIRO: Ø315, ⌀250, DN 250, DN200, d315, D=400
  const roundRe = /(?:[ø⌀]|(?:\bDN|\bØ|\bD)\s*[=:]?\s*)(\d{2,4})(?!\d)/gi;
  while ((m = roundRe.exec(cleaned)) !== null) {
    const d = Number(m[1]);
    if (d >= 63 && d <= 2500) {
      results.push({ shape: 'ROUND', widthMm: null, heightMm: null, diameterMm: d });
    }
  }

  return results;
}

function parseElevationFromText(textNorm) {
  // UK / UKK / UKL / UKR / SP.HR.
  const uk = textNorm.match(/\b(?:UKK|UKL|UKR|UK|SP\.?\s*HR\.?)\s*[=:]?\s*([+-]?\d{1,4}(?:[.,]\d{1,3})?)\s*(MM|CM|M)?\b/);
  if (uk) {
    const mm = toMm(uk[1], uk[2]);
    if (mm != null && mm >= -3000 && mm <= 30000) return { heightRef: 'UK', mountHeightMm: mm };
  }
  // OK / OKK / OKL / OKR / H.HR.
  const ok = textNorm.match(/\b(?:OKK|OKL|OKR|OK|H\.?\s*HR\.?)\s*[=:]?\s*([+-]?\d{1,4}(?:[.,]\d{1,3})?)\s*(MM|CM|M)?\b/);
  if (ok) {
    const mm = toMm(ok[1], ok[2]);
    if (mm != null && mm >= -3000 && mm <= 30000) return { heightRef: 'OK', mountHeightMm: mm };
  }
  // OSA / ACHSE / VLH / MITTE / MONT
  const osa = textNorm.match(/\b(?:OSA|ACHSE|VLH|MITTE|MONT(?:AGE)?)\s*[=:]?\s*([+-]?\d{1,4}(?:[.,]\d{1,3})?)\s*(MM|CM|M)?\b/);
  if (osa) {
    const mm = toMm(osa[1], osa[2]);
    if (mm != null && mm >= -3000 && mm <= 30000) return { heightRef: 'OSA', mountHeightMm: mm };
  }
  return null;
}

function parseCeilingFromText(textNorm) {
  const m = textNorm.match(/\b(?:UKD|STROP|DECKE|LH|RH)\s*[=:]?\s*([+-]?\d{1,4}(?:[.,]\d{1,3})?)\s*(MM|CM|M)?\b/);
  if (!m) return null;
  const mm = toMm(m[1], m[2]);
  return mm != null && mm >= 1800 && mm <= 30000 ? mm : null;
}

function parseInsulationFromText(textNorm) {
  const m = textNorm.match(/\b(?:ISO|IZOL(?:ACE)?|DAMMUNG|ARMAFLEX|STEINWOLLE)\s*[=:]?\s*(\d{2,3})\s*(?:MM)?\b/);
  if (!m) return null;
  const mm = Number(m[1]);
  return mm >= 10 && mm <= 250 ? mm : null;
}

function parseLengthFromText(textNorm) {
  const m = textNorm.match(/\bL\s*[=:]\s*(\d{1,5}(?:[.,]\d{1,2})?)\s*(MM|CM|M)?\b/);
  if (!m) return null;
  const mm = toMm(m[1], m[2]);
  return mm != null && mm >= 100 && mm <= 100000 ? mm : null;
}

function parseWallDistanceFromText(textNorm) {
  const m = textNorm.match(/\b(?:WAND|STENA|ABSTAND|ODSTUP|OD\s+STENY)\s*(LINKS|LEVA|L|RECHTS|PRAVA|P|R|HINTEN|ZADNI|Z|VORNE|PREDNI)?\s*[=:]?\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*(MM|CM|M)?\b/);
  if (!m) return null;
  const mm = toMm(m[2], m[3] || 'mm');
  if (mm == null || mm < 0 || mm > 20000) return null;
  const sideToken = m[1] || '';
  if (/^(LINKS|LEVA|L)$/.test(sideToken)) return { side: 'distWallLeftMm', mm };
  if (/^(RECHTS|PRAVA|P|R)$/.test(sideToken)) return { side: 'distWallRightMm', mm };
  if (/^(VORNE|PREDNI)$/.test(sideToken)) return { side: 'distWallFrontMm', mm };
  return { side: 'distWallBackMm', mm };
}

/**
 * Čistý parser textových položek z označené zóny ({ text, rx, ry } kde rx, ry ∈ [0..1] v rámci zóny)
 * na pole VZT položek připravených k uložení přes POST /api/plans/:id/zones.
 */
export function parseZoneTextsToVztSpecs(items = [], {
  coords,
  nextIndex = 1,
  estimatedLengthMm = 2000,
  directionDeg = 0,
  defaultDiscipline = 'VZT'
} = {}) {
  const cleanItems = (Array.isArray(items) ? items : [])
    .map((it) => ({
      text: String(it?.text || '').trim(),
      norm: normText(it?.text),
      rx: Number.isFinite(Number(it?.rx)) ? Number(it.rx) : 0.5,
      ry: Number.isFinite(Number(it?.ry)) ? Number(it.ry) : 0.5
    }))
    .filter((it) => it.text.length > 0);

  const rawTexts = [...new Set(cleanItems.map((it) => it.text))];
  const fullNorm = cleanItems.map((it) => it.norm).join(' | ');

  // Najdi všechny globální i poziční údaje v zóně
  const globalSystem = detectSystemType(fullNorm) || 'PRIVOD';
  const globalDuctType = detectDuctType(fullNorm) || 'STRAIGHT';
  const globalCeiling = cleanItems.map((i) => parseCeilingFromText(i.norm)).find(Boolean) || 3400;
  const globalInsulation = cleanItems.map((i) => parseInsulationFromText(i.norm)).find(Boolean) || 0;
  const globalLength = cleanItems.map((i) => parseLengthFromText(i.norm)).find(Boolean) || Math.max(500, Math.round(estimatedLengthMm || 2000));

  const elevations = [];
  const systems = [];
  const ductTypes = [];
  const dims = [];
  const walls = { distWallLeftMm: null, distWallRightMm: null, distWallBackMm: null, distWallFrontMm: null };

  for (const it of cleanItems) {
    const sys = detectSystemType(it.norm);
    if (sys) systems.push({ value: sys, rx: it.rx, ry: it.ry });

    const dt = detectDuctType(it.norm);
    if (dt) ductTypes.push({ value: dt, rx: it.rx, ry: it.ry });

    const el = parseElevationFromText(it.norm);
    if (el) elevations.push({ ...el, rx: it.rx, ry: it.ry });

    const wd = parseWallDistanceFromText(it.norm);
    if (wd && walls[wd.side] == null) walls[wd.side] = wd.mm;

    const foundDims = parseDuctDimensionsFromText(it.text);
    for (const d of foundDims) {
      dims.push({ ...d, rx: it.rx, ry: it.ry, raw: it.text });
    }

    // Samostatné kótovací číslo u okraje zóny (např. 250 u levé hrany = odstup 250 mm od stěny)
    if (!foundDims.length && !el && !wd && /^\d{2,4}$/.test(it.text)) {
      const val = Number(it.text);
      if (val >= 50 && val <= 2500) {
        if (it.rx <= 0.22 && walls.distWallLeftMm == null) walls.distWallLeftMm = val;
        else if (it.rx >= 0.78 && walls.distWallRightMm == null) walls.distWallRightMm = val;
        else if (it.ry <= 0.22 && walls.distWallBackMm == null) walls.distWallBackMm = val;
        else if (it.ry >= 0.78 && walls.distWallFrontMm == null) walls.distWallFrontMm = val;
      }
    }
  }

  const nearest = (arr, rx, ry) => {
    if (!arr.length) return null;
    let best = arr[0];
    let bestD = Infinity;
    for (const item of arr) {
      const d = Math.hypot(item.rx - rx, item.ry - ry);
      if (d < bestD) { best = item; bestD = d; }
    }
    return best;
  };

  // Deduplikace identických rozměrů na téměř stejném místě
  const uniqueDims = [];
  for (const d of dims) {
    const key = d.shape === 'ROUND' ? `R:${d.diameterMm}` : `Q:${d.widthMm}x${d.heightMm}`;
    const dup = uniqueDims.some((u) => {
      const uKey = u.shape === 'ROUND' ? `R:${u.diameterMm}` : `Q:${u.widthMm}x${u.heightMm}`;
      return uKey === key && Math.hypot(u.rx - d.rx, u.ry - d.ry) < 0.12;
    });
    if (!dup) uniqueDims.push(d);
  }

  const noteSnippet = rawTexts.length
    ? `Auto-výpis ze zóny: ${rawTexts.slice(0, 12).join(' | ')}`.slice(0, 480)
    : 'Auto-výpis ze zóny (bez rozpoznaných textových kót — doplňte rozměr dle výkresu)';

  const baseCoords = coords || { x1: 0.2, y1: 0.2, x2: 0.4, y2: 0.35, pageNumber: 1 };

  // Pokud v zóně nejsou rozpoznané rozměry, vrátí 1 předvyplněnou položku z kontextu
  if (!uniqueDims.length) {
    const el = elevations[0] || { heightRef: 'UK', mountHeightMm: 2800 };
    return {
      items: [{
        ...baseCoords,
        code: `P-${String(nextIndex).padStart(2, '0')}`,
        label: `Auto zóna (${globalSystem})`,
        discipline: defaultDiscipline,
        systemType: globalSystem,
        ductType: globalDuctType,
        shape: 'RECTANGULAR',
        widthMm: 500,
        heightMm: 300,
        diameterMm: null,
        lengthMm: globalLength,
        insulationMm: globalInsulation,
        directionDeg,
        mountHeightMm: el.mountHeightMm,
        heightRef: el.heightRef,
        ceilingHeightMm: globalCeiling,
        ...walls,
        note: noteSnippet
      }],
      rawTexts,
      detectedCount: 0
    };
  }

  // Vygeneruj položku pro každé nalezené potrubí v označené zóně (max 12 položek na 1 výřez)
  const zoneW = Math.max(0.01, baseCoords.x2 - baseCoords.x1);
  const zoneH = Math.max(0.01, baseCoords.y2 - baseCoords.y1);

  const built = uniqueDims.slice(0, 12).map((d, i) => {
    const sys = nearest(systems, d.rx, d.ry)?.value || globalSystem;
    const dt = nearest(ductTypes, d.rx, d.ry)?.value || globalDuctType;
    const el = nearest(elevations, d.rx, d.ry) || { heightRef: 'UK', mountHeightMm: 2800 };
    const dimText = d.shape === 'ROUND' ? `Ø${d.diameterMm}` : `${d.widthMm}×${d.heightMm}`;

    // Pro více tras v jedné zóně je jemně rozprostřeme v rámci označeného obdélníku, ať se ve 3D nepřekrývají
    const subCoords = uniqueDims.length === 1
      ? baseCoords
      : {
          pageNumber: baseCoords.pageNumber || 1,
          x1: Math.max(0, Math.min(1, baseCoords.x1 + Math.max(0, d.rx - 0.15) * zoneW)),
          x2: Math.max(0, Math.min(1, baseCoords.x1 + Math.min(1, d.rx + 0.15) * zoneW)),
          y1: Math.max(0, Math.min(1, baseCoords.y1 + Math.max(0, d.ry - 0.15) * zoneH)),
          y2: Math.max(0, Math.min(1, baseCoords.y1 + Math.min(1, d.ry + 0.15) * zoneH))
        };

    return {
      ...subCoords,
      code: `P-${String(nextIndex + i).padStart(2, '0')}`,
      label: `${sys} ${dimText}`,
      discipline: defaultDiscipline,
      systemType: sys,
      ductType: dt,
      shape: d.shape,
      widthMm: d.widthMm,
      heightMm: d.heightMm,
      diameterMm: d.diameterMm,
      lengthMm: globalLength,
      insulationMm: globalInsulation,
      directionDeg,
      mountHeightMm: el.mountHeightMm,
      heightRef: el.heightRef,
      ceilingHeightMm: globalCeiling,
      ...walls,
      note: noteSnippet
    };
  });

  return {
    items: built,
    rawTexts,
    detectedCount: uniqueDims.length
  };
}

/** Ořízne označenou část obrázku/canvasu do vysokého rozlišení pro přesné OCR drobných kót. */
async function ocrZoneCropFromCanvas(sourceCanvas, coords) {
  const sx = Math.floor(coords.x1 * sourceCanvas.width);
  const sy = Math.floor(coords.y1 * sourceCanvas.height);
  const sw = Math.max(16, Math.ceil((coords.x2 - coords.x1) * sourceCanvas.width));
  const sh = Math.max(16, Math.ceil((coords.y2 - coords.y1) * sourceCanvas.height));

  const scale = Math.max(1, Math.min(3, 1800 / Math.max(sw, sh)));
  const crop = document.createElement('canvas');
  crop.width = Math.ceil(sw * scale);
  crop.height = Math.ceil(sh * scale);
  const ctx = crop.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, crop.width, crop.height);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, crop.width, crop.height);

  const { lines } = await extractAnnotationsViaOcr(crop.toDataURL('image/png'), {
    minConfidence: 30,
    includeCzech: true
  });
  return (lines || []).map((l) => ({
    text: l.text,
    rx: l.px / Math.max(1, crop.width),
    ry: l.py / Math.max(1, crop.height)
  }));
}

/**
 * Automatická extrakce VZT výpisu z označené zóny (A->B) v PDF / DXF / IMAGE výkresu.
 */
export async function extractVztSpecsFromPlanZone(plan, coords, { nextIndex = 1, scaleDenom = 100 } = {}) {
  const x1 = Math.min(Number(coords.x1), Number(coords.x2));
  const x2 = Math.max(Number(coords.x1), Number(coords.x2));
  const y1 = Math.min(Number(coords.y1), Number(coords.y2));
  const y2 = Math.max(Number(coords.y1), Number(coords.y2));
  const dx = Math.max(0.005, x2 - x1);
  const dy = Math.max(0.005, y2 - y1);
  const directionDeg = dy > dx ? 90 : 0;
  const pageNumber = Number(coords.pageNumber) || 1;
  const normCoords = { x1, y1, x2, y2, pageNumber };

  let extractedItems = [];
  let method = 'geometry';
  let estimatedLengthMm = 2000;

  if (plan?.format === 'PDF' && plan.fileUrl) {
    const [pdfjs, bytes] = await Promise.all([
      import('pdfjs-dist'),
      fileUrlToUint8Array(plan.fileUrl)
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
    const safePage = Math.min(Math.max(1, pageNumber), doc.numPages);
    const page = await doc.getPage(safePage);
    const vp = page.getViewport({ scale: 1 });

    // Odhad délky z rozměru PDF papíru × měřítko
    const paperM = 0.0254 / 72;
    const planW = vp.width * paperM * (Number(scaleDenom) || 100);
    const planH = vp.height * paperM * (Number(scaleDenom) || 100);
    estimatedLengthMm = Math.max(500, Math.min(25000, Math.round(Math.max(dx * planW, dy * planH) * 1000)));

    // 1) Vektorová textová vrstva PDF (okamžitá a přesná pro CAD výkresy)
    const textContent = await page.getTextContent();
    const pad = 0.015;
    const rawPdfItems = [];
    for (const item of textContent.items || []) {
      const str = String(item?.str || '').trim();
      if (!str || !Array.isArray(item.transform)) continue;
      const [vx, vy] = vp.convertToViewportPoint(item.transform[4], item.transform[5]);
      const nx = vx / Math.max(1, vp.width);
      const ny = vy / Math.max(1, vp.height);
      if (nx >= x1 - pad && nx <= x2 + pad && ny >= y1 - pad && ny <= y2 + pad) {
        rawPdfItems.push({
          text: str,
          rx: Math.max(0, Math.min(1, (nx - x1) / dx)),
          ry: Math.max(0, Math.min(1, (ny - y1) / dy))
        });
      }
    }

    // Sloučení těsně sousedících PDF fragmentů do řádků (CAD často dělí „500“ „x“ „300“)
    const rows = [];
    for (const it of rawPdfItems.sort((a, b) => a.ry - b.ry || a.rx - b.rx)) {
      const row = rows.find((r) => Math.abs(r.ry - it.ry) < 0.045 && Math.abs(r.lastRx - it.rx) < 0.25);
      if (row) {
        row.text += ` ${it.text}`;
        row.lastRx = it.rx;
      } else {
        rows.push({ text: it.text, rx: it.rx, ry: it.ry, lastRx: it.rx });
      }
    }

    if (rows.length > 0) {
      extractedItems = rows;
      method = 'PDF vektor';
    } else {
      // 2) Fallback: naskenované PDF -> vysoké rozlišení jen pro označenou zónu + OCR
      const renderScale = Math.min(4, 3200 / Math.max(vp.width, vp.height));
      const rvp = page.getViewport({ scale: renderScale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(rvp.width);
      canvas.height = Math.ceil(rvp.height);
      await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport: rvp }).promise;
      try {
        extractedItems = await ocrZoneCropFromCanvas(canvas, normCoords);
        method = 'PDF High-Res OCR';
      } catch {
        method = 'PDF geometrie';
      }
    }
  } else if (plan?.format === 'DXF' && plan.fileUrl) {
    const [{ default: DxfParser }, text] = await Promise.all([
      import('dxf-parser'),
      fileUrlToText(plan.fileUrl)
    ]);
    const parsed = new DxfParser().parseSync(text);
    const entities = parsed?.entities || [];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const points = [];
    for (const e of entities) {
      const pts = [e.start, e.end, e.startPoint, e.insertionPoint, e.position, e.center, ...(e.vertices || [])].filter(Boolean);
      for (const p of pts) {
        const px = Number(p.x), py = Number(p.y);
        if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
        minX = Math.min(minX, px); maxX = Math.max(maxX, px);
        minY = Math.min(minY, py); maxY = Math.max(maxY, py);
        points.push(p);
      }
    }
    if (points.length && maxX > minX && maxY > minY) {
      const span = Math.max(maxX - minX, maxY - minY);
      const unitFactor = span > 500 ? 0.001 : 1;
      estimatedLengthMm = Math.max(500, Math.min(25000, Math.round(Math.max(dx * (maxX - minX), dy * (maxY - minY)) * unitFactor * 1000)));
      const pad = 0.02;
      for (const e of entities) {
        const t = String(e.type || '').toUpperCase();
        if (t !== 'TEXT' && t !== 'MTEXT') continue;
        const p = e.startPoint || e.insertionPoint || e.position;
        if (!p) continue;
        const nx = (Number(p.x) - minX) / (maxX - minX);
        const ny = 1 - (Number(p.y) - minY) / (maxY - minY);
        if (nx >= x1 - pad && nx <= x2 + pad && ny >= y1 - pad && ny <= y2 + pad) {
          extractedItems.push({
            text: String(e.text || '').trim(),
            rx: Math.max(0, Math.min(1, (nx - x1) / dx)),
            ry: Math.max(0, Math.min(1, (ny - y1) / dy))
          });
        }
      }
      method = 'DXF vektor';
    }
  } else if (plan?.format === 'IMAGE' && plan.fileUrl) {
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = plan.fileUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 1600;
      canvas.height = img.naturalHeight || 1100;
      canvas.getContext('2d').drawImage(img, 0, 0);
      extractedItems = await ocrZoneCropFromCanvas(canvas, normCoords);
      method = 'IMAGE High-Res OCR';
    } catch {
      method = 'IMAGE geometrie';
    }
  }

  const parsed = parseZoneTextsToVztSpecs(extractedItems, {
    coords: normCoords,
    nextIndex,
    estimatedLengthMm,
    directionDeg,
    defaultDiscipline: ['VZT', 'VODA', 'TOPENI', 'ELEKTRO'].includes(plan?.discipline) ? plan.discipline : 'VZT'
  });

  return { ...parsed, method };
}
