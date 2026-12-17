import { useCallback, useEffect, useState } from 'react';
import { LayoutDashboard, RefreshCw, HardHat, Clock, AlertTriangle, MessageSquare } from 'lucide-react';
import { api } from '../lib/api.js';
import { roleLabel } from '../lib/rbac.js';

export function ReportsScreen({ token, user, goto }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setErr('');
      const r = await api.request('/api/sync', { token });
      setData(r || {});
    } catch (e) {
      setErr(e?.message || 'Nepodařilo se načíst přehled.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const projects = Array.isArray(data?.projects) ? data.projects : [];
  const attendance = Array.isArray(data?.attendance) ? data.attendance : [];
  const collisions = Array.isArray(data?.collisions) ? data.collisions : [];
  const chats = Array.isArray(data?.chats) ? data.chats : [];
  const openCol = collisions.filter((c) => (c.status || 'OPEN') === 'OPEN').length;
  const activeProj = projects.filter((p) => String(p.status || '').toUpperCase() !== 'ARCHIVED').length;

  return (
    <div className="space-y-3 pb-24">
      <header className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-black flex items-center gap-2"><LayoutDashboard size={20} className="text-sky-400" /> Přehled & KPI</h2>
          <p className="text-xs text-slate-400">Pohled role: {roleLabel(user)}</p>
        </div>
        <button type="button" onClick={load} className="btn-ghost text-xs"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /></button>
      </header>

      {err && <div className="rounded-xl bg-rose-500/20 border border-rose-500/40 p-3 text-xs text-rose-200">{err}</div>}

      <div className="grid grid-cols-2 gap-2.5">
        <button type="button" onClick={() => goto('projects')} className="card text-left">
          <HardHat size={18} className="text-cyan-400" />
          <p className="mt-2 text-2xl font-black">{activeProj}</p>
          <p className="text-xs text-slate-400">Aktivní projekty</p>
        </button>
        <button type="button" onClick={() => goto('collisions')} className="card text-left">
          <AlertTriangle size={18} className="text-amber-400" />
          <p className="mt-2 text-2xl font-black">{openCol}</p>
          <p className="text-xs text-slate-400">Otevřené kolize</p>
        </button>
        <button type="button" onClick={() => goto('attendance')} className="card text-left">
          <Clock size={18} className="text-emerald-400" />
          <p className="mt-2 text-2xl font-black">{attendance.length}</p>
          <p className="text-xs text-slate-400">Záznamů docházky</p>
        </button>
        <button type="button" onClick={() => goto('chat')} className="card text-left">
          <MessageSquare size={18} className="text-sky-400" />
          <p className="mt-2 text-2xl font-black">{chats.length}</p>
          <p className="text-xs text-slate-400">Zpráv v chatech</p>
        </button>
      </div>

      <div className="card space-y-2">
        <p className="text-xs font-black uppercase tracking-wider text-slate-400">Poslední projekty</p>
        {projects.slice(0, 5).map((p) => (
          <div key={p.id} className="flex items-center justify-between border-t border-white/5 pt-2 text-xs">
            <span className="font-bold truncate pr-2">{p.name}</span>
            <span className="chip shrink-0">{p.status || 'ACTIVE'}</span>
          </div>
        ))}
        {!loading && !projects.length && <p className="text-xs text-slate-500">Žádné projekty.</p>}
      </div>
    </div>
  );
}
