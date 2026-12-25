const u = (pattern) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, 'giu');

const CZ_DE_TERMS = [
  [u('namontov[aá]no'), 'montiert'],
  [u('potrub[ií]'), 'Lüftungskanal / Rohrleitung'],
  [u('kolen[oa]'), 'Bogen'],
  [u('p[řr]echod(?:y|u|ů)?'), 'Übergangsstück'],
  [u('odbo[čc]k[ay]'), 'Abzweig'],
  [u('sklad(?:u|em)?'), 'Lager'],
  [u('chyb[ií]'), 'fehlt'],
  [u('k[řr][ií][žz][ií]'), 'kreuzt'],
  [u('koliz[ei]'), 'Kollision'],
  [u('voda'), 'Wasserleitung'],
  [u('topen[ií]'), 'Heizung'],
  [u('kanalizac[ei]'), 'Abwasser'],
  [u('elektr[ao]'), 'Elektro'],
  [u('hala'), 'Halle'],
  [u('z[oó]na'), 'Zone'],
  [u('osa'), 'Achse'],
  [u('izolac[ei]'), 'Dämmung'],
  [u('zkou[šs]k[ay]\\s+t[eě]snosti'), 'Dichtheitsprüfung'],
  [u('spiro'), 'Wickelfalzrohr (Spiro)'],
  [u('klapk[ay]'), 'Klappe / Brandschutzklappe'],
  [u('m[řr][ií][žz]k[ay]'), 'Lüftungsgitter'],
  [u('vrt[aá]n[ií]'), 'Kernbohrung / Bohrarbeiten'],
  [u('zav[eě][šs]en[ií]'), 'Abhängung / Montage']
];

export function translateHvacCzToDe(text = '') {
  let out = String(text || '').trim();
  for (const [re, de] of CZ_DE_TERMS) {
    out = out.replace(re, de);
  }
  return out;
}

export function parseVoiceDailyLog(rawText = '') {
  const text = String(rawText || '').trim();
  if (!text) {
    return { ok: false, error: 'Text diktátu je prázdný.' };
  }

  const parts = text
    .split(/[.;\n]+|,\s+(?=(?:chyb[ií]|k[řr][ií][žz][ií]|koliz|namontov|osa|hala|z[oó]na))/iu)
    .map((s) => s.trim())
    .filter(Boolean);

  const missingMaterial = [];
  const collisions = [];
  const workDone = [];

  const reMissing = u('chyb[ií]|nedostatek|objednat|pot[řr]eba');
  const reCollision = u('k[řr][ií][žz][ií]|koliz[ei]?|p[řr]ek[aá][žz][ií]?|blokuje');

  for (const p of parts) {
    reMissing.lastIndex = 0;
    reCollision.lastIndex = 0;
    if (reMissing.test(p)) {
      missingMaterial.push(p);
    } else if (reCollision.test(p)) {
      collisions.push(p);
    } else {
      workDone.push(p);
    }
  }

  const zoneMatch = text.match(/(?:hala|z[oó]na|osa)\s+[A-Za-z0-9-]+/giu) || [];

  return {
    ok: true,
    originalCz: text,
    translatedDe: translateHvacCzToDe(text),
    zones: [...new Set(zoneMatch)],
    workDone,
    missingMaterial,
    collisions,
    summaryCz: `Práce: ${workDone.length} | Chybí materiál: ${missingMaterial.length} | Kolize: ${collisions.length}`,
    summaryDe: `Arbeiten: ${workDone.length} | Fehlendes Material: ${missingMaterial.length} | Kollisionen: ${collisions.length}`
  };
}

function escHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderBautagebuchHtml({ companyName = 'Zoom Pro', projectName = 'Projekt', logs = [] } = {}) {
  const safeLogs = Array.isArray(logs) ? logs : [];
  const rowsHtml = safeLogs.map((log) => {
    const parsedDate = log?.logDate ? new Date(log.logDate) : null;
    const dt = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toLocaleDateString('cs-CZ') : '-';
    const cz = escHtml(log?.content || '');
    const de = escHtml(translateHvacCzToDe(log?.content || ''));
    const weather = escHtml(log?.weather || '-');
    return `<tr>
      <td>${dt}</td>
      <td>${weather}</td>
      <td>${cz}</td>
      <td>${de}</td>
    </tr>`;
  }).join('');

  return `<!doctype html>
<html lang="cs">
<head>
  <meta charset="utf-8" />
  <title>Stavební deník / Bautagebuch — ${escHtml(projectName)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #0f172a; margin: 24px; font-size: 12px; }
    h1 { margin: 0 0 4px; font-size: 18px; }
    .meta { color: #475569; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px; vertical-align: top; text-align: left; }
    th { background: #f1f5f9; font-weight: bold; }
    .sign { display: flex; justify-content: space-between; margin-top: 40px; }
    .sign div { width: 42%; border-top: 1px solid #334155; padding-top: 6px; font-size: 11px; color: #475569; }
    @media print { button.no-print { display: none; } }
  </style>
</head>
<body>
  <button class="no-print" onclick="window.print()" style="margin-bottom:12px;padding:8px 14px;cursor:pointer;">Tisk / Uložit jako PDF (Drucken / Als PDF speichern)</button>
  <h1>Stavební deník / Bautagebuch</h1>
  <div class="meta"><strong>Firma:</strong> ${escHtml(companyName)} &nbsp;|&nbsp; <strong>Projekt:</strong> ${escHtml(projectName)} &nbsp;|&nbsp; <strong>Záznamů:</strong> ${safeLogs.length}</div>
  <table>
    <thead>
      <tr>
        <th style="width:12%">Datum</th>
        <th style="width:14%">Počasí / Wetter</th>
        <th style="width:37%">Záznam (CZ)</th>
        <th style="width:37%">Eintrag (DE)</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="4">Žádné záznamy / Keine Einträge</td></tr>'}
    </tbody>
  </table>
  <div class="sign">
    <div>Vedoucí montáže / Bauleiter (podpis / Unterschrift)</div>
    <div>Zástupce objednatele / Auftraggeber (podpis / Unterschrift)</div>
  </div>
</body>
</html>`;
}
