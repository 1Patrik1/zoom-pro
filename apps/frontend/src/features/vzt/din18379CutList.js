import { inferDuctType } from '../ifc/vzt3dGeometry.js';

/** Tloušťka pozinkovaného plechu dle DIN 18379 / ČSN EN 1505 podle nejdelší strany / průměru. */
export function selectSheetThicknessMm(maxSideMm) {
  const s = Number(maxSideMm) || 300;
  if (s <= 400) return 0.7;
  if (s <= 1000) return 0.8;
  if (s <= 2000) return 1.0;
  return 1.25;
}

/** Profil přírubové lišty (P20 vs. P30) dle nejdelší strany. */
export function selectFlangeProfile(maxSideMm) {
  return (Number(maxSideMm) || 0) >= 1000 ? 'P30' : 'P20';
}

const FITTING_LABELS = {
  ELBOW_90: 'Koleno 90°',
  ELBOW_45: 'Koleno 45°',
  ELBOW_90_UP: 'Koleno 90° nahoru ↑',
  ELBOW_90_DOWN: 'Koleno 90° dolů ↓',
  ELBOW_45_UP: 'Koleno 45° nahoru ↗',
  ELBOW_45_DOWN: 'Koleno 45° dolů ↘',
  TEE: 'T-kus / Odbočka',
  REDUCER: 'Redukce / Přechod',
  OFFSET: 'Etážka / Odskok',
  DAMPER: 'Klapka (BSK / RKL)',
  SILENCER: 'Tlumič hluku (SD)',
  DIFFUSER: 'Výustka / Anemostat',
  END_CAP: 'Koncové víko'
};

/**
 * Sestaví výrobní nářezový list dle DIN 18379 z pole 3D/Výkres elementů:
 * - rozpad rovného hranatého potrubí po 1500 mm + přesný dořez
 * - rozpad kruhového SPIRO po 3000 mm + dořez + spojky
 * - agregace tvarovek, přírub P20/P30, rožků, těsnicí pásky a závěsného materiálu
 */
