import { useMemo, useState } from 'react';
import {
  auditRouteWithEngineeringCore,
  clearPendingCalculatorRoute,
  loadPendingCalculatorRoute,
  optimizeElementsForVelocity,
  sendCalculatorItemsTo3D
} from './vztBridge.js';

export function VztRouteAuditPanel({ onNavigateTab = () => {} }) {
  const [route, setRoute] = useState(() => loadPendingCalculatorRoute());
  const [flowM3h, setFlowM3h] = useState(() => route?.flowM3h || 2500);
  const [notice, setNotice] = useState('');

  const audit = useMemo(() => {
    if (!route?.elements?.length) return null;
    return auditRouteWithEngineeringCore(route.elements, { flowM3h });
  }, [route, flowM3h]);

  if (!route || !audit) return null;

  function handleOptimize() {
    const nextEls = optimizeElementsForVelocity(route.elements, { flowM3h, targetVelocityMs: 4.8 });
    setRoute((prev) => ({ ...prev, elements: nextEls }));
    setNotice('Dimenze nadměrně hlučných úseků byly zvětšeny na nejbližší normový rozměr (v ≤ 5 m/s).');
  }

  function handleSendBackTo3D() {
    sendCalculatorItemsTo3D(route.elements, { mode: 'replace', title: `${route.title} (přepočítáno)` });
    onNavigateTab('scenes-3d');
  }

  function handleClose() {
    clearPendingCalculatorRoute();
    setRoute(null);
  }

  return (
    <section className="mb-6 rounded-3xl border border-sky-500/50 bg-slate-900/95 p-5 shadow-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <p className="text-[11px] font-black uppercase tracking-widest text-sky-400">
            Propojená trasa z modulu: {route.source} • Engineering-Core (DIN 18379 & ČSN EN 1505)
          </p>
          <h3 className="text-lg font-black text-white">{route.title} ({audit.totals.count} komponentů)</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-300">
            <span>Průtok Q (m³/h):</span>
            <input
              type="number"
              min="50"
              step="100"
              value={flowM3h}
              onChange={(e) => setFlowM3h(Number(e.target.value) || 100)}
              className="w-24 bg-transparent font-mono font-bold text-sky-300 outline-none"
            />
          </label>
          {audit.totals.warningCount > 0 && (
            <button
              type="button"
              onClick={handleOptimize}
              className="rounded-xl bg-amber-500 hover:bg-amber-400 px-3 py-2 text-xs font-black text-slate-950"
            >
              Optimalizovat dimenze (v ≤ 5 m/s)
            </button>
          )}
          <button
            type="button"
            onClick={handleSendBackTo3D}
            className="rounded-xl bg-sky-600 hover:bg-sky-500 px-3 py-2 text-xs font-black text-white"
          >
            Odeslat zpět do 3D BIM
          </button>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-xl border border-slate-700 px-2.5 py-2 text-xs text-slate-400 hover:text-white"
          >
            Zavřít
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-700/50 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-300">
          {notice}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-3">
          <div className="text-slate-400">Celková tlaková ztráta Δp</div>
          <div className="mt-1 text-lg font-black text-sky-400 font-mono">{audit.totals.pressureDropPa} Pa</div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-3">
          <div className="text-slate-400">Max. rychlost proudění</div>
          <div className={`mt-1 text-lg font-black font-mono ${audit.totals.maxVelocityMs > 8 ? 'text-rose-400' : audit.totals.maxVelocityMs > 5 ? 'text-amber-300' : 'text-emerald-400'}`}>
            {audit.totals.maxVelocityMs} m/s
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-3">
          <div className="text-slate-400">Plech (DIN 18379)</div>
          <div className="mt-1 text-lg font-black text-white font-mono">{audit.totals.areaM2} m² • {audit.totals.weightKg} kg</div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-3">
          <div className="text-slate-400">Příruby & spojky</div>
          <div className="mt-1 text-sm font-black text-amber-300 font-mono">
            P20: {audit.totals.flangesP20} • P30: {audit.totals.flangesP30} • SPIRO: {audit.totals.spiroCouplers}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-3">
          <div className="text-slate-400">Hluková varování (&gt;5 m/s)</div>
          <div className={`mt-1 text-lg font-black font-mono ${audit.totals.warningCount > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
            {audit.totals.warningCount} úseků
          </div>
        </div>
      </div>

      <div className="max-h-72 overflow-auto rounded-2xl border border-slate-800 bg-slate-950">
        <table className="w-full text-left text-xs text-slate-300">
          <thead className="sticky top-0 bg-slate-900 text-[11px] uppercase text-slate-400">
            <tr>
              <th className="px-3 py-2">Komponenta</th>
              <th className="px-3 py-2">Dimenze / dh</th>
              <th className="px-3 py-2">Rychlost v</th>
              <th className="px-3 py-2">Ztráta Δp</th>
              <th className="px-3 py-2">Výrobní nářez (DIN 18379)</th>
              <th className="px-3 py-2 text-right">Plech</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {audit.rows.map((r) => (
              <tr key={r.guid} className="hover:bg-slate-900/60">
                <td className="px-3 py-1.5 font-semibold text-white">{r.name}</td>
                <td className="px-3 py-1.5 font-mono text-sky-300">{r.dimLabel} <span className="text-slate-500">(dh {r.dhMm})</span></td>
                <td className={`px-3 py-1.5 font-mono font-bold ${r.noiseLevel === 'CRITICAL' ? 'text-rose-400' : r.noiseLevel === 'WARNING' ? 'text-amber-300' : 'text-emerald-400'}`}>
                  {r.velocityMs} m/s
                </td>
                <td className="px-3 py-1.5 font-mono">{r.pressureDropPa} Pa</td>
                <td className="px-3 py-1.5 font-mono text-[11px] text-slate-300">{r.cutPlan}</td>
                <td className="px-3 py-1.5 text-right font-mono">{r.areaM2} m² / {r.weightKg} kg</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
