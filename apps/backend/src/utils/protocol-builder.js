import crypto from 'node:crypto';

const EN12237_LIMITS = {
  A: 0.027,
  B: 0.009,
  C: 0.003,
  D: 0.001
};

export function evaluateEn12237LeakTest({ areaM2, pressurePa, leakageLs, targetClass = 'C' }) {
  const area = Number(areaM2);
  const p = Number(pressurePa);
  const q = Number(leakageLs);
  const cls = String(targetClass || 'C').trim().toUpperCase();
  const cFactor = EN12237_LIMITS[cls] ?? EN12237_LIMITS.C;

  if (!Number.isFinite(area) || area <= 0) return { ok: false, error: 'Plocha potrubí (m²) musí být kladné číslo.' };
  if (!Number.isFinite(p) || p <= 0) return { ok: false, error: 'Zkušební tlak (Pa) musí být kladné číslo.' };
  if (!Number.isFinite(q) || q < 0) return { ok: false, error: 'Naměřený únik (l/s) nesmí být záporný.' };

  const fMeasured = q / area;
  const fMax = cFactor * Math.pow(p, 0.65) * 0.001;
  const passed = fMeasured <= fMax;

  return {
    ok: true,
    targetClass: EN12237_LIMITS[cls] ? cls : 'C',
    areaM2: Number(area.toFixed(2)),
    pressurePa: Number(p.toFixed(1)),
    leakageLs: Number(q.toFixed(4)),
    fMeasured: Number(fMeasured.toFixed(6)),
    fMax: Number(fMax.toFixed(6)),
    result: passed ? 'PASS' : 'FAIL'
  };
}

export function computeProtocolHash(payload = {}) {
  const canonical = JSON.stringify({
    protocolNumber: payload.protocolNumber || '',
    companyId: payload.companyId || '',
    projectId: payload.projectId || '',
    type: payload.type || '',
    result: payload.result || '',
    measuredData: payload.measuredData || {},
    signerName: payload.signerName || '',
    gpsLat: payload.gpsLat ?? null,
    gpsLng: payload.gpsLng ?? null,
    signedAt: payload.signedAt || '',
    signatureHash: payload.signatureDataUrl ? crypto.createHash('sha256').update(payload.signatureDataUrl).digest('hex') : ''
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderProtocolHtml(proto = {}) {
  const dt = proto.createdAt ? new Date(proto.createdAt).toLocaleString('cs-CZ') : new Date().toLocaleString('cs-CZ');
  const m = proto.measuredDataJson || proto.measuredData || {};
  const resultBadge = proto.result === 'PASS'
    ? '<span style="color:#047857;font-weight:bold;">VYHOVUJE / BESTANDEN (PASS)</span>'
    : '<span style="color:#b91c1c;font-weight:bold;">NEVYHOVUJE / NICHT BESTANDEN (FAIL)</span>';

  const gpsText = (proto.gpsLat != null && proto.gpsLng != null)
    ? `${Number(proto.gpsLat).toFixed(5)}, ${Number(proto.gpsLng).toFixed(5)}`
    : '-';

  return `<!doctype html>
<html lang="cs">
<head>
  <meta charset="utf-8" />
  <title>Protokol ${esc(proto.protocolNumber || '')}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #0f172a; margin: 24px; font-size: 12px; }
    h1 { margin: 0 0 6px; font-size: 18px; }
    .box { border: 1px solid #cbd5e1; padding: 12px; border-radius: 6px; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px; text-align: left; }
    th { background: #f1f5f9; }
    .hash { font-family: monospace; font-size: 10px; word-break: break-all; color: #334155; }
    @media print { button.no-print { display: none; } }
  </style>
</head>
<body>
  <button class="no-print" onclick="window.print()" style="margin-bottom:12px;padding:8px 14px;cursor:pointer;">Tisk / Uložit jako PDF</button>
  <h1>${esc(proto.title || 'Digitální protokol / Prüfprotokoll')}</h1>
  <div class="box">
    <strong>Číslo protokolu:</strong> ${esc(proto.protocolNumber || '-')} &nbsp;|&nbsp;
    <strong>Typ:</strong> ${esc(proto.type || '-')} &nbsp;|&nbsp;
    <strong>Datum:</strong> ${esc(dt)}<br/>
    <strong>Výsledek:</strong> ${resultBadge}<br/>
    <strong>GPS:</strong> ${esc(gpsText)} &nbsp;|&nbsp;
    <strong>Podepsal:</strong> ${esc(proto.signerName || '-')}
  </div>
  <table>
    <thead><tr><th>Parametr</th><th>Hodnota</th></tr></thead>
    <tbody>
      ${Object.entries(m).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(typeof v === 'object' ? JSON.stringify(v) : v)}</td></tr>`).join('') || '<tr><td colspan="2">Bez naměřených dat</td></tr>'}
    </tbody>
  </table>
  ${proto.signatureDataUrl ? `<div style="margin-top:16px;"><strong>Podpis / Unterschrift:</strong><br/><img src="${esc(proto.signatureDataUrl)}" style="max-height:100px;border:1px solid #cbd5e1;margin-top:4px;" /></div>` : ''}
  <div class="box" style="margin-top:18px;">
    <strong>SHA-256 otisk integrity:</strong><br/>
    <span class="hash">${esc(proto.sha256Hash || '-')}</span>
  </div>
</body>
</html>`;
}
