import { useEffect, useState } from 'react';
import { LogOut, Trash2, Bell, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { store, queue } from '../lib/storage.js';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Device } from '@capacitor/device';
import { api } from '../lib/api.js';
import { registerPush, ensureLocalNotifications } from '../lib/push.js';
import { roleLabel } from '../lib/rbac.js';

export function SettingsScreen({ user, token, onUserUpdated, onLogout }) {
  const [device, setDevice] = useState(null);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [alarmMelody, setAlarmMelody] = useState('siren');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [savingContacts, setSavingContacts] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    store.getAlarmMelody().then(setAlarmMelody).catch(() => {});
    Device.getInfo().then(setDevice).catch(() => {});
  }, []);

  const flash = (text, isErr = false) => {
    if (isErr) { setErr(text); setMsg(''); }
    else { setMsg(text); setErr(''); }
  };

  const onMelodyChange = async (value) => {
    setAlarmMelody(value);
    try {
      await store.setAlarmMelody(value);
      flash('Melodie alarmu uložena.');
    } catch (e) {
      flash(e?.message || 'Nepodařilo se uložit melodii.', true);
    }
  };

  const saveContacts = async () => {
    setSavingContacts(true);
    setMsg('');
    setErr('');
    try {
      const result = await api.request('/api/users/profile', {
        method: 'POST',
        token,
        body: {
          email: email.trim(),
          phone: phone.trim(),
          firstName: user?.firstName || '',
          lastName: user?.lastName || '',
          employmentType: user?.employmentType || 'INTERNAL',
          ico: user?.ico || '',
          dic: user?.dic || '',
          street: user?.street || '',
          city: user?.city || '',
          zip: user?.zip || ''
        }
      });
      await onUserUpdated?.({ ...user, ...(result?.user || {}) });
      setEmail(result?.user?.email || email);
      setPhone(result?.user?.phone || phone);
      flash('Kontaktní údaje uloženy.');
    } catch (error) {
      flash(error?.message || 'Uložení kontaktních údajů selhalo.', true);
    } finally {
      setSavingContacts(false);
    }
  };

  const clearQueue = async () => {
    setBusyAction('queue');
    try {
      const items = await api.visibleQueue();
      for (const it of items) await queue.remove(it.key);
      flash(`Fronta vymazána (${items.length} položek).`);
    } catch (e) {
      flash(e?.message || 'Vymazání fronty selhalo.', true);
    } finally {
      setBusyAction('');
    }
  };

  const enablePush = async () => {
    setBusyAction('push');
    try {
      const result = await registerPush(token);
      if (!result?.ok) {
        flash(result?.reason === 'denied'
          ? 'Povolte oznámení pro Zoom Pro v nastavení telefonu.'
          : `Oznámení se nepodařilo aktivovat: ${result?.reason || 'neznámá chyba'}`, true);
        return;
      }
      setPushEnabled(true);
      flash(result.message || 'Upozornění na telefon jsou aktivní.');
    } catch (e) {
      flash('Chyba notifikací: ' + (e?.message || 'neznámá chyba'), true);
    } finally {
      setBusyAction('');
    }
  };

  const testLocalNotif = async () => {
    setBusyAction('notif');
    try {
      const ready = await ensureLocalNotifications();
      if (!ready.ok) {
        flash('Povolte oznámení pro Zoom Pro v nastavení telefonu.', true);
        return;
      }
      await LocalNotifications.schedule({
        notifications: [{
          id: Math.floor(Date.now() % 2147483000),
          title: 'Zoom Pro',
          body: 'Test notifikace funguje.',
          channelId: 'zoom-pro-alerts'
        }]
      });
      flash('Testovací oznámení bylo odesláno.');
    } catch (e) {
      flash('Lokální oznámení nelze naplánovat: ' + (e?.message || 'neznámá chyba'), true);
    } finally {
      setBusyAction('');
    }
  };

  return (
    <div className="space-y-4 pb-24">
      <header><h2 className="text-xl font-black">Nastavení</h2></header>

      {msg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 size={14} className="shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/20 p-3 text-xs text-rose-200">{err}</div>
      )}

      <div className="card space-y-2">
        <p className="text-xs font-black text-slate-300">Melodie alarmu</p>
        <select value={alarmMelody} onChange={(e) => onMelodyChange(e.target.value)} className="w-full rounded-xl bg-slate-800 px-3 py-3 text-white">
          <option value="siren">Siréna</option>
          <option value="bell">Zvonek</option>
          <option value="pulse">Krátké tóny</option>
        </select>
      </div>

      <div className="card space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-black text-slate-300">Účet a oprávnění</p>
          <span className="chip">{roleLabel(user)}</span>
        </div>
        {(user?.firstName || user?.lastName) && <p className="text-sm font-bold">{[user.firstName, user.lastName].filter(Boolean).join(' ')}</p>}
        <div className="space-y-2 pt-2">
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Přihlašovací e-mail" className="w-full rounded-xl bg-slate-800 px-3 py-3 text-white" />
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Telefonní číslo" className="w-full rounded-xl bg-slate-800 px-3 py-3 text-white" />
          <button type="button" disabled={savingContacts} onClick={saveContacts} className="btn-ghost w-full disabled:opacity-50">
            {savingContacts ? 'Ukládám…' : 'Uložit e-mail a telefon'}
          </button>
        </div>
      </div>

      <div className="card space-y-2">
        <p className="flex items-center gap-2 text-xs font-black text-slate-300"><Bell size={14} /> Notifikace</p>
        <p className="text-xs text-slate-400">Upozornění z chatu projektů a kolizí na telefonu.</p>
        <button type="button" disabled={busyAction === 'push'} onClick={enablePush} className="btn-ghost w-full disabled:opacity-50">
          {busyAction === 'push' ? 'Aktivuji…' : pushEnabled ? 'Obnovit oznámení' : 'Zapnout upozornění na telefonu'}
        </button>
        <button type="button" disabled={busyAction === 'notif'} onClick={testLocalNotif} className="btn-ghost w-full disabled:opacity-50">
          {busyAction === 'notif' ? 'Odesílám…' : 'Test lokální notifikace'}
        </button>
      </div>

      <div className="card space-y-2">
        <p className="flex items-center gap-2 text-xs font-black text-slate-300"><ShieldCheck size={14} className="text-emerald-400" /> Zabezpečené připojení</p>
        <p className="text-xs text-slate-400">Aplikace je bezpečně uzamčena na oficiální cloud Zoom Pro (TLS).</p>
        <button type="button" disabled={busyAction === 'queue'} onClick={clearQueue} className="btn-ghost w-full text-rose-300 disabled:opacity-50">
          <Trash2 size={14} /> Vymazat offline sync frontu
        </button>
      </div>

      {device && (
        <div className="card text-xs text-slate-400 space-y-0.5">
          <p>Zařízení: {device.model || 'Neznámé'}</p>
          <p>Systém: {device.operatingSystem} {device.osVersion}</p>
        </div>
      )}

      {!confirmLogout ? (
        <button type="button" onClick={() => setConfirmLogout(true)} className="btn w-full bg-rose-600 text-white">
          <LogOut size={16} /> Odhlásit se
        </button>
      ) : (
        <div className="card border-rose-500/40 bg-rose-950/30 space-y-2">
          <p className="text-xs font-bold text-rose-200">Opravdu se chceš odhlásit z účtu {user?.email}?</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setConfirmLogout(false)} className="btn-ghost text-xs">Zrušit</button>
            <button type="button" onClick={onLogout} className="btn bg-rose-600 text-white text-xs">Ano, odhlásit</button>
          </div>
        </div>
      )}
    </div>
  );
}
