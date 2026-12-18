import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Layers, Send, Trash2, Wind, Droplets, Flame, CheckCircle2 } from 'lucide-react';
import { api } from '../../api/client.js';

function formatMoney(value) {
  return `${Math.round(Number(value || 0)).toLocaleString('cs-CZ')} Kč`;
}

export function BomPanel({ db, token, selectedProjectId = '', onSelectProject, onReload, onNavigateTab }) {
  const [filterMedium, setFilterMedium] = useState('ALL');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const projects = db?.projects || [];
  const components = db?.components || [];
  const consumables = db?.consumables || {};
  const costPerSqMeter = Number(db?.company?.costPerSqMeter || 450);
  const sellPerSqMeter = Number(db?.company?.sellPerSqMeter || 980);

  const filteredComponents = useMemo(() => {
    return components.filter((c) => {
      const matchProj = !selectedProjectId || c.projectId === selectedProjectId;
      const rawMedium = String(c.medium || (c.type?.startsWith('Voda') ? 'water' : c.type?.startsWith('Topení') ? 'heating' : 'vzt')).toLowerCase();
      const matchMedium = filterMedium === 'ALL' || rawMedium === filterMedium;
      return matchProj && matchMedium;
    });
  }, [components, selectedProjectId, filterMedium]);

  const totals = useMemo(() => {
    let area = 0;
    let weight = 0;
    let cost = 0;
    let sell = 0;
    let screws = 0;
    let tape = 0;
    let rivets = 0;
    let sealant = 0;

    for (const c of filteredComponents) {
      const a = Number(c.surfaceArea || 0);
      const w = Number(c.weight || 0);
      area += a;
      weight += w;
      cost += Number(c.costPrice || a * costPerSqMeter);
      sell += Number(c.sellPrice || a * sellPerSqMeter);
      screws += Number(c.estimatedScrews || Math.max(8, Math.ceil(a * 6)));
      tape += Number(c.estimatedTapeM || Number((a * 1.4).toFixed(1)));
      rivets += Number(c.estimatedRivets || Math.max(4, Math.ceil(a * 5)));
      sealant += Number(c.estimatedSealantKg || Number((a * 0.12).toFixed(2)));
    }

    return {
      count: filteredComponents.length,
      area: Number(area.toFixed(2)),
      weight: Number(weight.toFixed(1)),
      cost: Math.round(cost),
      sell: Math.round(sell),
      margin: Math.round(sell - cost),
      screws: Math.round(screws || Number(consumables.totalScrews || 0)),
      tape: Number((tape || Number(consumables.totalTapeMeters || 0)).toFixed(1)),
      rivets: Math.round(rivets || Number(consumables.totalRivets || 0)),
      sealant: Number((sealant || Number(consumables.totalSealant || 0)).toFixed(2))
    };
  }, [filteredComponents, costPerSqMeter, sellPerSqMeter, consumables]);

  function handleExportCsv() {
    if (!filteredComponents.length) return;
    const headers = [
      'ID', 'Stavba', 'Médium', 'Typ', 'SKU', 'Rozměr (mm)', 'Délka (mm)',
      'Plocha (m2)', 'Hmotnost (kg)', 'Náklad (Kč)', 'Prodej (Kč)', 'Poznámka'
    ];
    const rows = filteredComponents.map((c) => {
      const proj = projects.find((p) => p.id === c.projectId);
      const isRound = c.shape === 'round' || /kruhov|round|Ø/i.test(String(c.type));
      const dim = isRound ? `Ø${c.width || 0}` : `${c.width || 0}×${c.height || 0}`;
      const a = Number(c.surfaceArea || 0);
      return [
        c.id,
        proj?.name || c.projectName || '—',
        (c.medium || 'vzt').toUpperCase(),
        c.type,
        c.sku || '',
        dim,
        c.length || 0,
        a,
        c.weight || 0,
        Math.round(Number(c.costPrice || a * costPerSqMeter)),
        Math.round(Number(c.sellPrice || a * sellPerSqMeter)),
        `"${String(c.note || '').replace(/"/g, '""')}"`
      ].join(';');
    });
    const csv = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kusovnik-vzt-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleDelete(id) {
    if (!token) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api.request(`/api/vzt/${id}`, { method: 'DELETE', token });
      setMessage('Položka kusovníku byla odstraněna.');
      if (onReload) await onReload({ full: true });
    } catch (err) {
      setError(err.message || 'Smazání položky selhalo.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConvertToRfq() {
    if (!token || !filteredComponents.length) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await api.post('vzt/bom-to-rfq', token, {
        projectId: selectedProjectId || null,
        componentIds: filteredComponents.map((c) => c.id),
        note: `Kusovník TZB (${filteredComponents.length} prvků, ${totals.area} m²)`
      });
      setMessage(`Poptávka (RFQ ${res.rfq?.id?.slice(0, 8)}) byla vytvořena v modulu Distribuce (${res.lineCount} katalogových položek).`);
      if (onReload) await onReload({ full: true });
    } catch (err) {
      setError(err.message || 'Převod kusovníku na RFQ selhal.');
    } finally {
      setBusy(false);
    }
  }


  async function handleCreateProductionOrder() {
    if (!filteredComponents.length || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const payload = {
        projectId: selectedProjectId || null,
        source: '3D_BOM_PWA',
        note: '1-Click výrobní zakázka z BOM',
        items: filteredComponents.map((c) => ({
          name: c.name || c.type || 'VZT díl',
          sku: c.sku || '',
          discipline: c.medium || 'vzt',
          shape: c.shape || 'round',
          qty: Number(c.qty || c.quantity || 1),
          surfaceArea: Number(c.surfaceArea || 0),
          weight: Number(c.weight || 0)
        }))
      };
      const data = await api.post('/api/vzt/production-order', payload, token);
      const po = data?.productionOrder || {};
      const resv = po.reservation || {};
      setMessage(`Zakázka ${po.orderNumber || ''} (${po.status || 'OK'}) — rezervováno: ${resv.reservedCount || 0}, chybí skladem: ${resv.shortageCount || 0}.`);
      if (onReload) await onReload();
    } catch (err) {
      setError(err?.message || 'Nepodařilo se odeslat výrobní zakázku.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/25 bg-cyan-950/20 p-3">
        <div className="text-xs">
          <p className="font-bold text-cyan-200">Výroba & rezervace skladu z BOM</p>
          <p className="text-slate-400">Odešle {totals.count} položek ({totals.area} m², {totals.weight} kg) a ověří sklad.</p>
        </div>
        <button
          type="button"
          disabled={busy || !filteredComponents.length}
          onClick={handleCreateProductionOrder}
          className="rounded-xl bg-cyan-500 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
        >
          {busy ? 'Odesílám...' : '1-Click Výrobní zakázka & sklad'}
        </button>
      </div>
      {message && <p className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">{message}</p>}
      {error && <p className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">{error}</p>}

      {/* KPI souhrn */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-3xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs font-black uppercase tracking-widest text-slate-500">Počet prvků</p>
          <p className="mt-2 text-2xl font-black text-white">{totals.count} ks</p>
          <p className="mt-1 text-xs text-slate-500">Ve vybraném filtru</p>
        </div>
        <div className="rounded-3xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs font-black uppercase tracking-widest text-slate-500">Celková plocha</p>
          <p className="mt-2 text-2xl font-black text-cyan-400">{totals.area} m²</p>
          <p className="mt-1 text-xs text-slate-500">Rozvinutý plech vč. rezervy</p>
        </div>
        <div className="rounded-3xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs font-black uppercase tracking-widest text-slate-500">Celková hmotnost</p>
          <p className="mt-2 text-2xl font-black text-slate-200">{totals.weight} kg</p>
          <p className="mt-1 text-xs text-slate-500">Pozinkovaný plech</p>
        </div>
        <div className="rounded-3xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs font-black uppercase tracking-widest text-slate-500">Výrobní náklad</p>
          <p className="mt-2 text-2xl font-black text-amber-400">{formatMoney(totals.cost)}</p>
          <p className="mt-1 text-xs text-slate-500">Sazba {costPerSqMeter} Kč/m²</p>
        </div>
        <div className="rounded-3xl border border-emerald-800/60 bg-emerald-950/20 p-5">
          <p className="text-xs font-black uppercase tracking-widest text-emerald-400">Prodejní cena & Marže</p>
          <p className="mt-2 text-2xl font-black text-emerald-300">{formatMoney(totals.sell)}</p>
          <p className="mt-1 text-xs font-bold text-emerald-400">Marže: +{formatMoney(totals.margin)}</p>
        </div>
      </div>

      {/* Bilance spotřebního materiálu */}
      <div className="rounded-3xl border border-slate-800 bg-slate-900 p-5">
        <div className="mb-3 flex items-center gap-2 text-sm font-black uppercase tracking-wider text-cyan-400">
          <Layers className="h-4 w-4" />
          <span>Automatická bilance spojovacího a těsnicího materiálu</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
            <p className="text-xs text-slate-400">Šrouby + matice M8</p>
            <p className="mt-1 text-xl font-black text-white">{totals.screws} ks</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
            <p className="text-xs text-slate-400">Těsnicí páska přírub</p>
            <p className="mt-1 text-xl font-black text-white">{totals.tape} m</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
            <p className="text-xs text-slate-400">Trhací nýty / texy</p>
            <p className="mt-1 text-xl font-black text-white">{totals.rivets} ks</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
            <p className="text-xs text-slate-400">Tmel na příruby</p>
            <p className="mt-1 text-xl font-black text-white">{totals.sealant} kg</p>
          </div>
        </div>
      </div>

      {/* Ovládací lišta + tabulka */}
      <div className="rounded-3xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-blue-400" />
            <h3 className="text-lg font-black text-white">Položkový kusovník (BOM) a napojení na Distribuci</h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-2xl border border-slate-800 bg-slate-950 p-1 text-xs font-bold">
              <button type="button" onClick={() => setFilterMedium('ALL')} className={`rounded-xl px-3 py-1.5 ${filterMedium === 'ALL' ? 'bg-blue-600 text-white' : 'text-slate-400'}`}>Vše</button>
              <button type="button" onClick={() => setFilterMedium('vzt')} className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 ${filterMedium === 'vzt' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}><Wind className="h-3.5 w-3.5" /> VZT</button>
              <button type="button" onClick={() => setFilterMedium('heating')} className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 ${filterMedium === 'heating' ? 'bg-rose-600 text-white' : 'text-slate-400'}`}><Flame className="h-3.5 w-3.5" /> Topení</button>
              <button type="button" onClick={() => setFilterMedium('water')} className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 ${filterMedium === 'water' ? 'bg-sky-600 text-white' : 'text-slate-400'}`}><Droplets className="h-3.5 w-3.5" /> Voda</button>
            </div>

            <select
              value={selectedProjectId}
              onChange={(e) => onSelectProject && onSelectProject(e.target.value)}
              className="rounded-2xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-white"
            >
              <option value="">Všechny projekty</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.code ? `${p.code} — ` : ''}{p.name}</option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!filteredComponents.length}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-black text-slate-200 disabled:opacity-50"
            >
              <Download className="h-4 w-4" /> Export CSV
            </button>

            <button
              type="button"
              onClick={handleConvertToRfq}
              disabled={busy || !filteredComponents.length}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-600 px-4 py-2 text-xs font-black text-white shadow disabled:opacity-50"
            >
              <Send className="h-4 w-4" /> Poptat v Distribuci (RFQ)
            </button>
          </div>
        </div>

        {message && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-800 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-300">
            <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4" /> {message}</span>
            {onNavigateTab && (
              <button type="button" onClick={() => onNavigateTab('distribuce')} className="rounded-xl bg-emerald-600 px-3 py-1 text-xs font-black text-white">
                Otevřít Distribuci →
              </button>
            )}
          </div>
        )}
        {error && <div className="mb-4 rounded-2xl border border-rose-800 bg-rose-950/30 px-4 py-3 text-sm text-rose-300">{error}</div>}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="border-b border-slate-800 bg-slate-950/70 uppercase text-slate-400">
              <tr>
                <th className="p-3">Projekt</th>
                <th className="p-3">Prvek & Médium</th>
                <th className="p-3">Dimenze</th>
                <th className="p-3">Délka / Osa</th>
                <th className="p-3 text-right">Plocha</th>
                <th className="p-3 text-right">Hmotnost</th>
                <th className="p-3 text-right">Náklad</th>
                <th className="p-3 text-right">Prodej</th>
                <th className="p-3">Poznámka</th>
                <th className="p-3 text-right">Akce</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredComponents.map((comp) => {
                const proj = projects.find((p) => p.id === comp.projectId);
                const isRound = comp.shape === 'round' || /kruhov|round|Ø/i.test(String(comp.type));
                const dim = isRound ? `Ø ${comp.width || 0} mm` : `${comp.width || 0} × ${comp.height || 0} mm`;
                const a = Number(comp.surfaceArea || 0);
                const itemCost = Number(comp.costPrice || a * costPerSqMeter);
                const itemSell = Number(comp.sellPrice || a * sellPerSqMeter);
                return (
                  <tr key={comp.id} className="hover:bg-slate-800/40">
                    <td className="p-3 font-bold text-blue-300">{proj?.name || comp.projectName || 'Obecný'}</td>
                    <td className="p-3">
                      <div className="font-bold text-white">{comp.type}</div>
                      {comp.sku && <div className="text-[10px] font-mono text-slate-500">{comp.sku}</div>}
                    </td>
                    <td className="p-3 font-mono font-bold text-cyan-300">{dim}</td>
                    <td className="p-3 font-mono">
                      <div>L: {comp.length || 0} mm</div>
                      {comp.offset ? <div className="text-[10px] text-amber-400">osa: {comp.offset} mm</div> : null}
                    </td>
                    <td className="p-3 text-right font-mono font-bold text-white">{a} m²</td>
                    <td className="p-3 text-right font-mono">{comp.weight ?? 0} kg</td>
                    <td className="p-3 text-right font-mono text-amber-300">{formatMoney(itemCost)}</td>
                    <td className="p-3 text-right font-mono font-bold text-emerald-400">{formatMoney(itemSell)}</td>
                    <td className="p-3 max-w-[220px] truncate text-slate-400" title={comp.note || ''}>{comp.note || '—'}</td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(comp.id)}
                        className="rounded-xl p-1.5 text-slate-400 hover:bg-rose-950/60 hover:text-rose-300"
                        title="Smazat z kusovníku"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!filteredComponents.length && (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-sm text-slate-500">
                    Kusovník je pro zvolený filtr prázdný. Přidej tvarovku z kalkulačky nebo přenes měření z AI AutoDetect.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
