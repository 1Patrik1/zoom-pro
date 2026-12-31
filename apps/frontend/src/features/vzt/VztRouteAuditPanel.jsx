import { useMemo, useState } from 'react';
import {
  auditRouteWithEngineeringCore,
  clearPendingCalculatorRoute,
  loadPendingCalculatorRoute,
  optimizeElementsForVelocity,
  sendCalculatorItemsTo3D
} from './vztBridge.js';
import { buildDin18379CutList, cutListToCsv, matchCutListToInventory } from './din18379CutList.js';

export function VztRouteAuditPanel({ db = null, onNavigateTab = () => {} }) {
  const [route, setRoute] = useState(() => loadPendingCalculatorRoute());
  const [flowM3h, setFlowM3h] = useState(() => route?.flowM3h || 2500);
  const [panelTab, setPanelTab] = useState('hydraulics'); // 'hydraulics' | 'cutlist' | 'stock'
  const [notice, setNotice] = useState('');

  const audit = useMemo(() => {
    if (!route?.elements?.length) return null;
    return auditRouteWithEngineeringCore(route.elements, { flowM3h });
  }, [route, flowM3h]);

  const cutList = useMemo(() => {
    if (!route?.elements?.length) return null;
    return buildDin18379CutList(route.elements);
  }, [route]);

  const stockCheck = useMemo(() => {
    if (!cutList) return null;
    return matchCutListToInventory(cutList, db?.inventoryItems || []);
  }, [cutList, db?.inventoryItems]);

  if (!route || !audit || !cutList) return null;

  function handleOptimize() {
    const nextEls = optimizeElementsForVelocity(route.elements, { flowM3h, targetVelocityMs: 4.8 });
    setRoute((prev) => ({ ...prev, elements: nextEls }));
    setNotice('Dimenze nadměrně hlučných úseků byly zvětšeny na nejbližší normový rozměr (v ≤ 5 m/s).');
  }

  function handleSendBackTo3D() {
    sendCalculatorItemsTo3D(route.elements, { mode: 'replace', title: `${route.title} (přepočítáno)` });
    onNavigateTab('scenes-3d');
  }

  function handleExportCutListCsv() {
    const csv = cutListToCsv(cutList, stockCheck, route.title);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `din18379-narez-${(route.title || 'trasa').replace(/[^a-z0-9_-]+/gi, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
            onClick={handleExportCutListCsv}
            className="rounded-xl border border-emerald-600/60 bg-emerald-950/40 hover:bg-emerald-900/50 px-3 py-2 text-xs font-bold text-emerald-300"
          >
            Export nářezu CSV
          </button>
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

      {/* KPI souhrn */}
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
          <div className="mt-1 text-lg font-black text-white font-mono">{cutList.totals.areaM2} m² • {cutList.totals.weightKg} kg</div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-3">
          <div className="text-slate-400">Příruby & páska</div>
          <div className="mt-1 text-xs font-black text-amber-300 font-mono">
            P20: {cutList.accessories.flangesP20} • P30: {cutList.accessories.flangesP30} • Rožky: {cutList.accessories.flangeCorners} • Páska: {cutList.accessories.gasketTapeM} m
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-3">
          <div className="text-slate-400">Kontrola skladu (StockCheck)</div>
          <div className="mt-1 text-sm font-black font-mono">
            <span className="text-emerald-400">{stockCheck?.summary.okCount || 0} OK</span>
            {' / '}
            <span className="text-amber-300">{stockCheck?.summary.partialCount || 0} část.</span>
            {' / '}
            <span className="text-rose-400">{stockCheck?.summary.missingCount || 0} chybí</span>
          </div>
        </div>
      </div>

      {/* Záložky auditu */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => setPanelTab('hydraulics')}
          className={`rounded-xl px-3 py-1.5 font-bold ${panelTab === 'hydraulics' ? 'bg-sky-600 text-white' : 'border border-slate-700 text-slate-300 hover:bg-slate-800'}`}
        >
          1. Hydraulika & Hluk (Δp)
        </button>
        <button
          type="button"
          onClick={() => setPanelTab('cutlist')}
          className={`rounded-xl px-3 py-1.5 font-bold ${panelTab === 'cutlist' ? 'bg-emerald-600 text-white' : 'border border-slate-700 text-slate-300 hover:bg-slate-800'}`}
        >
          2. Výrobní nářez DIN 18379 ({cutList.straightRows.length + cutList.fittingRows.length})
        </button>
        <button
          type="button"
          onClick={() => setPanelTab('stock')}
          className={`rounded-xl px-3 py-1.5 font-bold ${panelTab === 'stock' ? 'bg-amber-500 text-slate-950' : 'border border-slate-700 text-slate-300 hover:bg-slate-800'}`}
        >
          3. Kontrola skladu ({stockCheck?.summary.missingCount || 0} chybí)
        </button>
        {panelTab === 'stock' && (
          <button
            type="button"
            onClick={() => onNavigateTab('sklad')}
            className="ml-auto rounded-xl border border-amber-500/50 bg-amber-950/30 px-3 py-1.5 font-bold text-amber-300 hover:bg-amber-900/40"
          >
            Otevřít Sklad k doobjednání →
          </button>
        )}
      </div>

      {/* Obsah záložky 1: Hydraulika */}
      {panelTab === 'hydraulics' && (
        <div className="max-h-72 overflow-auto rounded-2xl border border-slate-800 bg-slate-950">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="sticky top-0 bg-slate-900 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-3 py-2">Komponenta</th>
                <th className="px-3 py-2">Dimenze / dh</th>
                <th className="px-3 py-2">Rychlost v</th>
                <th className="px-3 py-2">Ztráta Δp</th>
                <th className="px-3 py-2">Výrobní nářez</th>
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
      )}

      {/* Obsah záložky 2: Výrobní nářez DIN 18379 */}
      {panelTab === 'cutlist' && (
        <div className="space-y-3">
          <div className="max-h-72 overflow-auto rounded-2xl border border-slate-800 bg-slate-950">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="sticky top-0 bg-slate-900 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2">Typ</th>
                  <th className="px-3 py-2">Rozměr</th>
                  <th className="px-3 py-2">Plech / Profil</th>
                  <th className="px-3 py-2">Množství</th>
                  <th className="px-3 py-2">Rozpad na výrobní kusy (DIN 18379)</th>
                  <th className="px-3 py-2 text-right">Plocha / Hmotnost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {cutList.straightRows.map((r) => (
                  <tr key={r.key} className="hover:bg-slate-900/60">
                    <td className="px-3 py-1.5 font-bold text-white">{r.category}</td>
                    <td className="px-3 py-1.5 font-mono text-sky-300">{r.dimLabel}</td>
                    <td className="px-3 py-1.5 font-mono">{r.thicknessMm} mm / <span className="text-amber-300">{r.flangeProfile}</span></td>
                    <td className="px-3 py-1.5 font-mono font-bold text-white">{r.totalLengthM} m</td>
                    <td className="px-3 py-1.5 font-mono text-[11px] text-emerald-300">{r.cutBreakdown}</td>
                    <td className="px-3 py-1.5 text-right font-mono">{r.areaM2} m² / {r.weightKg} kg</td>
                  </tr>
                ))}
                {cutList.fittingRows.map((f) => (
                  <tr key={f.key} className="hover:bg-slate-900/60">
                    <td className="px-3 py-1.5 font-bold text-amber-200">{f.label}</td>
                    <td className="px-3 py-1.5 font-mono text-sky-300">{f.dimLabel}</td>
                    <td className="px-3 py-1.5 font-mono">{f.thicknessMm} mm / {f.flangeProfile}</td>
                    <td className="px-3 py-1.5 font-mono font-bold text-white">{f.qty} ks</td>
                    <td className="px-3 py-1.5 text-[11px] text-slate-400">Kusová výroba / objednávka</td>
                    <td className="px-3 py-1.5 text-right font-mono">{f.areaM2} m² / {f.weightKg} kg</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-4 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-[11px] font-mono text-slate-300">
            <span>Závěsy: <strong className="text-white">{cutList.accessories.hangers} ks</strong></span>
            <span>Závitové tyče M8/M10: <strong className="text-white">{cutList.accessories.threadedRodM} m ({cutList.accessories.threadedRodPcs2m} ks á 2 m)</strong></span>
            <span>SPIRO spojky: <strong className="text-white">{cutList.accessories.spiroCouplers} ks</strong></span>
            <span>Těsnicí páska: <strong className="text-white">{cutList.accessories.gasketTapeM} m</strong></span>
          </div>
        </div>
      )}

      {/* Obsah záložky 3: Kontrola skladu */}
      {panelTab === 'stock' && stockCheck && (
        <div className="max-h-72 overflow-auto rounded-2xl border border-slate-800 bg-slate-950">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="sticky top-0 bg-slate-900 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-3 py-2">Požadovaný materiál</th>
                <th className="px-3 py-2">Spárovaná skladová položka</th>
                <th className="px-3 py-2">Potřeba</th>
                <th className="px-3 py-2">Skladem</th>
                <th className="px-3 py-2">Chybí</th>
                <th className="px-3 py-2 text-right">Stav</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {stockCheck.rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-900/60">
                  <td className="px-3 py-1.5 font-semibold text-white">{r.name}</td>
                  <td className="px-3 py-1.5 text-slate-400">
                    {r.matchedItem ? `${r.matchedItem.name}${r.matchedItem.location ? ` (${r.matchedItem.location})` : ''}` : 'Nespárováno ve skladu'}
                  </td>
                  <td className="px-3 py-1.5 font-mono text-white">{r.requiredQty} {r.unit}</td>
                  <td className="px-3 py-1.5 font-mono text-sky-300">{r.availableQty} {r.unit}</td>
                  <td className="px-3 py-1.5 font-mono font-bold text-rose-300">{r.missingQty > 0 ? `${r.missingQty} ${r.unit}` : '0'}</td>
                  <td className="px-3 py-1.5 text-right">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${r.status === 'OK' ? 'bg-emerald-500/20 text-emerald-300' : r.status === 'PARTIAL' ? 'bg-amber-500/20 text-amber-300' : 'bg-rose-500/20 text-rose-300'}`}>
                      {r.status === 'OK' ? 'SKLADEM' : r.status === 'PARTIAL' ? 'ČÁSTEČNĚ' : 'DOOBJEDNAT'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