export function buildDin18379CutList(elements = []) {
  const list = (Array.isArray(elements) ? elements : []).filter(
    (e) => e && String(e.discipline || 'VZT').toUpperCase() !== 'STRUKTURA'
  );

  const straightMap = new Map();
  const fittingMap = new Map();
  let totalFlangesP20 = 0;
  let totalFlangesP30 = 0;
  let totalSpiroCouplers = 0;
  let totalGasketM = 0;
  let totalHangers = 0;
  let totalThreadedRodM = 0;
  let totalAreaM2 = 0;
  let totalWeightKg = 0;

  for (const el of list) {
    const dt = inferDuctType(el);
    const isRound = Boolean(el.isRound || el.shape === 'ROUND' || (!el.heightMm && el.diameterMm));
    const wMm = isRound ? Math.max(63, Math.round(Number(el.diameterMm) || 250)) : Math.max(80, Math.round(Number(el.widthMm) || 500));
    const hMm = isRound ? wMm : Math.max(80, Math.round(Number(el.heightMm) || 300));
    const lenMm = Math.max(100, Math.round(Number(el.lengthMm) || 1500));
    const maxSide = Math.max(wMm, hMm);
    const thicknessMm = selectSheetThicknessMm(maxSide);
    const flangeProfile = isRound ? 'SPIRO' : selectFlangeProfile(maxSide);
    const perimM = isRound ? Math.PI * (wMm / 1000) : 2 * ((wMm + hMm) / 1000);
    const areaM2 = Number.isFinite(Number(el.surfaceAreaM2)) ? Number(el.surfaceAreaM2) : Number((perimM * (lenMm / 1000)).toFixed(2));
    const weightKg = Number.isFinite(Number(el.weightKg)) ? Number(el.weightKg) : Number((areaM2 * (isRound ? 6.5 : 7.8)).toFixed(1));

    totalAreaM2 += areaM2;
    totalWeightKg += weightKg;

    // Montážní závěsy (pro vodorovné díly)
    if (dt !== 'RISER') {
      const hangerPairs = Math.max(1, Math.ceil(lenMm / 2000));
      const hangerM = Math.max(0.25, (Number(el.hangerLengthMm) || 600) / 1000);
      totalHangers += hangerPairs;
      totalThreadedRodM += hangerPairs * (isRound && wMm <= 315 ? 1 : 2) * hangerM;
    }

    if (dt === 'STRAIGHT' || dt === 'RISER') {
      const dimLabel = isRound ? `Ø${wMm}` : `${wMm}×${hMm}`;
      const key = `${isRound ? 'R' : 'Q'}:${dimLabel}:${dt === 'RISER' ? 'RISER' : 'RUN'}`;
      if (!straightMap.has(key)) {
        straightMap.set(key, {
          key,
          category: isRound ? 'SPIRO potrubí' : (dt === 'RISER' ? 'Hranatá stoupačka' : 'Hranaté potrubí'),
          shape: isRound ? 'ROUND' : 'RECTANGULAR',
          dimLabel,
          widthMm: isRound ? null : wMm,
          heightMm: isRound ? null : hMm,
          diameterMm: isRound ? wMm : null,
          thicknessMm,
          flangeProfile,
          stdLengthMm: isRound ? 3000 : 1500,
          totalLengthMm: 0,
          fullPieces: 0,
          remPieces: [],
          flanges: 0,
          couplers: 0,
          areaM2: 0,
          weightKg: 0
        });
      }
      const bucket = straightMap.get(key);
      bucket.totalLengthMm += lenMm;
      const full = Math.floor(lenMm / bucket.stdLengthMm);
      const rem = lenMm % bucket.stdLengthMm;
      bucket.fullPieces += full;
      if (rem >= 50) bucket.remPieces.push(rem);
      const pieceCount = full + (rem >= 50 ? 1 : 0);

      if (isRound) {
        const c = Math.max(1, pieceCount);
        bucket.couplers += c;
        totalSpiroCouplers += c;
      } else {
        const f = Math.max(2, pieceCount + 1);
        bucket.flanges += f;
        if (flangeProfile === 'P30') totalFlangesP30 += f;
        else totalFlangesP20 += f;
        totalGasketM += f * perimM;
      }
      bucket.areaM2 = Number((bucket.areaM2 + areaM2).toFixed(2));
      bucket.weightKg = Number((bucket.weightKg + weightKg).toFixed(1));
    } else {
      const dimLabel = isRound ? `Ø${wMm}` : `${wMm}×${hMm}`;
      const targetStr = dt === 'REDUCER' && (el.targetDiameterMm || el.targetWidthMm)
        ? ` → ${el.targetShape === 'ROUND' || el.targetDiameterMm ? `Ø${el.targetDiameterMm}` : `${el.targetWidthMm}×${el.targetHeightMm}`}`
        : '';
      const key = `${dt}:${dimLabel}${targetStr}`;
      if (!fittingMap.has(key)) {
        fittingMap.set(key, {
          key,
          ductType: dt,
          label: FITTING_LABELS[dt] || dt,
          shape: isRound ? 'ROUND' : 'RECTANGULAR',
          dimLabel: `${dimLabel}${targetStr}`,
          thicknessMm,
          flangeProfile,
          qty: 0,
          areaM2: 0,
          weightKg: 0
        });
      }
      const f = fittingMap.get(key);
      f.qty += 1;
      f.areaM2 = Number((f.areaM2 + areaM2).toFixed(2));
      f.weightKg = Number((f.weightKg + weightKg).toFixed(1));

      if (isRound) {
        totalSpiroCouplers += 1;
      } else {
        const flCount = dt === 'TEE' ? 3 : 2;
        if (flangeProfile === 'P30') totalFlangesP30 += flCount;
        else totalFlangesP20 += flCount;
        totalGasketM += flCount * perimM;
      }
    }
  }

  const straightRows = [...straightMap.values()].map((r) => {
    const remSummary = r.remPieces.length ? ` + dořezy: ${r.remPieces.map((x) => `${x} mm`).join(', ')}` : '';
    return {
      ...r,
      totalLengthM: Number((r.totalLengthMm / 1000).toFixed(2)),
      cutBreakdown: `${r.fullPieces}×${r.stdLengthMm} mm${remSummary}`.replace(/^0×\d+ mm \+ /, '')
    };
  });

  const fittingRows = [...fittingMap.values()];
  const totalFlangeFrames = totalFlangesP20 + totalFlangesP30;
  const totalCorners = totalFlangeFrames * 4;
  const totalRodPcs2m = Math.ceil(totalThreadedRodM / 2);

  return {
    straightRows,
    fittingRows,
    accessories: {
      flangesP20: totalFlangesP20,
      flangesP30: totalFlangesP30,
      flangeCorners: totalCorners,
      gasketTapeM: Number(totalGasketM.toFixed(1)),
      spiroCouplers: totalSpiroCouplers,
      hangers: totalHangers,
      threadedRodM: Number(totalThreadedRodM.toFixed(1)),
      threadedRodPcs2m: totalRodPcs2m
    },
    totals: {
      elements: list.length,
      areaM2: Number(totalAreaM2.toFixed(2)),
      weightKg: Number(totalWeightKg.toFixed(1))
    }
  };
}

