import { recalcElementMetrics } from './ifcElementActions.js';
import { inferDuctType } from './vzt3dGeometry.js';

function parseCsvRow(line, sep) {
  const cells = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function normStr(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

function parseSystem(sysText) {
  const t = normStr(sysText);
  if (t.includes('odvod') || t.includes('eta') || t.includes('abl')) return 'ODVOD';
  if (t.includes('vyfuk') || t.includes('eha') || t.includes('fol')) return 'VYFUK';
  if (t.includes('cerstv') || t.includes('oda') || t.includes('aul')) return 'CERSTVY';
  if (t.includes('cirkul') || t.includes('uml')) return 'CIRKULACE';
  return 'PRIVOD';
}

function parsePrimaryDim(spec) {
  const s = String(spec || '');
  // Nejprve rozměr před případnou závorkou „(Přechod na ...)“ nebo před „/ větev“
  const primaryPart = s.split(/\(|\bvetev\b|\bvětev\b/i)[0] || s;

  const rect = primaryPart.match(/(\d{2,4})\s*[x×]\s*(\d{2,4})/i);
  if (rect) {
    return {
      shape: 'RECTANGULAR',
      widthMm: Number(rect[1]),
      heightMm: Number(rect[2]),
      diameterMm: undefined
    };
  }
  const round = primaryPart.match(/(?:[ø⌀]|DN|D)\s*(\d{2,4})/i);
  if (round) {
    return {
      shape: 'ROUND',
      widthMm: undefined,
      heightMm: undefined,
      diameterMm: Number(round[1])
    };
  }
  return { shape: 'RECTANGULAR', widthMm: 300, heightMm: 200, diameterMm: undefined };
}

function parseExtraGeometry(spec) {
  const s = String(spec || '');
  const out = {};

  // Poloměr osy kolena: „R osy 150 mm“ / „R=180“
  const rMatch = s.match(/R(?:\s*osy)?\s*[=:]?\s*(\d{2,4})\s*(?:mm)?/i);
  if (rMatch) out.bendRadiusMm = Number(rMatch[1]);

  // Délka tvarovky: „L 400 mm“
  const lMatch = s.match(/\bL\s*[=:]?\s*(\d{2,4})\s*(?:mm)?/i);
  if (lMatch) out.explicitLengthMm = Number(lMatch[1]);

  // Vývod od osy u T-kusu: „vývod 200 mm od osy“
  const offMatch = s.match(/v[yý]vod\s*(\d{2,4})\s*(?:mm)?/i);
  if (offMatch) out.branchOffsetMm = Number(offMatch[1]);

  // Větev T-kusu: „větev 200×150“ nebo „větev Ø200“
  const brRect = s.match(/v[eě]tev\s*(\d{2,4})\s*[x×]\s*(\d{2,4})/i);
  if (brRect) {
    out.branchShape = 'RECTANGULAR';
    out.branchWidthMm = Number(brRect[1]);
    out.branchHeightMm = Number(brRect[2]);
  } else {
    const brRound = s.match(/v[eě]tev\s*(?:[ø⌀]|DN)?\s*(\d{2,4})/i);
    if (brRound) {
      out.branchShape = 'ROUND';
      out.branchDiameterMm = Number(brRound[1]);
    }
  }

  // Přechod / cílový rozměr: „(Přechod na Ø315)“ nebo „(Přechod na 400×300)“
  const trPart = s.match(/p[rř]echod\s+na\s+([^)]+)/i);
  if (trPart) {
    const tStr = trPart[1];
    const tRect = tStr.match(/(\d{2,4})\s*[x×]\s*(\d{2,4})/i);
    const tRound = tStr.match(/(?:[ø⌀]|DN)?\s*(\d{2,4})/i);
    if (tRect) {
      out.targetShape = 'RECTANGULAR';
      out.targetWidthMm = Number(tRect[1]);
      out.targetHeightMm = Number(tRect[2]);
    } else if (tRound) {
      out.targetShape = 'ROUND';
      out.targetDiameterMm = Number(tRound[1]);
    }
  }

  return out;
}

/**
 * Parsuje VZT CSV soubory (oba formáty: 4-sloupcový výkaz z kalkulačky i 9-sloupcový BOM výpis)
 * a automaticky z nich sestaví přehlednou 3D VZT scénu + souhrn montážního materiálu.
 */
export function parseVztCsvTo3DElements(csvText, { fileName = 'import.csv', maxPiecesPerRow = 12 } = {}) {
  const cleaned = String(csvText || '').replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) {
    throw new Error(`Soubor „${fileName}“ neobsahuje žádné datové řádky.`);
  }

  const sep = lines[0].includes(';') ? ';' : ',';
  const header = parseCsvRow(lines[0], sep).map(normStr);

  const idxCat = header.findIndex((h) => h.includes('kategorie'));
  const idxItem = header.findIndex((h) => h.includes('polozka') || h.includes('nazev'));
  const idxSys = header.findIndex((h) => h.includes('system'));
  const idxSpec = header.findIndex((h) => h.includes('specifikace') || h.includes('rozmer'));
  const idxQty = header.findIndex((h) => h.includes('mnozstvi') || h.includes('pocet') || h.includes('delka'));
  const idxUnit = header.findIndex((h) => h.includes('jednotka'));
  const idxPack = header.findIndex((h) => h.includes('baleni'));

  if (idxItem === -1 || idxQty === -1) {
    throw new Error(`Soubor „${fileName}“ nemá rozpoznatelnou hlavičku (očekáváno Položka / Množství).`);
  }

  const rawItems = [];
  const mountingNotes = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvRow(lines[i], sep);
    const category = idxCat >= 0 ? cols[idxCat] || '' : '';
    const item = cols[idxItem] || '';
    const sysRaw = idxSys >= 0 ? cols[idxSys] || '' : '';
    const spec = idxSpec >= 0 ? cols[idxSpec] || '' : item;
    const qty = Number(String(cols[idxQty] || '0').replace(',', '.'));
    const unit = normStr(idxUnit >= 0 ? cols[idxUnit] : 'ks');
    const pack = idxPack >= 0 ? cols[idxPack] || '' : '';
    const catNorm = normStr(category);

    if (!item) continue;
    if (catNorm.includes('montazni') || catNorm.includes('izolace') || catNorm.includes('souhrn')) {
      mountingNotes.push({ category, item, spec, qty: Number.isFinite(qty) ? qty : null, unit, pack });
      continue;
    }
    if (!Number.isFinite(qty) || qty <= 0) continue;

    const systemType = parseSystem(sysRaw || item);
    const ductType = inferDuctType({ name: `${category} ${item}`, note: spec });
    const dim = parsePrimaryDim(`${spec} ${item}`);
    const extra = parseExtraGeometry(spec);

    // U T-kusu s „(Přechod na Ø200)“ namapuj cílový rozměr na odbočnou větev
    if (ductType === 'TEE' && !extra.branchDiameterMm && !extra.branchWidthMm && extra.targetShape) {
      extra.branchShape = extra.targetShape;
      extra.branchWidthMm = extra.targetWidthMm;
      extra.branchHeightMm = extra.targetHeightMm;
      extra.branchDiameterMm = extra.targetDiameterMm;
    }

    const isMeter = unit === 'm' || unit === 'bm';
    if (isMeter) {
      // Rozděl dlouhé rovné potrubí po max 6 m, aby bylo ve 3D snadno ovladatelné
      let remainingM = qty;
      let segNo = 1;
      while (remainingM > 0.05 && segNo <= 10) {
        const chunkM = Math.min(6, remainingM);
        rawItems.push({
          item, spec, systemType, ductType, ...dim, ...extra,
          lengthMm: Math.round(chunkM * 1000),
          partIndex: segNo,
          totalParts: Math.ceil(qty / 6)
        });
        remainingM = Number((remainingM - chunkM).toFixed(2));
        segNo += 1;
      }
    } else {
      const count = Math.min(maxPiecesPerRow, Math.max(1, Math.round(qty)));
      const defaultLen = extra.explicitLengthMm || (
        ductType === 'SILENCER' ? 900
          : ductType === 'REDUCER' || ductType === 'OFFSET' ? 500
            : ductType === 'TEE' ? Math.max(400, (dim.widthMm || dim.diameterMm || 300) + 200)
              : ductType === 'DAMPER' ? 260
                : ductType === 'DIFFUSER' ? (dim.widthMm || dim.diameterMm || 250)
                  : Math.max(350, dim.widthMm || dim.diameterMm || 300)
      );
      for (let k = 1; k <= count; k += 1) {
        rawItems.push({
          item, spec, systemType, ductType, ...dim, ...extra,
          lengthMm: defaultLen,
          partIndex: k,
          totalParts: Math.round(qty)
        });
      }
    }
  }

  // Rozmístění do přehledných 3D tras podle systému (Přívod = horní řady, Odvod = spodní řady)
  const lanes = new Map();
  const elements = rawItems.map((r, idx) => {
    const laneKey = `${r.systemType}:${r.ductType === 'STRAIGHT' ? 'RUN' : 'FIT'}`;
    if (!lanes.has(laneKey)) {
      const laneIdx = lanes.size;
      lanes.set(laneKey, { cursorX: -8, rowZ: (laneIdx - 1.5) * 2.2, elevY: r.systemType === 'ODVOD' ? 2.4 : 3.0 });
    }
    const lane = lanes.get(laneKey);
    const lenM = Math.max(0.25, r.lengthMm / 1000);
    const gapM = r.ductType === 'STRAIGHT' ? 0.35 : 0.65;
    if (lane.cursorX + lenM > 14) {
      lane.cursorX = -8;
      lane.rowZ += 1.45;
    }
    const x = lane.cursorX + lenM / 2;
    const z = lane.rowZ;
    const y = r.ductType === 'DIFFUSER' ? 2.2 : lane.elevY;
    lane.cursorX += lenM + gapM;

    const dimLabel = r.shape === 'ROUND' ? `Ø${r.diameterMm}` : `${r.widthMm}×${r.heightMm}`;
    const suffix = r.totalParts > 1 ? ` [${r.partIndex}/${r.totalParts}]` : '';
    const sysPrefix = r.systemType === 'ODVOD' ? 'Odvod' : 'Přívod';

    return recalcElementMetrics({
      guid: `CSV-${String(idx + 1).padStart(3, '0')}-${Math.random().toString(36).slice(2, 6)}`,
      discipline: 'VZT',
      systemType: r.systemType,
      ductType: r.ductType,
      name: `${sysPrefix}: ${r.item} ${dimLabel}${suffix}`,
      ifcType: r.ductType === 'STRAIGHT' ? 'IfcDuctSegment' : 'IfcDuctFitting',
      shape: r.shape,
      widthMm: r.widthMm,
      heightMm: r.heightMm,
      diameterMm: r.diameterMm,
      lengthMm: r.lengthMm,
      bendRadiusMm: r.bendRadiusMm,
      branchShape: r.branchShape,
      branchWidthMm: r.branchWidthMm,
      branchHeightMm: r.branchHeightMm,
      branchDiameterMm: r.branchDiameterMm,
      branchOffsetMm: r.branchOffsetMm,
      targetShape: r.targetShape,
      targetWidthMm: r.targetWidthMm,
      targetHeightMm: r.targetHeightMm,
      targetDiameterMm: r.targetDiameterMm,
      x,
      y,
      z,
      rotationY: 0,
      ceilingHeightMm: 3500,
      note: r.spec
    });
  });

  return {
    fileName,
    elements,
    mountingNotes,
    summary: `Načteno ${elements.length} 3D VZT komponentů ze souboru „${fileName}“ (${mountingNotes.length} souhrnných/montážních řádků zachováno v metadatech).`
  };
}

