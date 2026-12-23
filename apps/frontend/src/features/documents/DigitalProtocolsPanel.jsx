import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client.js';
import { SignaturePadBox } from '../signatures/SignaturePadBox.jsx';

const PROTOCOL_TYPES = [
  { value: 'LEAK_TEST_EN12237', label: 'Zkouška těsnosti VZT (EN 12237)' },
  { value: 'HANDOVER', label: 'Předávací protokol díla' },
  { value: 'COMMISSIONING', label: 'Protokol o zprovoznění / zaregulování' },
  { value: 'INSPECTION', label: 'Kontrolní / revizní protokol' }
];

const EN12237_LIMITS = { A: 0.027, B: 0.009, C: 0.003, D: 0.001 };

export function DigitalProtocolsPanel({ token }) {
  const [protocols, setProtocols] = useState([]);
  const [projects, setProjects] = useState([]);
  const [busy, setBusy] = useState(false);
  const [printingId, setPrintingId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [type, setType] = useState('LEAK_TEST_EN12237');
  const [projectId, setProjectId] = useState('');
  const [title, setTitle] = useState('Zkouška těsnosti VZT (EN 12237)');
  const [signerName, setSignerName] = useState('');
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [padKey, setPadKey] = useState(0);

  const [areaM2, setAreaM2] = useState('100');
  const [pressurePa, setPressurePa] = useState('400');
  const [leakageLs, setLeakageLs] = useState('0.01');
  const [targetClass, setTargetClass] = useState('C');

  const [manualResult, setManualResult] = useState('PASS');
  const [notes, setNotes] = useState('');

  const [gpsLat, setGpsLat] = useState(null);
  const [gpsLng, setGpsLng] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('');

  async function loadProtocols() {
    if (!token) return;
    try {
      const data = await api.get('protocols', token);
      setProtocols(Array.isArray(data?.protocols) ? data.protocols : []);
    } catch (e) {
      setError(e?.message || 'Nepodařilo se načíst protokoly.');
    }
  }

  useEffect(() => {
    loadProtocols();
    if (!token) return;
    api.get('projects', token)
      .then((res) => {
        const list = Array.isArray(res) ? res : Array.isArray(res?.projects) ? res.projects : [];
        setProjects(list);
      })
      .catch(() => {});
  }, [token]);

  const liveEn12237 = useMemo(() => {
    if (type !== 'LEAK_TEST_EN12237') return null;
    const area = Number(areaM2);
    const p = Number(pressurePa);
    const q = Number(leakageLs);
    if (!Number.isFinite(area) || area <= 0 || !Number.isFinite(p) || p <= 0 || !Number.isFinite(q) || q < 0) {
      return null;
    }
    const cFactor = EN12237_LIMITS[targetClass] ?? EN12237_LIMITS.C;
    const fMeasured = q / area;
    const fMax = cFactor * Math.pow(p, 0.65) * 0.001;
    return {
      fMeasured,
      fMax,
      passed: fMeasured <= fMax
    };
  }, [type, areaM2, pressurePa, leakageLs, targetClass]);

  function handleTypeChange(nextType) {
    setType(nextType);
    const found = PROTOCOL_TYPES.find((t) => t.value === nextType);
    if (found) setTitle(found.label);
  }

  function handleCaptureGps() {
    if (!navigator?.geolocation) {
      setGpsStatus('Prohlížeč nepodporuje geolokaci.');
      return;
    }
    setGpsStatus('Načítám GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLat(Number(pos.coords.latitude.toFixed(6)));
        setGpsLng(Number(pos.coords.longitude.toFixed(6)));
        setGpsStatus('');
      },
      () => setGpsStatus('Nepodařilo se získat GPS polohu.'),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  async function handleOpenPdf(protocolId) {
    if (!token || printingId) return;
    setPrintingId(protocolId);
    setError('');
    try {
      const html = await api.get(`protocols/${protocolId}/html`, token);
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setError(err?.message || 'Nepodařilo se otevřít tiskovou verzi protokolu.');
    } finally {
      setPrintingId('');
    }
  }

  async function handleCreate(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const measuredData = type === 'LEAK_TEST_EN12237'
        ? {
            areaM2: Number(areaM2),
            pressurePa: Number(pressurePa),
            leakageLs: Number(leakageLs),
            targetClass,
            ...(notes.trim() ? { notes: notes.trim() } : {})
          }
        : {
            notes: notes.trim() || 'Bez poznámky'
          };

      const data = await api.post('protocols', token, {
        type,
        title: title.trim() || 'Digitální protokol',
        projectId: projectId || null,
        signerName: signerName.trim() || undefined,
        signatureDataUrl: signatureDataUrl || undefined,
        gpsLat,
        gpsLng,
        result: type === 'LEAK_TEST_EN12237' ? undefined : manualResult,
        measuredData
      });
      const p = data?.protocol || {};
      setMessage(`Vytvořen protokol ${p.protocolNumber || ''} — výsledek: ${p.result || 'OK'}${p.signedAt ? ' (podepsáno)' : ''}`);
      setSignatureDataUrl('');
      setPadKey((k) => k + 1);
      setNotes('');
      await loadProtocols();
    } catch (err) {
      setError(err?.message || 'Chyba při vytváření protokolu.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 rounded-2xl border border-cyan-500/25 bg-slate-900/60 p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-cyan-200">Digitální protokoly (EN 12237 + e-Podpis + SHA-256)</h3>
          <p className="text-xs text-slate-400">Zkouška těsnosti VZT potrubí, předávací a revizní protokoly s vlastnoručním podpisem, GPS a otiskem integrity.</p>
        </div>
        <button
          type="button"
          onClick={handleCaptureGps}
          className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-cyan-500/50"
        >
          {gpsLat != null ? `GPS: ${gpsLat}, ${gpsLng}` : 'Načíst GPS polohu'}
        </button>
      </div>

      {gpsStatus && <p className="text-xs text-amber-300">{gpsStatus}</p>}

      <form onSubmit={handleCreate} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs">
            <span className="font-bold text-slate-300">Typ protokolu</span>
            <select
              value={type}
              onChange={(e) => handleTypeChange(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            >
              {PROTOCOL_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-bold text-slate-300">Název protokolu</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              placeholder="Název protokolu"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-bold text-slate-300">Projekt / zakázka</span>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            >
              <option value="">-- bez vazby na projekt --</option>
              {projects.map((proj) => (
                <option key={proj.id} value={proj.id}>{proj.name || proj.code || proj.id}</option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-bold text-slate-300">Jméno podepisujícího</span>
            <input
              value={signerName}
              onChange={(e) => setSignerName(e.target.value)}
              placeholder="Např. Jan Novák (technik / stavbyvedoucí)"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
            />
          </label>
        </div>

        {type === 'LEAK_TEST_EN12237' ? (
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <label className="space-y-1 text-xs">
                <span className="font-bold text-slate-300">Plocha potrubí (m²)</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={areaM2}
                  onChange={(e) => setAreaM2(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-bold text-slate-300">Zkušební tlak (Pa)</span>
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={pressurePa}
                  onChange={(e) => setPressurePa(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-bold text-slate-300">Naměřený únik (l/s)</span>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={leakageLs}
                  onChange={(e) => setLeakageLs(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-bold text-slate-300">Cílová třída těsnosti</span>
                <select
                  value={targetClass}
                  onChange={(e) => setTargetClass(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                >
                  <option value="A">Třída A</option>
                  <option value="B">Třída B</option>
                  <option value="C">Třída C</option>
                  <option value="D">Třída D</option>
                </select>
              </label>
            </div>

            {liveEn12237 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs">
                <span className="text-slate-300">
                  Naměřený součinitel <strong className="font-mono text-white">{liveEn12237.fMeasured.toFixed(6)}</strong> l/(s·m²)
                  {' '}vs. limit třídy {targetClass}: <strong className="font-mono text-white">{liveEn12237.fMax.toFixed(6)}</strong> l/(s·m²)
                </span>
                <span className={liveEn12237.passed ? 'font-black text-emerald-400' : 'font-black text-rose-400'}>
                  {liveEn12237.passed ? 'VYHOVUJE (PASS)' : 'NEVYHOVUJE (FAIL)'}
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <label className="space-y-1 text-xs">
              <span className="font-bold text-slate-300">Výsledek</span>
              <select
                value={manualResult}
                onChange={(e) => setManualResult(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
              >
                <option value="PASS">VYHOVUJE (PASS)</option>
                <option value="FAIL">NEVYHOVUJE (FAIL)</option>
              </select>
            </label>
            <label className="sm:col-span-3 space-y-1 text-xs">
              <span className="font-bold text-slate-300">Poznámka / zjištění</span>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Doplňující poznámka k protokolu..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
              />
            </label>
          </div>
        )}

        <SignaturePadBox
          key={padKey}
          onChange={setSignatureDataUrl}
          label="Podpisové pole protokolu (myší nebo prstem)"
        />

        <div className="flex items-center justify-end">
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-cyan-500 px-5 py-2.5 text-xs font-black uppercase tracking-wide text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            {busy ? 'Ukládám...' : signatureDataUrl ? 'Uložit a podepsat protokol' : 'Uložit protokol'}
          </button>
        </div>
      </form>

      {message && <p className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">{message}</p>}
      {error && <p className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">{error}</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 text-slate-400">
            <tr>
              <th className="py-2 pr-3">Číslo</th>
              <th className="py-2 pr-3">Název</th>
              <th className="py-2 pr-3">Podepsal</th>
              <th className="py-2 pr-3">Výsledek</th>
              <th className="py-2 pr-3">SHA-256</th>
              <th className="py-2">Akce</th>
            </tr>
          </thead>
          <tbody>
            {protocols.map((p) => (
              <tr key={p.id} className="border-b border-slate-800/60">
                <td className="py-2 pr-3 font-mono text-slate-300">{p.protocolNumber}</td>
                <td className="py-2 pr-3 text-slate-100">{p.title}</td>
                <td className="py-2 pr-3 text-slate-300">
                  <div>{p.signerName || '-'}</div>
                  {p.signatureDataUrl && <img src={p.signatureDataUrl} alt="Podpis protokolu" className="mt-1 h-12 max-w-40 rounded border border-slate-700 bg-white object-contain" />}
                  <div className={`text-[10px] ${p.signedAt ? 'text-emerald-400' : 'text-slate-500'}`}>
                    {p.signedAt ? `Podepsáno ${new Date(p.signedAt).toLocaleString('cs-CZ')}` : 'Bez grafického podpisu'}
                  </div>
                </td>
                <td className="py-2 pr-3">
                  <span className={p.result === 'PASS' ? 'font-bold text-emerald-400' : 'font-bold text-rose-400'}>
                    {p.result}
                  </span>
                </td>
                <td className="py-2 pr-3 font-mono text-[10px] text-slate-400">{String(p.sha256Hash || '').slice(0, 12)}…</td>
                <td className="py-2">
                  <button
                    type="button"
                    disabled={printingId === p.id}
                    onClick={() => handleOpenPdf(p.id)}
                    className="rounded-lg border border-cyan-500/40 px-2.5 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-950/40 disabled:opacity-50"
                  >
                    {printingId === p.id ? 'Otevírám...' : 'Tisk / PDF'}
                  </button>
                </td>
              </tr>
            ))}
            {!protocols.length && (
              <tr>
                <td colSpan={6} className="py-3 text-slate-500">Zatím žádné digitální protokoly.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
