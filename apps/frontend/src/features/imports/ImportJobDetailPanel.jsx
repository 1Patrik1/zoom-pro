import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';

export function isInventoryValidation(item) {
  return item?.auditReason === 'inventory_csv_validation_v1';
}

export function importStatus(item) {
  if (!isInventoryValidation(item)) return 'Starší záznam · neověřeno';
  return item.status === 'COMPLETED' ? 'Validace bez chyb' : 'Validace s chybami';
}

export function ImportJobDetailPanel({ item, token }) {
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const jobId = isInventoryValidation(item) ? item.id : null;
  const immediateRows = item?.rowResults;

  useEffect(() => {
    if (!jobId || immediateRows) return;
    let active = true;
    setReport(null);
    setError('');
    api.get(`imports/jobs/${encodeURIComponent(jobId)}/rows`, token).then(
      (rows) => { if (active) setReport(rows); },
      (err) => { if (active) setError(err.message); }
    );
    return () => { active = false; };
  }, [jobId, token, immediateRows]);

  if (!item) return <div className="rounded-3xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-500">Vyberte záznam pro detail.</div>;
  const rows = immediateRows ?? report;
  return (
    <section className="space-y-4 rounded-3xl border border-slate-800 bg-slate-900 p-6">
      <h3 className="break-all text-xl font-black text-white">{item.sourceFileName}</h3>
      <p className="text-sm text-slate-300">{importStatus(item)}</p>
      {jobId ? (
        <>
          <p className="text-sm text-slate-300">Celkem: {item.totalRows} · Platné: {item.successRows} · Chybné: {item.errorRows}. Sklad se nezměnil.</p>
          {error && <p role="alert" className="text-sm text-rose-300">Výsledky nelze načíst: {error}</p>}
          {!rows && !error && <p className="text-sm text-slate-400">Načítám výsledky…</p>}
          {rows && <div className="max-h-96 overflow-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead><tr><th scope="col">Řádek CSV</th><th scope="col">Výsledek</th></tr></thead>
              <tbody>{rows.map((row) => (
                <tr className="border-t border-slate-800" key={row.rowNumber}>
                  <td className="py-2 pr-3 align-top">{row.rowNumber}</td>
                  <td className={row.status === 'VALID' ? 'py-2 text-emerald-300' : 'py-2 text-rose-300'}>
                    {row.status === 'VALID' ? 'Platný' : row.messages.join(' ')}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>}
        </>
      ) : <p className="text-sm text-slate-400">Tento historický záznam nedokládá provedení validace. Nový běh z něj nelze spustit.</p>}
    </section>
  );
}
