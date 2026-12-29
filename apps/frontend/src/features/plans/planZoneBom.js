export const SYSTEM_LABELS = {
  PRIVOD: 'Přívod (SUP)',
  ODVOD: 'Odvod (ETA)',
  VYFUK: 'Výfuk (EHA)',
  CERSTVY: 'Čerstvý vzduch (ODA)',
  CIRKULACE: 'Cirkulace',
  JINE: 'Jiné'
};

export const DUCT_TYPE_LABELS = {
  STRAIGHT: 'Rovné potrubí',
  ELBOW_90: 'Koleno 90°',
  ELBOW_45: 'Koleno 45°',
  TEE: 'T-kus / Odbočka',
  REDUCER: 'Redukce / Přechod',
  OFFSET: 'Etážka / Odskok',
  DAMPER: 'Regulační / PO klapka (BSK)',
  SILENCER: 'Tlumič hluku (SD)',
  END_CAP: 'Koncové víko',
  DIFFUSER: 'Výustka / Anemostat'
};

function calcAreaM2(zone) {
  const isRound = zone.shape === 'ROUND';
  const lenM = Math.max(0.1, (Number(zone.lengthMm) || 1000) / 1000);
  if (isRound) {
    const dM = (Number(zone.diameterMm) || 250) / 1000;
    return Math.PI * dM * lenM;
  }
  const wM = (Number(zone.widthMm) || 500) / 1000;
  const hM = (Number(zone.heightMm) || 300) / 1000;
  return 2 * (wM + hM) * lenM;
}

function calcOkMm(zone) {
  const isRound = zone.shape === 'ROUND';
  const hMm = isRound ? (Number(zone.diameterMm) || 250) : (Number(zone.heightMm) || 300);
  const mount = Number(zone.mountHeightMm) || 2800;
  const ref = String(zone.heightRef || 'UK').toUpperCase();
  if (ref === 'UK') return mount + hMm;
  if (ref === 'OSA') return mount + hMm / 2;
  return mount;
}

/**
 * Ze seznamu zón výkresu spočítá kompletní realizační výpis materiálu (BOM):
 * - rovné hranaté potrubí (m, kusy á 1,5 m, m², kg, příruby)
 * - rovné kulaté / SPIRO potrubí (m, tyče á 3,0 m, spojky/niply, m², kg)
 * - tvarovky & armatury (redukce/přechody, kolena, T-kusy, klapky, tlumiče, víka, výustky)
 * - závěsy, délku závitových tyčí ze stropu a plochu izolace
 */
export function buildPlanZoneBom(zones = []) {
  const list = Array.isArray(zones) ? zones : [];
  const rectMap = new Map();
  const roundMap = new Map();
  const fittingMap = new Map();

  let totalRectM = 0;
  let totalRoundM = 0;
  let totalAreaM2 = 0;
  let totalWeightKg = 0;
  let totalInsulationM2 = 0;
  let totalHangers = 0;
  let totalThreadedRodM = 0;
  let totalSpiroCouplers = 0;
  let totalFlangeJoints = 0;

  for (const z of list) {
    if (!z) continue;
    const isRound = z.shape === 'ROUND';
    const ductType = String(z.ductType || 'STRAIGHT').toUpperCase();
    const systemType = String(z.systemType || 'PRIVOD').toUpperCase();
    const lenM = Math.max(0.05, (Number(z.lengthMm) || 1000) / 1000);
    const areaM2 = calcAreaM2(z);
    const density = isRound ? 6.5 : 7.8;
    const weightKg = areaM2 * density;
    const insMm = Number(z.insulationMm) || 0;

    totalAreaM2 += areaM2;
    totalWeightKg += weightKg;
    if (insMm > 0) totalInsulationM2 += areaM2;

    const ceilMm = Math.max(1500, Number(z.ceilingHeightMm) || 3400);
    const rodEachM = Math.max(0.2, (ceilMm - calcOkMm(z)) / 1000);
    const dimText = isRound ? `Ø${Number(z.diameterMm) || 250}` : `${Number(z.widthMm) || 500}×${Number(z.heightMm) || 300}`;

    if (ductType === 'STRAIGHT') {
      if (isRound) {
        totalRoundM += lenM;
        const key = `${systemType}|${dimText}`;
        const cur = roundMap.get(key) || { systemType, dimText, lengthM: 0, areaM2: 0, weightKg: 0, insulationMm: insMm };
        cur.lengthM += lenM;
        cur.areaM2 += areaM2;
        cur.weightKg += weightKg;
        roundMap.set(key, cur);

        const hangers = Math.max(1, Math.ceil(lenM / 2.0));
        totalHangers += hangers;
        totalThreadedRodM += hangers * rodEachM;
      } else {
        totalRectM += lenM;
        const key = `${systemType}|${dimText}`;
        const cur = rectMap.get(key) || { systemType, dimText, lengthM: 0, areaM2: 0, weightKg: 0, insulationMm: insMm };
        cur.lengthM += lenM;
        cur.areaM2 += areaM2;
        cur.weightKg += weightKg;
        rectMap.set(key, cur);

        const hangers = Math.max(2, Math.ceil(lenM / 1.5) * 2);
        totalHangers += hangers;
        totalThreadedRodM += hangers * rodEachM;
      }
    } else {
      const transition = z.note && /Přechod na [^•|]+/i.test(z.note)
        ? z.note.match(/Přechod na [^•|]+/i)[0].trim()
        : '';
      const specDim = transition ? `${dimText} (${transition})` : dimText;
      const key = `${ductType}|${systemType}|${specDim}`;
      const cur = fittingMap.get(key) || {
        ductType,
        ductTypeLabel: DUCT_TYPE_LABELS[ductType] || ductType,
        systemType,
        shape: z.shape || 'RECTANGULAR',
        dimText: specDim,
        qty: 0,
        areaM2: 0,
        weightKg: 0
      };
      cur.qty += 1;
      cur.areaM2 += areaM2;
      cur.weightKg += weightKg;
      fittingMap.set(key, cur);

      totalHangers += isRound ? 1 : 2;
      totalThreadedRodM += (isRound ? 1 : 2) * rodEachM;
    }
  }

  const rectPipes = [...rectMap.values()].map((r) => {
    const pieces1500 = Math.ceil(r.lengthM / 1.5);
    const flanges = pieces1500 + 1;
    totalFlangeJoints += flanges;
    return {
      ...r,
      lengthM: Number(r.lengthM.toFixed(2)),
      pieces1500,
      flanges,
      areaM2: Number(r.areaM2.toFixed(2)),
      weightKg: Number(r.weightKg.toFixed(1))
    };
  });

  const roundPipes = [...roundMap.values()].map((r) => {
    const rods3000 = Math.ceil(r.lengthM / 3.0);
    const couplers = Math.max(1, rods3000);
    totalSpiroCouplers += couplers;
    return {
      ...r,
      lengthM: Number(r.lengthM.toFixed(2)),
      rods3000,
      couplers,
      areaM2: Number(r.areaM2.toFixed(2)),
      weightKg: Number(r.weightKg.toFixed(1))
    };
  });

  const fittings = [...fittingMap.values()].map((f) => ({
    ...f,
    areaM2: Number(f.areaM2.toFixed(2)),
    weightKg: Number(f.weightKg.toFixed(1))
  }));

  return {
    rectPipes,
    roundPipes,
    fittings,
    totals: {
      rectLengthM: Number(totalRectM.toFixed(2)),
      roundLengthM: Number(totalRoundM.toFixed(2)),
      fittingCount: fittings.reduce((s, f) => s + f.qty, 0),
      areaM2: Number(totalAreaM2.toFixed(2)),
      weightKg: Number(totalWeightKg.toFixed(1)),
      insulationM2: Number(totalInsulationM2.toFixed(2)),
      hangers: totalHangers,
      threadedRodM: Number(totalThreadedRodM.toFixed(1)),
      spiroCouplers: totalSpiroCouplers,
      flangeJoints: totalFlangeJoints
    }
  };
}