function normText(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[×*]/g, 'x')
    .replace(/[ø⌀]/g, 'd');
}

/**
 * Porovná požadavky DIN 18379 nářezového listu se skutečným stavem skladu (db.inventoryItems).
 */
export function matchCutListToInventory(cutList, inventoryItems = []) {
  const stock = Array.isArray(inventoryItems) ? inventoryItems : [];
  const requirements = [];

  for (const r of (cutList?.straightRows || [])) {
    requirements.push({
      id: `req-${r.key}`,
      name: `${r.category} ${r.dimLabel}`,
      searchTokens: r.shape === 'ROUND'
        ? ['spiro', String(r.diameterMm)]
        : [String(r.widthMm), String(r.heightMm)],
      requiredQty: r.totalLengthM,
      unit: 'm'
    });
  }

  for (const f of (cutList?.fittingRows || [])) {
    const dimDigits = (f.dimLabel.match(/\d{2,4}/g) || []).slice(0, 2);
    requirements.push({
      id: `req-${f.key}`,
      name: `${f.label} ${f.dimLabel}`,
      searchTokens: [normText(f.label).split(' ')[0], ...dimDigits],
      requiredQty: f.qty,
      unit: 'ks'
    });
  }

  const acc = cutList?.accessories || {};
  if (acc.flangesP20 > 0) {
    requirements.push({ id: 'req-p20', name: 'Přírubový profil P20', searchTokens: ['p20'], requiredQty: acc.flangesP20, unit: 'ks' });
  }
  if (acc.flangesP30 > 0) {
    requirements.push({ id: 'req-p30', name: 'Přírubový profil P30', searchTokens: ['p30'], requiredQty: acc.flangesP30, unit: 'ks' });
  }
  if (acc.spiroCouplers > 0) {
    requirements.push({ id: 'req-coupler', name: 'SPIRO spojky / niply', searchTokens: ['spojk'], requiredQty: acc.spiroCouplers, unit: 'ks' });
  }
  if (acc.gasketTapeM > 0) {
    requirements.push({ id: 'req-tape', name: 'Těsnicí páska na příruby', searchTokens: ['pask'], requiredQty: acc.gasketTapeM, unit: 'm' });
  }
  if (acc.threadedRodPcs2m > 0) {
    requirements.push({ id: 'req-rod', name: 'Závitová tyč M8/M10 (2 m)', searchTokens: ['zavitov'], requiredQty: acc.threadedRodPcs2m, unit: 'ks' });
  }

  let okCount = 0;
  let partialCount = 0;
  let missingCount = 0;
  let estimatedMissingCost = 0;

  const rows = requirements.map((req) => {
    const matched = stock.find((item) => {
      const hay = normText(`${item.name || ''} ${item.sku || ''} ${item.category || ''}`);
      return req.searchTokens.every((tok) => tok && hay.includes(normText(tok)));
    }) || null;

    const availableQty = matched ? Math.max(0, Number(matched.quantity) || 0) : 0;
    const missingQty = Number(Math.max(0, req.requiredQty - availableQty).toFixed(2));
    const status = missingQty <= 0 ? 'OK' : (availableQty > 0 ? 'PARTIAL' : 'MISSING');
    if (status === 'OK') okCount += 1;
    else if (status === 'PARTIAL') partialCount += 1;
    else missingCount += 1;

    const unitPrice = matched ? Number(matched.purchasePrice) || 0 : 0;
    estimatedMissingCost += missingQty * unitPrice;

    return {
      ...req,
      matchedItem: matched ? { id: matched.id, name: matched.name, sku: matched.sku, location: matched.location } : null,
      availableQty: Number(availableQty.toFixed(2)),
      missingQty,
      status
    };
  });

  return {
    rows,
    summary: {
      total: rows.length,
      okCount,
      partialCount,
      missingCount,
      estimatedMissingCost: Math.round(estimatedMissingCost)
    }
  };
}

