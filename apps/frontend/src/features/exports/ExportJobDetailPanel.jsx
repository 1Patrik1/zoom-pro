import { useState } from 'react';
import { api } from '../../api/client.js';

export function exportStatus(item) {
  return item.fileAvailable ? 'CSV vytvořeno' : 'Bez dostupného souboru';
}

export function ExportJobDetailPanel({ item, token }) {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  if (!item) return <div className="rounded-3xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-500">Vyberte záznam pro detail.</div>;

  async function download() {
    setDownloading(true);
    setError('');
    try {
      const csv = await api.get(`exports/jobs/${encodeURIComponent(item.id)}/download`, token);
      if (typeof csv !== 'string' || !csv.startsWith('name,code,quantity,unit,minQuantity,location,category\r\n')) {
        throw new Error('Server nevrátil skladové CSV.');
      }
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'inventory.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (err) {
      setError(err.message);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border border-slate-800 bg-slate-900 p-6">
      <h3 className="text-xl font-black text-white">{item.fileAvailable ? 'inventory.csv' : `${item.moduleKey} · ${item.format}`}</h3>
      <p className="text-sm text-slate-300">{exportStatus(item)}</p>
      {item.fileAvailable ? (
        <>
          <p className="text-sm text-slate-300">Položky: {item.recordCount} · Velikost: {item.outputSizeBytes} B</p>
          <button type="button" onClick={download} disabled={downloading} className="rounded-2xl bg-blue-600 px-4 py-3 text-sm font-black text-white disabled:opacity-50">
            {downloading ? 'Načítám soubor…' : 'Stáhnout CSV'}
          </button>
          {error && <p role="alert" className="text-sm text-rose-300">Stažení selhalo: {error}</p>}
        </>
      ) : <p className="text-sm text-slate-400">Historický záznam neposkytuje soubor ke stažení. Nepředstavuje běžící úlohu.</p>}
    </section>
  );
}