/** Export BOM do CSV (UTF-8 BOM + středník pro přímé otevření v českém Excelu). */
export function bomToCsv(bom, planTitle = 'vykres') {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [
    ['Kategorie', 'Položka', 'Systém', 'Rozměr / Specifikace', 'Množství', 'Jednotka', 'Standardní balení / kusy', 'Plocha (m2)', 'Hmotnost (kg)']
  ];

  for (const r of bom.rectPipes) {
    rows.push(['Hranaté potrubí', 'Rovné čtyřhranné potrubí', SYSTEM_LABELS[r.systemType] || r.systemType, r.dimText, r.lengthM, 'm', `${r.pieces1500} ks (1,5 m) / ${r.flanges} přírub`, r.areaM2, r.weightKg]);
  }
  for (const r of bom.roundPipes) {
    rows.push(['Kruhové potrubí (SPIRO)', 'Rovné potrubí SPIRO', SYSTEM_LABELS[r.systemType] || r.systemType, r.dimText, r.lengthM, 'm', `${r.rods3000} tyčí (3 m) / ${r.couplers} spojek`, r.areaM2, r.weightKg]);
  }
  for (const f of bom.fittings) {
    rows.push(['Tvarovky & armatury', f.ductTypeLabel, SYSTEM_LABELS[f.systemType] || f.systemType, f.dimText, f.qty, 'ks', f.shape === 'ROUND' ? 'Kruhové' : 'Hranaté', f.areaM2, f.weightKg]);
  }

  rows.push(['Montážní materiál', 'Závěsy (objímky / L-profily)', 'Vše', 'Dle rozteče 1,5–2 m', bom.totals.hangers, 'ks', '', '', '']);
  rows.push(['Montážní materiál', 'Závitová tyč M8/M10', 'Vše', 'Dle výšky stropu − OK', bom.totals.threadedRodM, 'm', `${Math.ceil(bom.totals.threadedRodM / 2)} ks (á 2 m)`, '', '']);
  if (bom.totals.spiroCouplers > 0) {
    rows.push(['Montážní materiál', 'SPIRO spojky / niply', 'Vše', 'Dle průměrů', bom.totals.spiroCouplers, 'ks', '', '', '']);
  }
  if (bom.totals.insulationM2 > 0) {
    rows.push(['Izolace', 'Tepelná / protipožární izolace', 'Vše', 'Dle pozic', bom.totals.insulationM2, 'm2', '', bom.totals.insulationM2, '']);
  }
  rows.push(['SOUHRN', `Výkres: ${planTitle}`, '', '', '', '', '', bom.totals.areaM2, bom.totals.weightKg]);

  return '\uFEFF' + rows.map((r) => r.map(esc).join(';')).join('\r\n');
}