/** Vestavěné offline sady z tvých CSV výkazů pro okamžité 3D zobrazení i bez internetu. */
export const BUILTIN_OFFLINE_CSV_PRESETS = [
  {
    id: 'preset-vykaz-tvarovky',
    name: 'Offline výkaz: Kanály + Kolena 90° + T-kus + Spiro Ø180',
    csv: [
      'Položka;Specifikace;Množství;Jednotka',
      'Kanál 150×200;150×200;4.00;m',
      'Oblouk 150×200 90°;150×200 / R osy 150 mm;2.00;ks',
      'T-kus 90°;200×150 / větev 200×150 / L 400 mm / vývod 200 mm od osy;1.00;ks',
      'Kanál 200×150;200×150;3.50;m',
      'Oblouk 200×150 90°;200×150 / R osy 150 mm;1.00;ks',
      'Kanál 300×200;300×200;0.50;m',
      'Koleno Ø180 90°;Ø180 / R osy 180 mm;3.00;ks',
      'Spiro Ø180;Ø180;4.00;m'
    ].join('\n')
  },
  {
    id: 'preset-vypis-main-webp',
    name: 'Offline výpis: Projekt main_webp (hranaté + SPIRO + klapky + tlumiče + přechod + T-kus)',
    csv: [
      '"Kategorie";"Položka";"Systém";"Rozměr / Specifikace";"Množství";"Jednotka";"Standardní balení / kusy";"Plocha (m2)";"Hmotnost (kg)"',
      '"Hranaté potrubí";"Rovné čtyřhranné potrubí";"Přívod (SUP)";"600×400";"18.5";"m";"13 ks (1,5 m) / 14 přírub";"37";"288.6"',
      '"Hranaté potrubí";"Rovné čtyřhranné potrubí";"Přívod (SUP)";"400×300";"2.2";"m";"2 ks (1,5 m) / 3 přírub";"3.08";"24"',
      '"Hranaté potrubí";"Rovné čtyřhranné potrubí";"Odvod (ETA)";"400×300";"1.6";"m";"2 ks (1,5 m) / 3 přírub";"2.24";"17.5"',
      '"Kruhové potrubí (SPIRO)";"Rovné potrubí SPIRO";"Přívod (SUP)";"Ø160";"2.2";"m";"1 tyčí (3 m) / 1 spojek";"1.11";"7.2"',
      '"Kruhové potrubí (SPIRO)";"Rovné potrubí SPIRO";"Odvod (ETA)";"Ø160";"7.6";"m";"3 tyčí (3 m) / 3 spojek";"3.82";"24.8"',
      '"Kruhové potrubí (SPIRO)";"Rovné potrubí SPIRO";"Přívod (SUP)";"Ø250";"3.2";"m";"2 tyčí (3 m) / 2 spojek";"2.51";"16.3"',
      '"Kruhové potrubí (SPIRO)";"Rovné potrubí SPIRO";"Odvod (ETA)";"Ø250";"2.2";"m";"1 tyčí (3 m) / 1 spojek";"1.73";"11.2"',
      '"Kruhové potrubí (SPIRO)";"Rovné potrubí SPIRO";"Odvod (ETA)";"Ø450";"18.5";"m";"7 tyčí (3 m) / 7 spojek";"26.15";"170"',
      '"Kruhové potrubí (SPIRO)";"Rovné potrubí SPIRO";"Přívod (SUP)";"Ø100";"2.6";"m";"1 tyčí (3 m) / 1 spojek";"0.82";"5.3"',
      '"Kruhové potrubí (SPIRO)";"Rovné potrubí SPIRO";"Odvod (ETA)";"Ø315";"1.5";"m";"1 tyčí (3 m) / 1 spojek";"1.48";"9.6"',
      '"Kruhové potrubí (SPIRO)";"Rovné potrubí SPIRO";"Odvod (ETA)";"Ø200";"2.4";"m";"1 tyčí (3 m) / 1 spojek";"1.51";"9.8"',
      '"Kruhové potrubí (SPIRO)";"Rovné potrubí SPIRO";"Odvod (ETA)";"Ø125";"1.8";"m";"1 tyčí (3 m) / 1 spojek";"0.71";"4.6"',
      '"Kruhové potrubí (SPIRO)";"Rovné potrubí SPIRO";"Odvod (ETA)";"Ø100";"1.5";"m";"1 tyčí (3 m) / 1 spojek";"0.47";"3.1"',
      '"Tvarovky & armatury";"Koleno 90°";"Přívod (SUP)";"400×300";"1";"ks";"Hranaté";"0.63";"4.9"',
      '"Tvarovky & armatury";"Redukce / Přechod";"Přívod (SUP)";"400×300 (Přechod na Ø315)";"1";"ks";"Hranaté";"0.42";"3.3"',
      '"Tvarovky & armatury";"T-kus / Odbočka";"Odvod (ETA)";"Ø315 (Přechod na Ø200)";"1";"ks";"Kruhové";"0.49";"3.2"',
      '"Tvarovky & armatury";"Regulační / PO klapka (BSK)";"Přívod (SUP)";"1200×600";"2";"ks";"Hranaté";"2.88";"22.5"',
      '"Tvarovky & armatury";"Regulační / PO klapka (BSK)";"Přívod (SUP)";"800×500";"1";"ks";"Hranaté";"1.04";"8.1"',
      '"Tvarovky & armatury";"Regulační / PO klapka (BSK)";"Přívod (SUP)";"600×500";"1";"ks";"Hranaté";"0.88";"6.9"',
      '"Tvarovky & armatury";"Regulační / PO klapka (BSK)";"Přívod (SUP)";"1200×500";"1";"ks";"Hranaté";"1.36";"10.6"',
      '"Tvarovky & armatury";"Regulační / PO klapka (BSK)";"Přívod (SUP)";"400×300";"1";"ks";"Hranaté";"0.7";"5.5"',
      '"Tvarovky & armatury";"Regulační / PO klapka (BSK)";"Přívod (SUP)";"300×200";"2";"ks";"Hranaté";"1";"7.8"',
      '"Tvarovky & armatury";"Regulační / PO klapka (BSK)";"Přívod (SUP)";"Ø200";"1";"ks";"Kruhové";"0.25";"1.6"',
      '"Tvarovky & armatury";"Regulační / PO klapka (BSK)";"Odvod (ETA)";"Ø200";"2";"ks";"Kruhové";"0.63";"4.1"',
      '"Tvarovky & armatury";"Regulační / PO klapka (BSK)";"Přívod (SUP)";"Ø160";"2";"ks";"Kruhové";"0.33";"2.1"',
      '"Tvarovky & armatury";"Regulační / PO klapka (BSK)";"Přívod (SUP)";"Ø100";"6";"ks";"Kruhové";"0.75";"4.9"',
      '"Tvarovky & armatury";"Regulační / PO klapka (BSK)";"Odvod (ETA)";"Ø100";"1";"ks";"Kruhové";"0.05";"0.3"',
      '"Tvarovky & armatury";"Regulační / PO klapka (BSK)";"Přívod (SUP)";"Ø80";"4";"ks";"Kruhové";"0.4";"2.6"',
      '"Tvarovky & armatury";"Regulační / PO klapka (BSK)";"Odvod (ETA)";"Ø80";"1";"ks";"Kruhové";"0.04";"0.2"',
      '"Tvarovky & armatury";"Tlumič hluku (SD)";"Přívod (SUP)";"600×450";"1";"ks";"Hranaté";"2.1";"16.4"',
      '"Tvarovky & armatury";"Tlumič hluku (SD)";"Přívod (SUP)";"400×250";"2";"ks";"Hranaté";"2.6";"20.3"',
      '"Tvarovky & armatury";"Tlumič hluku (SD)";"Odvod (ETA)";"350×250";"3";"ks";"Hranaté";"3.84";"30"',
      '"Tvarovky & armatury";"Tlumič hluku (SD)";"Přívod (SUP)";"350×250";"1";"ks";"Hranaté";"1.44";"11.2"',
      '"Tvarovky & armatury";"Tlumič hluku (SD)";"Odvod (ETA)";"Ø315";"1";"ks";"Kruhové";"0.89";"5.8"',
      '"Tvarovky & armatury";"Tlumič hluku (SD)";"Přívod (SUP)";"Ø200";"1";"ks";"Kruhové";"0.63";"4.1"',
      '"Tvarovky & armatury";"Tlumič hluku (SD)";"Přívod (SUP)";"Ø160";"1";"ks";"Kruhové";"0.5";"3.3"',
      '"Tvarovky & armatury";"Tlumič hluku (SD)";"Odvod (ETA)";"Ø160";"1";"ks";"Kruhové";"0.5";"3.3"',
      '"Tvarovky & armatury";"Tlumič hluku (SD)";"Odvod (ETA)";"Ø125";"1";"ks";"Kruhové";"0.35";"2.3"',
      '"Tvarovky & armatury";"Tlumič hluku (SD)";"Přívod (SUP)";"Ø100";"2";"ks";"Kruhové";"0.53";"3.5"',
      '"Tvarovky & armatury";"Tlumič hluku (SD)";"Odvod (ETA)";"Ø100";"1";"ks";"Kruhové";"0.28";"1.8"',
      '"Tvarovky & armatury";"Výustka / Anemostat";"Přívod (SUP)";"400×400";"1";"ks";"Hranaté";"4.8";"37.4"',
      '"Tvarovky & armatury";"Výustka / Anemostat";"Přívod (SUP)";"Ø160";"9";"ks";"Kruhové";"1.81";"11.8"',
      '"Tvarovky & armatury";"Výustka / Anemostat";"Odvod (ETA)";"Ø160";"6";"ks";"Kruhové";"1.21";"7.8"',
      '"Tvarovky & armatury";"Výustka / Anemostat";"Přívod (SUP)";"Ø125";"1";"ks";"Kruhové";"0.16";"1"',
      '"Tvarovky & armatury";"Výustka / Anemostat";"Přívod (SUP)";"Ø100";"3";"ks";"Kruhové";"0.38";"2.5"',
      '"Tvarovky & armatury";"Výustka / Anemostat";"Odvod (ETA)";"Ø100";"2";"ks";"Kruhové";"0.25";"1.6"',
      '"Tvarovky & armatury";"Výustka / Anemostat";"Přívod (SUP)";"Ø80";"2";"ks";"Kruhové";"0.2";"1.3"',
      '"Tvarovky & armatury";"Výustka / Anemostat";"Odvod (ETA)";"Ø80";"2";"ks";"Kruhové";"0.2";"1.3"',
      '"Montážní materiál";"Závěsy (objímky / L-profily)";"Vše";"Dle rozteče 1,5–2 m";"148";"ks";"";"";""',
      '"Montážní materiál";"Závitová tyč M8/M10";"Vše";"Dle výšky stropu − OK";"377.2";"m";"189 ks (á 2 m)";"";""',
      '"Montážní materiál";"SPIRO spojky / niply";"Vše";"Dle průměrů";"19";"ks";"";"";""',
      '"Izolace";"Tepelná / protipožární izolace";"Vše";"Dle pozic";"5.79";"m2";"";"5.79";""',
      '"SOUHRN";"Výkres: main_webp_64c7745c-ea61-45dd-b7c1-49c8ad6d4d26";"";"";"";"";"";"117.16";"847.3"'
    ].join('\n')
  }
];
