import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client.js';
import { ExportJobDetailPanel, exportStatus } from './ExportJobDetailPanel.jsx';

export function ExportsPage({ token }) {
  const [profiles, setProfiles] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [selectedJobId, setSelectedJobId] = useState('');

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const [profilesResult, jobsResult] = await Promise.all([
        api.get('exports/profiles', token),
        api.get('exports/jobs', token)
      ]);
      setProfiles(Array.isArray(profilesResult) ? profilesResult : []);
      const rows = Array.isArray(jobsResult) ? jobsResult : [];
      setJobs(rows);
      setSelectedJobId((current) => {
        if (rows.some((job) => job.id === current)) return current;
        return rows[0]?.id || '';
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const selectedJob = useMemo(() => jobs.find((job) => job.id === selectedJobId) || null, [jobs, selectedJobId]);
  const stats = useMemo(() => ({
    totalJobs: jobs.length,
    available: jobs.filter((job) => job.fileAvailable).length,
    withoutFile: jobs.filter((job) => !job.fileAvailable).length
  }), [jobs]);

  async function handleCreateJob(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    setSubmitting(true);
    try {
      const created = await api.post('exports/jobs', token, { moduleKey: 'inventory', format: 'CSV' });
      if (!created.fileAvailable) throw new Error('CSV soubor není dostupný.');
      setMessage(`CSV bylo vytvořeno. Počet položek: ${created.recordCount}.`);
      setJobs((current) => [created, ...current].slice(0, 100));
      setSelectedJobId(created.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="grid gap-4 md:grid-cols-3">
        <StatCard title="Export joby" value={stats.totalJobs} tone="text-white" />
        <StatCard title="CSV k dispozici" value={stats.available} tone="text-emerald-400" />
        <StatCard title="Bez dostupného souboru" value={stats.withoutFile} tone="text-amber-400" />
      </section>

      <section className="grid gap-6 2xl:grid-cols-[420px_minmax(0,1fr)_420px]">
        <div className="space-y-6">
          <form onSubmit={handleCreateJob} className="space-y-3 rounded-3xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="text-lg font-black text-blue-400">Export skladu do CSV</h2>
            <p className="text-sm text-slate-400">Vytvoří CSV aktuálního skladu vaší firmy, bez filtrů, cen, dodavatelů a podpisu. Limit je 1 000 položek a 2 MiB; větší export se nevytvoří.</p>
            {message && <div className="rounded-2xl border border-emerald-900 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-300">{message}</div>}
            {error && <div className="rounded-2xl border border-rose-900 bg-rose-950/40 px-4 py-3 text-sm text-rose-300">{error}</div>}
            <button disabled={submitting} className="w-full rounded-2xl bg-blue-600 px-4 py-3 text-sm font-black uppercase text-white disabled:opacity-50">{submitting ? 'Vytvářím CSV…' : 'Vytvořit CSV'}</button>
          </form>

          <div className="rounded-3xl border border-slate-800 bg-slate-900 p-5">
            <h3 className="mb-4 text-sm font-black uppercase tracking-widest text-emerald-400">Export profily</h3>
            <p className="mb-3 text-sm text-slate-500">Pouze přehled; CSV export profily nepoužívá.</p>
            <div className="space-y-3">
              {profiles?.map((profile) => (
                <div key={profile.id} className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
                  <p className="font-black text-white">{profile.name}</p>
                  <p className="text-xs text-slate-500">{profile.moduleKey} • {profile.format}</p>
                </div>
              ))}
              {!profiles.length && <p className="text-sm text-slate-500">Zatím nejsou seeded export profily.</p>}
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-800 bg-slate-900 p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-black text-amber-400">Historie exportů</h3>
              <p className="text-sm text-slate-400">Posledních 100 záznamů. Stáhnout lze jen skutečně vytvořené CSV.</p>
            </div>
            <button onClick={loadData} className="rounded-2xl border border-slate-700 px-4 py-2 text-sm font-bold text-slate-300">Obnovit</button>
          </div>
          {loading && <div className="mb-4 rounded-2xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-slate-400">Načítám exporty...</div>}
          <div className="space-y-3">
            {jobs?.map((job) => (
              <div key={job.id} onClick={() => setSelectedJobId(job.id)} className={`cursor-pointer rounded-2xl border p-4 ${selectedJobId === job.id ? 'border-blue-700 bg-blue-950/20' : 'border-slate-800 bg-slate-950'}`}>
                <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                  <div>
                    <p className="font-black text-white">{job.moduleKey}</p>
                    <p className="text-xs text-slate-500">Format: {job.format}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-black text-blue-400">{exportStatus(job)}</p>
                    <p className="text-xs text-slate-500">{job.startedAt ? new Date(job.startedAt).toLocaleString() : '-'}</p>
                  </div>
                </div>
              </div>
            ))}
            {!loading && !jobs.length && <div className="rounded-2xl border border-slate-800 bg-slate-950 px-4 py-6 text-sm text-slate-500">Zatím nebyl založen žádný export job.</div>}
          </div>
        </div>

        <ExportJobDetailPanel key={selectedJob?.id || ''} item={selectedJob} token={token} />
      </section>
    </div>
  );
}

function StatCard({ title, value, tone }) {
  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900 p-5">
      <p className="text-xs font-black uppercase tracking-widest text-slate-500">{title}</p>
      <p className={`mt-3 text-2xl font-black ${tone}`}>{value}</p>
    </div>
  );
}
