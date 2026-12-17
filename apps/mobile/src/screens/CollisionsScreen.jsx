import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw, Search, X } from 'lucide-react';
import { api } from '../lib/api.js';

const KIND_LABEL = {
  PERSON_OVERLAP_DAY: 'Kolize lidí',
  MATERIAL_RACE: 'Materiál pod minimum',
  BUDGET_OVERRUN: 'Rozpočet překročen',
  SCHEDULE_OVERLAP: 'Překryv termínů',
  SKILL_MISMATCH: 'Nesoulad rolí'
};

const STATUS_OPTIONS = [
  { value: 'OPEN', label: 'Otevřená' },
  { value: 'ACKNOWLEDGED', label: 'V řešení' },
  { value: 'RESOLVED', label: 'Vyřešená' },
  { value: 'IGNORED', label: 'Ignorovaná' }
];

function parseDetail(detailJson) {
  if (!detailJson) return {};
  if (typeof detailJson === 'object') return detailJson;
  try { return JSON.parse(detailJson); } catch { return {}; }
}

function severityStyle(sev) {
  switch ((sev || 'WARNING').toUpperCase()) {
    case 'CRITICAL': return 'border-rose-500/40 bg-rose-950/30';
    case 'WARNING': return 'border-amber-500/40 bg-amber-950/20';
    default: return 'border-sky-500/40 bg-sky-950/20';
  }
}

export function CollisionsScreen({ token }) {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [lightbox, setLightbox] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setErr('');
      const r = await api.request('/api/collisions', { token });
      setItems(Array.isArray(r?.collisions) ? r.collisions : []);
    } catch (e) {
      try {
        const s = await api.request('/api/sync', { token });
        if (Array.isArray(s?.collisions)) { setItems(s.collisions); setErr(''); return; }
      } catch {}
      setErr(e.message || 'Nepodařilo se načíst kolize.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const detect = async () => {
    setBusy(true);
    setErr('');
    setInfo('');
    try {
      const r = await api.request('/api/collisions/detect', { method: 'POST', token, body: {} });
      const det = r?.result?.detected ?? 0;
      const per = r?.result?.persisted ?? 0;
      setInfo(`Detekce hotová: nalezeno ${det}, uloženo ${per}.`);
      await load();
    } catch (e) {
      setErr(e.message || 'Detekce kolizí selhala.');
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (collisionId, status) => {
    setBusy(true);
    setErr('');
    try {
      await api.request('/api/collisions/status', {
        method: 'POST',
        token,
        body: { collisionId, status }
      });
      await load();
    } catch (e) {
      setErr(e.message || 'Změna stavu selhala.');
    } finally {
      setBusy(false);
    }
  };

  const visible = useMemo(() => (
    filter === 'ALL' ? items : items.filter((c) => (c.status || 'OPEN') === filter)
  ), [items, filter]);

  const openCount = useMemo(() => items.filter((c) => (c.status || 'OPEN') === 'OPEN').length, [items]);
  const critCount = useMemo(() => items.filter((c) => (c.severity || '').toUpperCase() === 'CRITICAL').length, [items]);

  return (
    <div className="space-y-3 pb-24">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-black flex items-center gap-2">
            <AlertTriangle size={20} className="text-amber-400" /> Kolize
          </h2>
          <p className="text-xs text-slate-400">Celkem {items.length} • Otevřených {openCount} • Kritických {critCount}</p>
        </div>
        <div className="flex gap-1.5">
          <button type="button" onClick={load} className="btn-ghost text-xs"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /></button>
          <button type="button" onClick={detect} disabled={busy} className="btn-primary text-xs"><Search size={14} /> Detekovat</button>
        </div>
      </header>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <button type="button" onClick={() => setFilter('ALL')} className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold ${filter === 'ALL' ? 'bg-amber-600 text-white' : 'bg-slate-900 text-slate-400 border border-white/10'}`}>
          Vše ({items.length})
        </button>
        {STATUS_OPTIONS.map((s) => (
          <button key={s.value} type="button" onClick={() => setFilter(s.value)} className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold ${filter === s.value ? 'bg-amber-600 text-white' : 'bg-slate-900 text-slate-400 border border-white/10'}`}>
            {s.label}
          </button>
        ))}
      </div>

      {err && <div className="rounded-xl bg-rose-500/20 border border-rose-500/40 p-3 text-xs text-rose-200">{err}</div>}
      {info && <div className="rounded-xl bg-emerald-500/20 border border-emerald-500/40 p-3 text-xs text-emerald-200">{info}</div>}

      {loading && !items.length ? (
        <div className="card text-xs text-slate-400">Načítám kolize...</div>
      ) : visible.length === 0 ? (
        <div className="card text-xs text-slate-400">Žádné kolize v tomto filtru.</div>
      ) : (
        visible.map((c) => {
          const detail = parseDetail(c.detailJson);
          const status = (c.status || 'OPEN').toUpperCase();
          const detailText = detail.message || detail.reason || detail.summary || detail.description || (
            Object.keys(detail).length
              ? Object.entries(detail).slice(0, 4).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' • ')
              : ''
          );
          return (
            <article key={c.id} className={`rounded-2xl border p-3.5 space-y-2 ${severityStyle(c.severity)}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-black uppercase tracking-wider text-amber-300">
                    {KIND_LABEL[c.kind] || c.kind || 'Kolize'}
                  </p>
                  {c.projectName && <p className="text-sm font-black text-white mt-0.5">{c.projectName}</p>}
                  <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-slate-300 mt-0.5">
                    {c.zoneLabel && <span>Zóna: {c.zoneLabel}</span>}
                    {c.itemName && <span>Materiál: {c.itemName}</span>}
                    {c.userEmail && <span>Osoba: {c.userEmail}</span>}
                    {c.day && <span>Den: {new Date(c.day).toLocaleDateString('cs-CZ')}</span>}
                  </div>
                </div>
                <span className="chip shrink-0">{c.severity || 'WARNING'}</span>
              </div>

              {detailText && <p className="text-xs text-slate-200 break-words">{detailText}</p>}

              {c.photoUrl && (
                <button type="button" onClick={() => setLightbox(c.photoUrl)} className="block w-full overflow-hidden rounded-xl border border-white/10">
                  <img src={c.photoUrl} alt="Foto kolize" className="max-h-40 w-full object-cover" />
                </button>
              )}

              <div className="flex flex-wrap gap-1.5 pt-1">
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={busy || status === opt.value}
                    onClick={() => setStatus(c.id, opt.value)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border transition ${status === opt.value ? 'bg-white text-slate-950 border-white' : 'bg-slate-950/60 text-slate-200 border-white/15'}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </article>
          );
        })
      )}

      {lightbox && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4" onClick={() => setLightbox(null)}>
          <button type="button" className="self-end mb-2 rounded-full bg-slate-800 p-2 text-white"><X size={18} /></button>
          <img src={lightbox} alt="Kolize" className="max-h-[80vh] max-w-full rounded-2xl object-contain" />
        </div>
      )}
    </div>
  );
}
