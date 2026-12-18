import React, { useState } from 'react';
import { api } from '../../api/client.js';

export function FinanceExtrasPanel({ token, projects = [], invoices = [] }) {
  const [projectId, setProjectId] = useState(projects[0]?.id || '');
  const [invoiceId, setInvoiceId] = useState(invoices[0]?.id || '');
  const [margin, setMargin] = useState(null);
  const [portalUrl, setPortalUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadMargin() {
    if (!projectId || !token) return;
    setBusy(true);
    setError('');
    try {
      const data = await api.get(`/api/finance/projects/${projectId}/margin`, token);
      setMargin(data?.margin || null);
    } catch (e) {
      setError(e?.message || 'Nepodařilo se načíst marži.');
    } finally {
      setBusy(false);
    }
  }

  async function createPortalLink() {
    if (!projectId || !token) return;
    setBusy(true);
    setError('');
    try {
      const data = await api.post(`/api/finance/projects/${projectId}/portal-token`, { daysValid: 14 }, token);
      setPortalUrl(data?.portalPath || '');
    } catch (e) {
      setError(e?.message || 'Nepodařilo se vytvořit odkaz na portál.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 rounded-2xl border border-emerald-500/25 bg-slate-900/60 p-4 space-y-4">
      <div>
        <h3 className="text-sm font-black text-emerald-200">Živá marže, ISDOC / Pohoda & Klientský portál</h3>
        <p className="text-xs text-slate-400">Rychlá kontrola ziskovosti zakázky, účetní XML exporty a sdílení stavu s investorem.</p>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="space-y-2">
          <label className="block text-[11px] font-bold text-slate-400">Projekt (marže & klientský portál)</label>
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
          >
            <option value="">— Vyber projekt —</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!projectId || busy}
              onClick={loadMargin}
              className="rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-black text-slate-950 disabled:opacity-50"
            >
              Spočítat živou marži
            </button>
            <button
              type="button"
              disabled={!projectId || busy}
              onClick={createPortalLink}
              className="rounded-xl border border-cyan-500/40 px-3 py-1.5 text-xs font-bold text-cyan-200 disabled:opacity-50"
            >
              Vytvořit odkaz (14 dní)
            </button>
          </div>
          {margin && (
            <div className="rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-slate-200 space-y-1">
              <div><strong>Rozpočet / Fakturace:</strong> {margin.budget} / {margin.invoicedRevenue}</div>
              <div><strong>Náklady (materiál + práce):</strong> {margin.materialCost} + {margin.laborCost} = {margin.totalCost}</div>
              <div><strong>Hrubý zisk:</strong> {margin.grossProfit} &nbsp;|&nbsp; <strong>Marže:</strong> {margin.marginPct}% ({margin.health})</div>
            </div>
          )}
          {portalUrl && (
            <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-2.5 text-xs text-cyan-200 break-all">
              Read-only portál: <a href={portalUrl} target="_blank" rel="noreferrer" className="underline">{portalUrl}</a>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-[11px] font-bold text-slate-400">Export faktury (ISDOC 6.0.2 / Pohoda XML)</label>
          <select
            value={invoiceId}
            onChange={(e) => setInvoiceId(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
          >
            <option value="">— Vyber fakturu —</option>
            {invoices.map((i) => (
              <option key={i.id} value={i.id}>{i.invoiceNumber || i.id}</option>
            ))}
          </select>
          <div className="flex flex-wrap gap-2">
            <a
              href={invoiceId ? `/api/finance/invoices/${invoiceId}/isdoc` : '#'}
              className="rounded-xl border border-emerald-500/40 px-3 py-1.5 text-xs font-bold text-emerald-200"
            >
              Stáhnout ISDOC XML
            </a>
            <a
              href={invoiceId ? `/api/finance/invoices/${invoiceId}/pohoda` : '#'}
              className="rounded-xl border border-amber-500/40 px-3 py-1.5 text-xs font-bold text-amber-200"
            >
              Stáhnout Pohoda XML
            </a>
          </div>
        </div>
      </div>

      {error && <p className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">{error}</p>}
    </div>
  );
}
