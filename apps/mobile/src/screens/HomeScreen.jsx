import { useEffect, useState } from 'react';
import {
  Clock, BookOpen, Ruler, Receipt, HardHat, ChevronRight, Sparkles,
  MessageSquare, AlertTriangle, Calculator, Box, LayoutDashboard, Users, FileText
} from 'lucide-react';
import { api } from '../lib/api.js';
import { canAccess, roleLabel } from '../lib/rbac.js';

export function HomeScreen({ user, goto, online }) {
  const [pending, setPending] = useState(0);
  useEffect(() => { api.visibleQueue().then((l) => setPending(l.length)).catch(() => {}); }, []);
  const displayName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.name || user?.email;

  const allTiles = [
    { id: 'chat',        title: 'Chat projektu',  desc: 'Zprávy + fotky',      icon: MessageSquare,   color: 'from-sky-600 to-indigo-700' },
    { id: 'files',       title: 'Soubory & Výkresy', desc: 'PDF, foto, IFC', icon: FileText, color: 'from-sky-700 to-blue-800' },
    { id: 'vzt3d',       title: '3D VZT Modul',   desc: '3D díly & kolize',    icon: Box,             color: 'from-blue-600 to-cyan-700' },
    { id: 'collisions',  title: 'Kolize',         desc: 'Přehled & detekce',   icon: AlertTriangle,   color: 'from-amber-600 to-rose-700' },
    { id: 'calculators', title: 'VZT Kalkulačky', desc: 'Spiro, ztráty, etáž', icon: Calculator,      color: 'from-cyan-600 to-teal-700' },
    { id: 'attendance',  title: 'Docházka',       desc: 'Pípni s GPS',         icon: Clock,           color: 'from-emerald-600 to-teal-600' },
    { id: 'log',         title: 'Stavební deník', desc: 'Text + fotky',        icon: BookOpen,        color: 'from-indigo-600 to-violet-700' },
    { id: 'reports',     title: 'Přehled & KPI',  desc: 'Statistiky stavby',   icon: LayoutDashboard, color: 'from-slate-600 to-slate-800' },
    { id: 'team',        title: 'Tým & Role',     desc: 'Přehled členů',       icon: Users,           color: 'from-violet-600 to-purple-800' },
    { id: 'detect',      title: 'AI AutoDetect',  desc: 'Foto → rozměry',      icon: Ruler,           color: 'from-fuchsia-600 to-purple-600' },
    { id: 'invoices',    title: 'Výkazy / Faktury', desc: 'Hodiny × sazba',    icon: Receipt,         color: 'from-amber-500 to-orange-600' },
    { id: 'projects',    title: 'Projekty',       desc: 'Adresy, kontakty',    icon: HardHat,         color: 'from-slate-700 to-slate-900' }
  ];

  const tiles = allTiles.filter((t) => canAccess(user, t.id));

  return (
    <div className="space-y-4">
      <section className="card bg-gradient-to-br from-brand-700 to-brand-900 border-brand-600/40">
        <p className="text-[10px] uppercase tracking-widest opacity-80">Dobrý den</p>
        <h2 className="text-xl font-black">{displayName}</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="chip">Role: {roleLabel(user)}</span>
          {pending > 0 && (
            <button type="button" onClick={() => goto('sync')} className="chip bg-amber-500/20 text-amber-200">
              {pending} položek k odeslání ›
            </button>
          )}
          {!online && <span className="chip bg-rose-500/20 text-rose-200">Offline režim</span>}
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3">
        {tiles.map((t) => (
          <button key={t.id} type="button" onClick={() => goto(t.id)}
            className={`rounded-3xl bg-gradient-to-br ${t.color} p-4 text-left shadow-lg active:scale-[0.98] transition`}>
            <div className="flex items-start justify-between">
              <t.icon size={22} />
              <ChevronRight size={16} className="opacity-70" />
            </div>
            <p className="mt-5 text-sm font-black leading-tight">{t.title}</p>
            <p className="text-[11px] opacity-80">{t.desc}</p>
          </button>
        ))}
      </section>

      <section className="card">
        <div className="flex items-center gap-2 text-sm font-black">
          <Sparkles size={16} className="text-brand-500" /> Rychlé tipy
        </div>
        <ul className="mt-2 space-y-1 text-xs text-slate-300 list-disc pl-5">
          <li>Moduly se automaticky přizpůsobují roli vašeho účtu (stejně jako v PWA).</li>
          <li>3D VZT modul i kalkulačky fungují 100 % offline přímo na stavbě.</li>
          <li>Chat projektu i fotky fungují i bez signálu — uloží se do Sync fronty.</li>
        </ul>
      </section>
    </div>
  );
}
