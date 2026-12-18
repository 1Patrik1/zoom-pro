import React, { useEffect, useState } from 'react';
import { api } from '../../api/client.js';

export function DigitalProtocolsPanel({ token }) {
  const [protocols, setProtocols] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [title, setTitle] = useState('Zkouška těsnosti VZT (EN 12237)');
  const [areaM2, setAreaM2] = useState('100');
  const [pressurePa, setPressurePa] = useState('400');
  const [leakageLs, setLeakageLs] = useState('0.01');
  const [targetClass, setTargetClass] = useState('C');

  async function loadProtocols() {
    if (!token) return;
    try {
      const data = await api.get('/api/protocols', token);
      setProtocols(Array.isArray(data?.protocols) ? data.protocols : []);
    } catch (e) {
      setError(e?.message || 'Nepodařilo se načíst protokoly.');
    }
  }

  useEffect(() => {
    loadProtocols();
  }, [token]);

  async function handleCreate(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const data = await api.post('/api/protocols', {
        type: 'LEAK_TEST_EN12237',
        title,
        measuredData: {
          areaM2: Number(areaM2),
          pressurePa: Number(pressurePa),
          leakageLs: Number(leakageLs),
          targetClass
        }
      }, token);
      const p = data?.protocol || {};
      setMessage(`Vytvořen protokol ${p.protocolNumber || ''} — výsledek: ${p.result || 'OK'}`);
      await loadProtocols();
    } catch (err) {
      setError(err?.message || 'Chyba při vytváření protokolu.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 rounded-2xl border border-cyan-500/25 bg-slate-900/60 p-4 space-y-4">
      <div>
        <h3 className="text-sm font-black text-cyan-200">Digitální protokoly (EN 12237 + SHA-256)</h3>
        <p className="text-xs text-slate-400">Zkouška těsnosti VZT potrubí s automatickým vyhodnocením a otiskem integrity.</p>
      </div>

      <form onSubmit={handleCreate} className="grid grid-cols-1 gap-2 sm:grid-cols-6">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Název protokolu"
          className="sm:col-span-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
        />
        <input
          type="number"
          step="0.1"
          value={areaM2}
          onChange={(e) => setAreaM2(e.target.value)}
          placeholder="Plocha m²"
          className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
        />
        <input
          type="number"
          step="1"
          value={pressurePa}
          onChange={(e) => setPressurePa(e.target.value)}
          placeholder="Tlak Pa"
          className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
        />
        <input
          type="number"
          step="0.001"
          value={leakageLs}
          onChange={(e) => setLeakageLs(e.target.value)}
          placeholder="Únik l/s"
          className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
        />
        <div className="flex gap-2">
          <select
            value={targetClass}
            onChange={(e) => setTargetClass(e.target.value)}
            className="w-16 rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-slate-100"
          >
            <option value="A">A</option>
            <option value="B">B</option>
            <option value="C">C</option>
            <option value="D">D</option>
          </select>
          <button
            type="submit"
            disabled={busy}
            className="flex-1 rounded-xl bg-cyan-500 px-3 py-2 text-xs font-black text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            {busy ? '...' : 'Uložit'}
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
                <td className="py-2 pr-3">
                  <span className={p.result === 'PASS' ? 'font-bold text-emerald-400' : 'font-bold text-rose-400'}>
                    {p.result}
                  </span>
                </td>
                <td className="py-2 pr-3 font-mono text-[10px] text-slate-400">{String(p.sha256Hash || '').slice(0, 12)}…</td>
                <td className="py-2">
                  <a
                    href={`/api/protocols/${p.id}/html`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-cyan-500/40 px-2.5 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-950/40"
                  >
                    Tisk / PDF
                  </a>
                </td>
              </tr>
            ))}
            {!protocols.length && (
              <tr>
                <td colSpan={5} className="py-3 text-slate-500">Zatím žádné digitální protokoly.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
