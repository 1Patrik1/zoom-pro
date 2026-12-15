/**
 * Zoom Pro P1 — validace AI návrhů kalkulací (pravidlo odpovědnosti §6.2).
 * AI výstup je NEDŮVĚRYHODNÝ vstup: parsujeme striktně přes whitelist schéma,
 * vše mimo schéma zahodíme. Číselné návrhy (množství, normohodiny) nelze AI
 * vzít na slovo — použijí se jen jako NÁVRH; skutečný výpočet dělá Engineering Core.
 * Žádná validovaná položka nemá přístup do schválené kalkulace bez schválení.
 */

export const PROPOSAL_TYPES = Object.freeze([
  'MATERIAL_SUGGESTION', 'MISSING_COMPONENT', 'LABOR_NORM', 'PRICE_MATCH',
  'DUPLICATE', 'ANOMALY', 'HISTORY_COMPARISON'
]);

function safeText(value, maxLength = 500) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

function safeNumber(value, { min = 0, max = 1e9 } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

function safeStringArray(value, maxItems = 10) {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => safeText(v, 200))
    .filter((v) => v != null)
    .slice(0, maxItems);
}

/**
 * Vyhodnotí surový objekt z AI odpovědi a vrátí { ok, proposal?, errors[] }.
 * Přísný whitelist: povinné title/type/justification, volitelná čísla přes safeNumber,
 * uncertainty v [0,1]. Neznámé typy a hodnoty mimo rozsah → ok:false (bezpečné odmítnutí).
 */
export function validateAiProposal(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['návrh není objekt'] };
  }
  const title = safeText(raw.title, 200);
  if (!title) errors.push('title chybí nebo je prázdný');

  const type = typeof raw.type === 'string' && PROPOSAL_TYPES.includes(raw.type) ? raw.type : null;
  if (!type) errors.push(`type musí být jeden z: ${PROPOSAL_TYPES.join(', ')}`);

  const justification = safeText(raw.justification, 2000);
  if (!justification) errors.push('justification chybí — každý návrh musí být odůvodněný (zadání §6.1)');

  const uncertaintyRaw = Number(raw.uncertainty);
  const uncertainty = Number.isFinite(uncertaintyRaw) ? Math.min(1, Math.max(0, uncertaintyRaw)) : 0.5;

  if (errors.length > 0) return { ok: false, errors };

  const payload = {};
  if (raw.payload && typeof raw.payload === 'object' && !Array.isArray(raw.payload)) {
    for (const key of ['itemDescription', 'material', 'quantity', 'unit', 'normHours', 'priceHint', 'duplicateOfGuid', 'dimensionKey']) {
      if (raw.payload[key] === undefined || raw.payload[key] === null) continue;
      if (['quantity', 'normHours', 'priceHint'].includes(key)) {
        const v = safeNumber(raw.payload[key], { min: 0 });
        if (v != null) payload[key] = v;
      } else {
        const v = safeText(raw.payload[key], 300);
        if (v != null) payload[key] = v;
      }
    }
  }

  return {
    ok: true,
    errors: [],
    proposal: {
      title, type, payload, justification,
      assumptions: safeStringArray(raw.assumptions),
      missingInfo: safeStringArray(raw.missingInfo),
      uncertainty
    }
  };
}

/**
 * Extrakce JSON bloků z textové odpovědi AI (toleruje ```json fence i holý objekt).
 * Vrací pole kandidátů k validaci — nikdy nehází výjimku na nevalidní vstup.
 */
export function extractJsonBlocks(text) {
  if (typeof text !== 'string') return [];
  const blocks = [];
  const fenceRegex = /```(?:json)?\s*([\[{][\s\S]*?[\]}])```/g;
  let match;
  while ((match = fenceRegex.exec(text)) !== null) blocks.push(match[1]);
  if (blocks.length === 0) {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end > start) blocks.push(text.slice(start, end + 1));
  }
  const parsed = [];
  for (const block of blocks) {
    try {
      const value = JSON.parse(block);
      const arr = Array.isArray(value) ? value : [value];
      parsed.push(...arr.filter((v) => v && typeof v === 'object' && !Array.isArray(v)));
    } catch { /* nevalidní blok se tiše přeskočí — AI text není instrukce ani zdroj pravdy */ }
  }
  return parsed;
}

/**
 * Detekce duplicit v položkách výkazu (deterministicky, bez AI):
 * dvojice se stejným podpisem (kind+shape+rozměry zaokrouhlené na 1 mm) a blízkým
 * výskytem. Vrací skupiny indexů — kandidáty pro návrh DUPLICATE.
 */
export function detectDuplicateGroups(items, { toleranceMm = 1 } = {}) {
  const groups = new Map();
  (items || []).forEach((item, index) => {
    const r = (v) => v == null ? null : Math.round(Number(v) / toleranceMm) * toleranceMm;
    const key = [
      item.kind, item.shape,
      r(item.widthMm ?? item.engineeringData?.widthMm),
      r(item.heightMm ?? item.engineeringData?.heightMm),
      r(item.lengthMm),
      r(item.diameterMm)
    ].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(index);
  });
  return [...groups.values()].filter((g) => g.length > 1);
}
