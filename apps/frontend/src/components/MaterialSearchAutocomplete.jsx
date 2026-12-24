import { useEffect, useState } from 'react';
import { api } from '../api/client.js';

export default function MaterialSearchAutocomplete({ token, onSelect }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      return undefined;
    }

    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      api
        .request(`/api/materials/search?q=${encodeURIComponent(trimmed)}`, { token })
        .then((data) => {
          if (active) setResults(Array.isArray(data) ? data : []);
        })
        .catch(() => {
          if (active) setResults([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, token]);

  function handlePick(item) {
    setQuery('');
    setResults([]);
    if (onSelect) onSelect(item);
  }

  return (
    <div className="relative">
      <input
        type="text"
        placeholder="Hledat v katalogu materiálů (kód nebo název)..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="field"
      />
      {loading && <p className="mt-1 text-xs text-slate-400">Načítám katalog...</p>}
      {results.length > 0 && (
        <ul className="mt-2 max-h-56 overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950 p-1 shadow-xl">
          {results.map((item) => (
            <li key={item.id || item.code}>
              <button
                type="button"
                onClick={() => handlePick(item)}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm text-slate-200 hover:bg-slate-800"
              >
                <span>
                  <strong className="text-blue-400">{item.code}</strong> — {item.name}
                  {item.unit ? ` (${item.unit})` : ''}
                </span>
                {item.price != null && (
                  <span className="shrink-0 font-semibold text-emerald-400">{item.price} CZK</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