/** Export výrobního nářezového listu DIN 18379 + kontroly skladu do Excel/CSV (;). */
export function cutListToCsv(cutList, stockCheck = null, title = 'vyroba-vzt') {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    ['Sekce', 'Položka', 'Rozměr', 'Plech (mm)', 'Příruba', 'Množství', 'Jednotka', 'Nářez DIN 18379', 'Plocha (m2)', 'Hmotnost (kg)', 'Sklad stav'].map(esc).join(';')
  ];

  for (const r of (cutList?.straightRows || [])) {
    const sc = stockCheck?.rows?.find((x) => x.id === `req-${r.key}`);
    lines.push([
      r.category, r.category, r.dimLabel, r.thicknessMm, r.flangeProfile,
      r.totalLengthM, 'm', r.cutBreakdown, r.areaM2, r.weightKg,
      sc ? `${sc.status} (skladem ${sc.availableQty}, chybí ${sc.missingQty})` : ''
    ].map(esc).join(';'));
  }

  for (const f of (cutList?.fittingRows || [])) {
    const sc = stockCheck?.rows?.find((x) => x.id === `req-${f.key}`);
    lines.push([
      'Tvarovky', f.label, f.dimLabel, f.thicknessMm, f.flangeProfile,
      f.qty, 'ks', `1:1 výroba (${f.flangeProfile})`, f.areaM2, f.weightKg,
      sc ? `${sc.status} (skladem ${sc.availableQty}, chybí ${sc.missingQty})` : ''
    ].map(esc).join(';'));
  }

  const stockLabel = (reqId) => {
    const sc = stockCheck?.rows?.find((x) => x.id === reqId);
    return sc ? `${sc.status} (skladem ${sc.availableQty}, chybí ${sc.missingQty})` : '';
  };

  const a = cutList?.accessories || {};
  lines.push(['Příslušenství', 'Přírubové rámy P20', 'P20', '', 'P20', a.flangesP20 || 0, 'ks', `Rožky: ${a.flangeCorners || 0} ks`, '', '', stockLabel('req-p20')].map(esc).join(';'));
  lines.push(['Příslušenství', 'Přírubové rámy P30', 'P30', '', 'P30', a.flangesP30 || 0, 'ks', '', '', '', stockLabel('req-p30')].map(esc).join(';'));
  lines.push(['Příslušenství', 'Těsnicí páska', '10x4 mm', '', '', a.gasketTapeM || 0, 'm', '', '', '', stockLabel('req-tape')].map(esc).join(';'));
  lines.push(['Příslušenství', 'SPIRO spojky / niply', 'Dle DN', '', 'SPIRO', a.spiroCouplers || 0, 'ks', '', '', '', stockLabel('req-coupler')].map(esc).join(';'));
  lines.push(['Montáž', 'Závitová tyč M8/M10', '2 m tyče', '', '', a.threadedRodPcs2m || 0, 'ks', `Celkem ${a.threadedRodM || 0} m / závěsy ${a.hangers || 0} ks`, '', '', stockLabel('req-rod')].map(esc).join(';'));
  lines.push(['SOUHRN', title, '', '', '', cutList?.totals?.elements || 0, 'prvků', '', cutList?.totals?.areaM2 || 0, cutList?.totals?.weightKg || 0, ''].map(esc).join(';'));

  return '\uFEFF' + lines.join('\r\n');
}
