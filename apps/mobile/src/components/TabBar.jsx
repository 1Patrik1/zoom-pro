import { useState } from 'react';
import {
  Home, Clock, BookOpen, Receipt, HardHat, RefreshCw, Settings,
  ScanLine, Compass, PenTool, Map, Watch, Activity, MoreHorizontal,
  MessageSquare, AlertTriangle, Calculator, Ruler, Box, LayoutDashboard, Users, FileText
} from 'lucide-react';
import { canAccess } from '../lib/rbac.js';

const ALL_PRIMARY = [
  { id: 'home',       label: 'Domů',     icon: Home },
  { id: 'chat',       label: 'Chat',     icon: MessageSquare },
  { id: 'vzt3d',      label: '3D VZT',   icon: Box },
  { id: 'attendance', label: 'Docházka', icon: Clock },
  { id: 'more',       label: 'Více',     icon: MoreHorizontal }
];

const ALL_MORE = [
  { id: 'files',        label: 'Soubory & Výkresy',  icon: FileText,        tone: 'from-sky-700 to-blue-800' },
  { id: 'collisions',   label: 'Kolize',             icon: AlertTriangle,   tone: 'from-amber-600 to-rose-700' },
  { id: 'calculators',  label: 'VZT Kalkulačky',     icon: Calculator,      tone: 'from-cyan-600 to-teal-700' },
  { id: 'log',          label: 'Stavební deník',     icon: BookOpen,        tone: 'from-indigo-600 to-violet-700' },
  { id: 'reports',      label: 'Přehled & KPI',      icon: LayoutDashboard, tone: 'from-slate-600 to-slate-800' },
  { id: 'team',         label: 'Tým & Role',         icon: Users,           tone: 'from-violet-600 to-purple-800' },
  { id: 'projects',     label: 'Projekty',           icon: HardHat,         tone: 'from-brand-600 to-brand-800' },
  { id: 'detect',       label: 'AI foto AutoDetect', icon: Ruler,           tone: 'from-fuchsia-600 to-purple-700' },
  { id: 'invoices',     label: 'Výkazy / Faktury',   icon: Receipt,         tone: 'from-amber-600 to-orange-700' },
  { id: 'scanner',      label: 'QR / EAN skener',    icon: ScanLine,        tone: 'from-blue-600 to-sky-600' },
  { id: 'inclinometer', label: 'Úhloměr + kompas',   icon: Compass,         tone: 'from-emerald-600 to-teal-600' },
  { id: 'signature',    label: 'Podpis',             icon: PenTool,         tone: 'from-amber-500 to-orange-600' },
  { id: 'maps',         label: 'Offline mapy',       icon: Map,             tone: 'from-cyan-600 to-blue-600' },
  { id: 'watch',        label: 'Zoom Pro Watch',     icon: Watch,           tone: 'from-fuchsia-600 to-purple-600' },
  { id: 'diag',         label: 'Integrace',          icon: Activity,        tone: 'from-slate-700 to-slate-800' },
  { id: 'sync',         label: 'Sync fronta',        icon: RefreshCw,       tone: 'from-emerald-700 to-emerald-900' },
  { id: 'settings',     label: 'Nastavení',          icon: Settings,        tone: 'from-slate-700 to-slate-900' }
];

export function TabBar({ active, onChange, user }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreItems = ALL_MORE.filter((m) => canAccess(user, m.id));

  const handle = (id) => {
    if (id === 'more') { setMoreOpen(true); return; }
    setMoreOpen(false);
    onChange(id);
  };

  return (
    <>
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-slate-950/95 backdrop-blur"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="max-w-md mx-auto grid grid-cols-5">
          {ALL_PRIMARY.map((it) => (
            <button key={it.id} type="button" onClick={() => handle(it.id)}
              className={`flex flex-col items-center gap-1 py-2 text-[10px] font-black transition ${active === it.id || (it.id === 'more' && moreOpen) ? 'text-brand-500' : 'text-slate-400'}`}>
              <it.icon size={20} />
              {it.label}
            </button>
          ))}
        </div>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-x-0 bottom-0 max-h-[82vh] overflow-y-auto rounded-t-3xl bg-slate-900 p-4 pb-8 max-w-md mx-auto"
            onClick={(e) => e.stopPropagation()}
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 2rem)' }}>
            <div className="h-1 w-12 mx-auto rounded-full bg-slate-700 mb-4" />
            <h3 className="text-sm font-black mb-3">Všechny funkce</h3>
            <div className="grid grid-cols-2 gap-3">
              {moreItems.map((m) => (
                <button key={m.id} type="button" onClick={() => handle(m.id)}
                  className={`rounded-3xl bg-gradient-to-br ${m.tone} p-3.5 text-left shadow-lg active:scale-95`}>
                  <m.icon size={20} />
                  <p className="mt-2.5 text-sm font-black">{m.label}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
