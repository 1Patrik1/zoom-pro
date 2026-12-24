import { useEffect, useState } from 'react';
import { MapPin, Navigation } from 'lucide-react';
import { api } from '../lib/api.js';

function hasValidCoords(lat, lng) {
  if (lat === null || lat === undefined || lat === '' || lng === null || lng === undefined || lng === '') return false;
  const la = Number(lat);
  const ln = Number(lng);
  return Number.isFinite(la) && Number.isFinite(ln) && la >= -90 && la <= 90 && ln >= -180 && ln <= 180;
}

export function ProjectsScreen({ token }) {
  const [projects, setProjects] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setError('');
    api.request('/api/sync', { token })
      .then((r) => {
        if (!cancelled) setProjects(Array.isArray(r?.projects) ? r.projects : []);
      })
      .catch((e) => {
        if (!cancelled) setError(e?.message || 'Nepodařilo se načíst projekty.');
      });
    return () => { cancelled = true; };
  }, [token]);

  const list = Array.isArray(projects) ? projects : [];

  return (
    <div className="space-y-3">
      <header>
        <h2 className="text-xl font-black">Mé projekty</h2>
        <p className="text-xs text-slate-400">Klikni na projekt pro navigaci.</p>
      </header>

      {error && <p className="rounded-xl bg-rose-500/20 border border-rose-500/40 p-2.5 text-xs text-rose-200">{error}</p>}

      {list.map((p) => {
        const coordsOk = hasValidCoords(p.lat, p.lng);
        return (
          <div key={p.id} className="card">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-base font-black">{p.name}</p>
                <p className="text-xs text-slate-400">{p.address || 'Bez adresy'}</p>
                {p.clientName && <p className="text-xs text-slate-500 mt-1">Klient: {p.clientName}</p>}
              </div>
              <span className="chip">{p.status}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {coordsOk && (
                <a
                  href={`https://maps.google.com/?q=${encodeURIComponent(`${p.lat},${p.lng}`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-ghost text-xs"
                >
                  <Navigation size={14} /> Navigovat
                </a>
              )}
              {p.address && (
                <a href={`geo:0,0?q=${encodeURIComponent(p.address)}`} className="btn-ghost text-xs">
                  <MapPin size={14} /> Adresa
                </a>
              )}
            </div>
          </div>
        );
      })}
      {!list.length && !error && <p className="text-center text-sm text-slate-500 py-6">Žádné projekty.</p>}
    </div>
  );
}
