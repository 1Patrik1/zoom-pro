import { useCallback, useEffect, useState } from 'react';
import { Users, RefreshCw, Phone, Mail, CheckCircle2, Shield } from 'lucide-react';
import { api } from '../lib/api.js';
import { ASSIGNABLE_ROLES, canEditRoles, roleLabel } from '../lib/rbac.js';

export function TeamScreen({ token, user }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const allowRoleEdit = canEditRoles(user);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setErr('');
      const r = await api.request('/api/sync', { token });
      setUsers(Array.isArray(r?.users) ? r.users : Array.isArray(r?.team) ? r.team : []);
    } catch (e) {
      setErr(e?.message || 'Nepodařilo se načíst tým.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const changeRole = async (member, nextRole) => {
    if (!allowRoleEdit || !nextRole || member.role === nextRole) return;
    setBusyId(member.id);
    setErr('');
    setMsg('');
    try {
      await api.request('/api/users/role', {
        method: 'POST',
        token,
        body: { userId: member.id, role: nextRole }
      });
      setUsers((prev) => prev.map((u) => (u.id === member.id ? { ...u, role: nextRole } : u)));
      setMsg(`Role uživatele ${member.email} změněna na ${roleLabel(nextRole)}.`);
    } catch (e) {
      setErr(e?.message || 'Změna role selhala (zkontrolujte oprávnění účtu).');
    } finally {
      setBusyId('');
    }
  };

  const approveUser = async (member) => {
    if (!allowRoleEdit) return;
    setBusyId(member.id);
    setErr('');
    setMsg('');
    try {
      await api.request('/api/users/approve', {
        method: 'POST',
        token,
        body: { userId: member.id }
      });
      setMsg(`Uživatel ${member.email} byl schválen.`);
      await load();
    } catch (e) {
      setErr(e?.message || 'Schválení uživatele selhalo.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-3 pb-24">
      <header className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-black flex items-center gap-2"><Users size={20} className="text-indigo-400" /> Tým & Role</h2>
          <p className="text-xs text-slate-400">
            Členové firmy ({users.length}){allowRoleEdit ? ' · Správa rolí povolena' : ''}
          </p>
        </div>
        <button type="button" onClick={load} className="btn-ghost text-xs"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /></button>
      </header>

      {msg && <div className="rounded-xl bg-emerald-500/20 border border-emerald-500/40 p-3 text-xs text-emerald-200">{msg}</div>}
      {err && <div className="rounded-xl bg-rose-500/20 border border-rose-500/40 p-3 text-xs text-rose-200">{err}</div>}

      {!loading && !users.length && <div className="card text-xs text-slate-400">Žádní členové týmu k zobrazení.</div>}

      {users.map((u) => {
        const name = [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.email;
        const isSelf = String(u.id) === String(user?.id);
        const isSuper = String(u.role || '').toUpperCase() === 'SUPERADMIN';
        const pending = u.approved === false || String(u.status || '').toUpperCase() === 'PENDING';
        const canModify = allowRoleEdit && !isSuper && !isSelf;

        return (
          <div key={u.id} className="card space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-black truncate">{name} {isSelf && <span className="text-[10px] text-cyan-400">(ty)</span>}</p>
                <p className="text-[11px] text-slate-400 truncate">{u.email}</p>
              </div>
              <span className="chip shrink-0">{roleLabel(u.role)}</span>
            </div>

            {canModify && (
              <div className="flex items-center gap-2 pt-1">
                <Shield size={14} className="text-indigo-400 shrink-0" />
                <select
                  disabled={busyId === u.id}
                  value={u.role || 'MONTER'}
                  onChange={(e) => changeRole(u, e.target.value)}
                  className="flex-1 rounded-xl bg-slate-950 border border-white/15 px-3 py-2 text-xs font-bold text-white"
                >
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r} value={r}>{roleLabel(r)} ({r})</option>
                  ))}
                </select>
                {pending && (
                  <button
                    type="button"
                    disabled={busyId === u.id}
                    onClick={() => approveUser(u)}
                    className="btn-primary text-xs px-3 py-2"
                  >
                    <CheckCircle2 size={13} /> Schválit
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              {u.phone && <a href={`tel:${u.phone}`} className="btn-ghost text-xs"><Phone size={12} /> {u.phone}</a>}
              {u.email && <a href={`mailto:${u.email}`} className="btn-ghost text-xs"><Mail size={12} /> E-mail</a>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
