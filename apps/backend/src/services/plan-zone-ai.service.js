import { plansService } from './plans.service.js';
import { HttpError } from '../utils/http-error.js';

const ALLOWED_SYSTEMS = new Set(['PRIVOD', 'ODVOD', 'VYFUK', 'CERSTVY', 'CIRKULACE', 'JINE']);
const ALLOWED_DUCT_TYPES = new Set([
  'STRAIGHT', 'ELBOW_90', 'ELBOW_45', 'TEE', 'REDUCER', 'OFFSET',
  'DAMPER', 'SILENCER', 'END_CAP', 'DIFFUSER'
]);
const ALLOWED_SHAPES = new Set(['RECTANGULAR', 'ROUND', 'OVAL']);
const ALLOWED_REFS = new Set(['UK', 'OSA', 'OK']);

function parseDataUrlImage(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!m) throw new HttpError(400, 'Neplatný formát výřezu obrázku (očekáván data:image/png|jpeg|webp;base64).');
  const mimeType = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  const base64Data = m[2].replace(/\s+/g, '');
  const decodedBytes = Math.floor((base64Data.length * 3) / 4);
  if (decodedBytes > 3.5 * 1024 * 1024) {
    throw new HttpError(413, 'Výřez obrázku překračuje limit 3,5 MB.');
  }
  return { mimeType, base64Data };
}

function clampInt(val, min, max, fallback = null) {
  if (val === undefined || val === null || val === '') return fallback;
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeAiItems(rawItems, ctx) {
  if (!Array.isArray(rawItems)) return [];
  const { coords, nextIndex = 1, defaultDiscipline = 'VZT', zoneWidthM = 4, zoneHeightM = 3 } = ctx;
  const base = coords || { x1: 0.2, y1: 0.2, x2: 0.4, y2: 0.35, pageNumber: 1 };
  const zoneW = Math.max(0.01, base.x2 - base.x1);
  const zoneH = Math.max(0.01, base.y2 - base.y1);
  const fallbackLenMm = Math.max(500, Math.min(25000, Math.round(Math.max(zoneWidthM, zoneHeightM) * 1000)));

  const out = [];
  rawItems.slice(0, 20).forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return;
    const shapeRaw = String(raw.shape || 'RECTANGULAR').toUpperCase();
    const shape = ALLOWED_SHAPES.has(shapeRaw) ? shapeRaw : 'RECTANGULAR';
    const sysRaw = String(raw.systemType || 'PRIVOD').toUpperCase();
    const systemType = ALLOWED_SYSTEMS.has(sysRaw) ? sysRaw : 'PRIVOD';
    const dtRaw = String(raw.ductType || 'STRAIGHT').toUpperCase();
    const ductType = ALLOWED_DUCT_TYPES.has(dtRaw) ? dtRaw : 'STRAIGHT';
    const refRaw = String(raw.heightRef || 'UK').toUpperCase();
    const heightRef = ALLOWED_REFS.has(refRaw) ? refRaw : 'UK';

    const widthMm = shape === 'ROUND' ? null : clampInt(raw.widthMm, 50, 5000, 500);
    const heightMm = shape === 'ROUND' ? null : clampInt(raw.heightMm, 50, 5000, 300);
    const diameterMm = shape === 'ROUND' ? clampInt(raw.diameterMm, 50, 5000, 250) : null;

    const defaultFittingLen = ductType === 'STRAIGHT'
      ? fallbackLenMm
      : (ductType === 'REDUCER' || ductType === 'OFFSET' ? 500 : ductType === 'SILENCER' ? 1000 : 400);
    const lengthMm = clampInt(raw.lengthMm, 50, 100000, defaultFittingLen);

    const rx = Number.isFinite(Number(raw.rx)) ? Math.max(0.05, Math.min(0.95, Number(raw.rx))) : (0.2 + ((idx % 4) * 0.2));
    const ry = Number.isFinite(Number(raw.ry)) ? Math.max(0.05, Math.min(0.95, Number(raw.ry))) : (0.25 + (Math.floor(idx / 4) * 0.25));
    const halfSpan = rawItems.length <= 1 ? 0.5 : 0.14;

    const transitionNote = raw.targetDim ? `Přechod na ${String(raw.targetDim).trim()}` : '';
    const rawNote = raw.note ? String(raw.note).trim() : '';
    const note = [transitionNote, rawNote].filter(Boolean).join(' • ').slice(0, 500) || null;

    const dimLabel = shape === 'ROUND' ? `Ø${diameterMm}` : `${widthMm}×${heightMm}`;
    const label = String(raw.label || `${systemType} ${dimLabel}${transitionNote ? ` (${transitionNote})` : ''}`).trim().slice(0, 180);

    out.push({
      pageNumber: clampInt(base.pageNumber, 1, 500, 1),
      x1: Number(Math.max(0, Math.min(1, base.x1 + Math.max(0, rx - halfSpan) * zoneW)).toFixed(4)),
      x2: Number(Math.max(0, Math.min(1, base.x1 + Math.min(1, rx + halfSpan) * zoneW)).toFixed(4)),
      y1: Number(Math.max(0, Math.min(1, base.y1 + Math.max(0, ry - halfSpan) * zoneH)).toFixed(4)),
      y2: Number(Math.max(0, Math.min(1, base.y1 + Math.min(1, ry + halfSpan) * zoneH)).toFixed(4)),
      code: `P-${String(nextIndex + out.length).padStart(2, '0')}`,
      label,
      discipline: defaultDiscipline,
      systemType,
      ductType,
      shape,
      widthMm,
      heightMm,
      diameterMm,
      lengthMm,
      insulationMm: clampInt(raw.insulationMm, 0, 300, 0),
      directionDeg: Number.isFinite(Number(raw.directionDeg)) ? Math.max(-360, Math.min(360, Number(raw.directionDeg))) : 0,
      mountHeightMm: clampInt(raw.mountHeightMm, -5000, 50000, 2800),
      heightRef,
      ceilingHeightMm: clampInt(raw.ceilingHeightMm, 1000, 50000, 3400),
      distWallLeftMm: clampInt(raw.distWallLeftMm, 0, 100000, null),
      distWallRightMm: clampInt(raw.distWallRightMm, 0, 100000, null),
      distWallBackMm: clampInt(raw.distWallBackMm, 0, 100000, null),
      distWallFrontMm: clampInt(raw.distWallFrontMm, 0, 100000, null),
      note
    });
  });

  return out;
}

export function classifyGeminiHttpError(status) {
  if (status === 401 || status === 403) return { code: 'INVALID_API_KEY', message: 'Neplatný nebo neautorizovaný GEMINI_API_KEY.' };
  if (status === 402) return { code: 'BILLING_EXHAUSTED', message: 'Vyčerpaný kredit Gemini API.' };
  if (status === 429) return { code: 'QUOTA_EXCEEDED', message: 'Překročena kvóta požadavků Gemini API (429).' };
  return { code: 'UPSTREAM_ERROR', message: `Chyba Gemini API (HTTP ${status}).` };
}

export const planZoneAiService = {
  async analyzeZone(companyId, planId, payload) {
    const plan = await plansService.get(companyId, planId);
    const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return { ok: false, fallback: true, errorCode: 'MISSING_API_KEY', message: 'GEMINI_API_KEY není na serveru nastaven.' };
    }

    const { mimeType, base64Data } = parseDataUrlImage(payload.imageDataUrl);
    const zoneWidthM = Number(payload.zoneWidthM) || 4;
    const zoneHeightM = Number(payload.zoneHeightM) || 3;
    const scaleDenom = Number(payload.scaleDenom) || 100;
    const vectorTexts = Array.isArray(payload.vectorTexts) ? payload.vectorTexts.slice(0, 200) : [];

    const prompt = [
      'Jsi senior VZT/HVAC rozpočtář a projektant (české i německé výkresy DIN/ČSN).',
      'Analyzuj tento výřez technického výkresu a vypiš VŠECHNY viditelné VZT prvky pro přesný výpis materiálu (BOM) a 3D model.',
      `Rozměr celého výřezu ve skutečnosti je přibližně ${zoneWidthM.toFixed(2)} m (šířka) × ${zoneHeightM.toFixed(2)} m (výška), měřítko 1:${scaleDenom}.`,
      vectorTexts.length ? `Vektorové texty z PDF/DXF v tomto výřezu: ${JSON.stringify(vectorTexts)}` : 'Vektorové texty nebyly k dispozici — čti přímo z obrázku.',
      'Pravidla extrakce:',
      '1. Rozlišuj HRANATÉ/ČTYŘHRANNÉ potrubí (shape="RECTANGULAR", widthMm, heightMm; např. 600x300, 600/300) a KULATÉ/SPIRO potrubí (shape="ROUND", diameterMm; např. Ø250, DN315, d160).',
      '2. Každý rovný úsek potrubí (ductType="STRAIGHT") musí mít realistickou délku lengthMm odhadnutou podle poměru k rozměru výřezu.',
      '3. Vypiš i TVAROVKY a armatury viditelné na výřezu: REDUCER (redukce/přechod včetně hranato-kulatých, do targetDim zapiš cílový rozměr např. "400x300" nebo "Ø250"), ELBOW_90, ELBOW_45, TEE (T-kus/odbočka), OFFSET (etážka), DAMPER (BSK/PO/regulační klapka), SILENCER (tlumič SD), END_CAP (koncové víko), DIFFUSER (výustka/anemostat).',
      '4. Rozpoznej systém: PRIVOD (ZUL/SUP/modrá), ODVOD (ABL/ETA/žlutá/oranžová), VYFUK (FOL/EHA), CERSTVY (AUL/ODA), CIRKULACE (UML).',
      '5. Rozpoznej výšku montáže (UK/OK/OSA/VLH v mm), výšku stropu (UKD/Decke/strop v mm), izolaci (mm) a odstupy od stěn (distWallLeftMm, distWallRightMm, distWallBackMm, distWallFrontMm v mm) pokud jsou kótovány.',
      '6. Pro každý prvek uveď přibližnou pozici středu uvnitř výřezu rx (0..1 zleva doprava) a ry (0..1 shora dolů) a directionDeg (0 vodorovně, 90 svisle).',
      'Vrať VÝHRADNĚ validní JSON objekt přesně v tomto schématu:',
      '{"summary":"krátké shrnutí v češtině","items":[{"label":"string","systemType":"PRIVOD|ODVOD|VYFUK|CERSTVY|CIRKULACE|JINE","ductType":"STRAIGHT|ELBOW_90|ELBOW_45|TEE|REDUCER|OFFSET|DAMPER|SILENCER|END_CAP|DIFFUSER","shape":"RECTANGULAR|ROUND|OVAL","widthMm":500,"heightMm":300,"diameterMm":null,"targetDim":null,"lengthMm":2500,"insulationMm":0,"directionDeg":0,"mountHeightMm":2800,"heightRef":"UK|OSA|OK","ceilingHeightMm":3400,"distWallLeftMm":null,"distWallRightMm":null,"distWallBackMm":null,"distWallFrontMm":null,"rx":0.5,"ry":0.5,"note":"string"}]}'
    ].join('\n');

    const model = String(process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [
            { text: prompt },
            { inlineData: { mimeType, data: base64Data } }
          ]
        }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!response.ok) {
      const classified = classifyGeminiHttpError(response.status);
      return { ok: false, fallback: true, errorCode: classified.code, message: classified.message };
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n').trim() || '';
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return { ok: false, fallback: true, errorCode: 'PARSE_ERROR', message: 'AI nevrátila strukturovaný JSON.' };
    }

    let parsed;
    try {
      parsed = JSON.parse(jsonMatch[0]);
    } catch {
      return { ok: false, fallback: true, errorCode: 'PARSE_ERROR', message: 'JSON odpověď z AI nebyla validní.' };
    }

    const items = sanitizeAiItems(parsed.items, {
      coords: payload.coords,
      nextIndex: Number(payload.nextIndex) || 1,
      defaultDiscipline: ['VZT', 'VODA', 'TOPENI', 'ELEKTRO'].includes(plan.discipline) ? plan.discipline : 'VZT',
      zoneWidthM,
      zoneHeightM
    });

    return {
      ok: true,
      method: `AI Vision (${model})`,
      summary: String(parsed.summary || '').trim(),
      items
    };
  }
};
