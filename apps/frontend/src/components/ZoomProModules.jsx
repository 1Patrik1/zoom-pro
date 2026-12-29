import React, { useState, useEffect, useRef } from 'react';

const API_TOOLS = '/api/tools';
const API_DOCS = '/api/compliance-docs';

function getAuthHeaders(propToken) {
  const token = propToken || localStorage.getItem('token') || localStorage.getItem('zoom_token') || '';
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const diff = new Date(dateStr).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export default function ZoomProModules({ token = "" }) {
  const [tab, setTab] = useState('tools');
  const [tools, setTools] = useState([]);
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState('');

  // Modály
  const [inspectTool, setInspectTool] = useState(null);
  const [assignTool, setAssignTool] = useState(null);
  const [historyTool, setHistoryTool] = useState(null);
  const [showAddTool, setShowAddTool] = useState(false);
  const [showAddDoc, setShowAddDoc] = useState(false);

  // Auto-sync stav
  const [syncUser, setSyncUser] = useState('');
  const [syncProject, setSyncProject] = useState('');

  // Formuláře
  const [newTool, setNewTool] = useState({ name: '', serialNumber: '', category: 'Elektro', assignedUser: '', currentProject: 'Centrální sklad', nextInspection: '' });
  const [assignForm, setAssignForm] = useState({ assignedUser: '', currentProject: 'Centrální sklad' });
  const [inspForm, setInspForm] = useState({ inspectorName: '', location: '', condition: 'OK', notes: '', photoUrl: '', nextInspection: '' });
  const [newDoc, setNewDoc] = useState({ title: '', category: 'OSOBNI', ownerName: '', documentNo: '', issuedAt: '', expiresAt: '', notes: '', fileUrl: '' });

  // Podpisové plátno
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [tRes, dRes] = await Promise.all([
        fetch(API_TOOLS, { headers: getAuthHeaders(token) }),
        fetch(API_DOCS, { headers: getAuthHeaders(token) }),
      ]);
      if (tRes.ok) setTools(await tRes.json());
      if (dRes.ok) setDocs(await dRes.json());
    } catch (e) {
      notify('Chyba načítání dat ze serveru.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) loadAll();
  }, [token]);

  // --- Podpis ---
  const getPos = (e, canvas) => {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return { x: clientX - rect.left, y: clientY - rect.top };
  };
  const startDraw = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawingRef.current = true;
    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    const { x, y } = getPos(e, canvas);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };
  const draw = (e) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    const { x, y } = getPos(e, canvasRef.current);
    ctx.lineTo(x, y);
    ctx.stroke();
  };
  const endDraw = () => { drawingRef.current = false; };
  const clearCanvas = () => {
    const c = canvasRef.current;
    if (c) c.getContext('2d').clearRect(0, 0, c.width, c.height);
  };

  const handleFileBase64 = (file, cb) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => cb(reader.result);
    reader.readAsDataURL(file);
  };

  // --- Akce API ---
  const handleAddTool = async (e) => {
    e.preventDefault();
    const res = await fetch(API_TOOLS, {
      method: 'POST',
      headers: getAuthHeaders(token),
      body: JSON.stringify({ ...newTool, nextInspection: newTool.nextInspection || null }),
    });
    if (res.ok) {
      setShowAddTool(false);
      setNewTool({ name: '', serialNumber: '', category: 'Elektro', assignedUser: '', currentProject: 'Centrální sklad', nextInspection: '' });
      notify('Nářadí přidáno.');
      loadAll();
    }
  };

  const handleAssign = async (e) => {
    e.preventDefault();
    const res = await fetch(`${API_TOOLS}/${assignTool.id}/assign`, {
      method: 'PATCH',
      headers: getAuthHeaders(token),
      body: JSON.stringify(assignForm),
    });
    if (res.ok) {
      setAssignTool(null);
      notify('Předání / lokace uloženo.');
      loadAll();
    }
  };

  const handleAutoSync = async (e) => {
    e.preventDefault();
    if (!syncUser || !syncProject) return;
    const res = await fetch(`${API_TOOLS}/sync-user-project`, {
      method: 'PATCH',
      headers: getAuthHeaders(token),
      body: JSON.stringify({ assignedUser: syncUser, newProject: syncProject }),
    });
    if (res.ok) {
      const data = await res.json();
      notify(`Auto-Sync: Přesunuto ${data.syncedCount} ks nářadí (${syncUser} -> ${syncProject}).`);
      loadAll();
    }
  };

  const handleSaveInspection = async (e) => {
    e.preventDefault();
    const signatureData = canvasRef.current ? canvasRef.current.toDataURL('image/png') : null;
    const res = await fetch(`${API_TOOLS}/${inspectTool.id}/inspections`, {
      method: 'POST',
      headers: getAuthHeaders(token),
      body: JSON.stringify({ ...inspForm, signatureData, nextInspection: inspForm.nextInspection || null }),
    });
    if (res.ok) {
      setInspectTool(null);
      setInspForm({ inspectorName: '', location: '', condition: 'OK', notes: '', photoUrl: '', nextInspection: '' });
      notify('Kontrola zapsána včetně podpisu.');
      loadAll();
    }
  };

  const handleAddDoc = async (e) => {
    e.preventDefault();
    const res = await fetch(API_DOCS, {
      method: 'POST',
      headers: getAuthHeaders(token),
      body: JSON.stringify({ ...newDoc, issuedAt: newDoc.issuedAt || null }),
    });
    if (res.ok) {
      setShowAddDoc(false);
      setNewDoc({ title: '', category: 'OSOBNI', ownerName: '', documentNo: '', issuedAt: '', expiresAt: '', notes: '', fileUrl: '' });
      notify('Dokument uložen.');
      loadAll();
    }
  };

  const handleDeleteDoc = async (id) => {
    if (!window.confirm('Opravdu smazat dokument?')) return;
    const res = await fetch(`${API_DOCS}/${id}`, { method: 'DELETE', headers: getAuthHeaders(token) });
    if (res.ok) {
      notify('Dokument smazán.');
      loadAll();
    }
  };

  const uniqueUsers = [...new Set(tools.map((t) => t.assignedUser).filter(Boolean))];
  const filteredTools = tools.filter((t) =>
    `${t.name} ${t.serialNumber} ${t.assignedUser || ''} ${t.currentProject || ''}`.toLowerCase().includes(search.toLowerCase())
  );
  const filteredDocs = docs.filter((d) =>
    `${d.title} ${d.ownerName} ${d.documentNo || ''} ${d.category}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-6">
      {toast && (
        <div className="fixed top-4 right-4 z-50 bg-sky-600 text-white px-4 py-2 rounded-lg shadow-lg text-sm font-medium">
          {toast}
        </div>
      )}

      {/* Hlavička a přepínač modulů */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Zoom-Pro | Provoz & Compliance</h1>
          <p className="text-sm text-slate-400">Evidence nářadí s Auto-Syncem lokace a hlídání platnosti oprávnění</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setTab('tools')}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${tab === 'tools' ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
          >
            Evidence nářadí ({tools.length})
          </button>
          <button
            onClick={() => setTab('docs')}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${tab === 'docs' ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
          >
            Dokumenty & Oprávnění ({docs.length})
          </button>
        </div>
      </div>

      {/* Vyhledávání + tlačítko přidat */}
      <div className="flex flex-wrap gap-3 mb-6">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Hledat podle názvu, osoby, projektu, S/N..."
          className="flex-1 min-w-[240px] bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-500"
        />
        {tab === 'tools' ? (
          <button onClick={() => setShowAddTool(true)} className="bg-emerald-600 hover:bg-emerald-500 px-4 py-2 rounded-lg text-sm font-semibold">
            + Přidat nářadí
          </button>
        ) : (
          <button onClick={() => setShowAddDoc(true)} className="bg-emerald-600 hover:bg-emerald-500 px-4 py-2 rounded-lg text-sm font-semibold">
            + Přidat dokument
          </button>
        )}
      </div>

      {loading ? (
        <div className="text-slate-400 text-sm">Načítám data...</div>
      ) : tab === 'tools' ? (
        <>
          {/* Panel Auto-Sync */}
          <form onSubmit={handleAutoSync} className="bg-slate-900 border border-slate-800 rounded-xl p-4 mb-6 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[180px]">
              <label className="block text-xs text-slate-400 mb-1">Auto-Sync: Pracovník</label>
              <input
                list="zoom-users-list"
                value={syncUser}
                onChange={(e) => setSyncUser(e.target.value)}
                placeholder="Jméno pracovníka"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm"
              />
              <datalist id="zoom-users-list">
                {uniqueUsers.map((u) => <option key={u} value={u} />)}
              </datalist>
            </div>
            <div className="flex-1 min-w-[180px]">
              <label className="block text-xs text-slate-400 mb-1">Nový projekt / stavba</label>
              <input
                value={syncProject}
                onChange={(e) => setSyncProject(e.target.value)}
                placeholder="Např. Berlín – Hala B"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <button type="submit" className="bg-sky-600 hover:bg-sky-500 px-4 py-2 rounded-lg text-sm font-semibold">
              Přesunout osobu + veškeré její nářadí
            </button>
          </form>

          {/* Seznam nářadí */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredTools.map((t) => (
              <div key={t.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex justify-between items-start gap-2">
                    <h3 className="font-bold text-white">{t.name}</h3>
                    <span className={`text-xs px-2 py-0.5 rounded font-semibold ${t.status === 'OK' ? 'bg-emerald-900/60 text-emerald-300' : 'bg-amber-900/60 text-amber-300'}`}>
                      {t.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">S/N: {t.serialNumber} • {t.category}</p>
                  <div className="mt-3 space-y-1 text-sm">
                    <div><span className="text-slate-400">Zapůjčeno:</span> <span className="text-sky-300 font-medium">{t.assignedUser || 'Na skladě'}</span></div>
                    <div><span className="text-slate-400">Projekt / Místo:</span> <span className="text-slate-200">{t.currentProject}</span></div>
                    {t.nextInspection && (
                      <div><span className="text-slate-400">Příští revize:</span> <span className="text-slate-200">{new Date(t.nextInspection).toLocaleDateString('cs-CZ')}</span></div>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800">
                  <button
                    onClick={() => { setInspectTool(t); setInspForm((f) => ({ ...f, location: t.currentProject })); }}
                    className="flex-1 bg-sky-700 hover:bg-sky-600 text-xs font-semibold py-1.5 px-2 rounded"
                  >
                    Zapsat kontrolu
                  </button>
                  <button
                    onClick={() => { setAssignTool(t); setAssignForm({ assignedUser: t.assignedUser || '', currentProject: t.currentProject || 'Centrální sklad' }); }}
                    className="bg-slate-800 hover:bg-slate-700 text-xs font-semibold py-1.5 px-2 rounded"
                  >
                    Předat / Vrátit
                  </button>
                  <button
                    onClick={() => setHistoryTool(t)}
                    className="bg-slate-800 hover:bg-slate-700 text-xs font-semibold py-1.5 px-2 rounded"
                  >
                    Historie ({t.inspections?.length || 0})
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        /* Seznam dokumentů */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDocs.map((d) => {
            const left = daysUntil(d.expiresAt);
            const badge =
              left < 0
                ? { text: `Propadlé (${Math.abs(left)} d)`, cls: 'bg-red-900/70 text-red-300' }
                : left <= 30
                ? { text: `Končí za ${left} d`, cls: 'bg-amber-900/70 text-amber-300' }
                : { text: `Platné (${left} d)`, cls: 'bg-emerald-900/70 text-emerald-300' };
            return (
              <div key={d.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex justify-between items-start gap-2">
                    <h3 className="font-bold text-white">{d.title}</h3>
                    <span className={`text-xs px-2 py-0.5 rounded font-semibold ${badge.cls}`}>{badge.text}</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{d.category} {d.documentNo ? `• č. ${d.documentNo}` : ''}</p>
                  <div className="mt-3 space-y-1 text-sm">
                    <div><span className="text-slate-400">Držitel / Firma:</span> <span className="text-sky-300 font-medium">{d.ownerName}</span></div>
                    <div><span className="text-slate-400">Platnost do:</span> <span className="text-slate-200">{new Date(d.expiresAt).toLocaleDateString('cs-CZ')}</span></div>
                    {d.notes && <div className="text-xs text-slate-400 pt-1">{d.notes}</div>}
                  </div>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-slate-800">
                  {d.fileUrl ? (
                    <a href={d.fileUrl} target="_blank" rel="noreferrer" className="text-xs text-sky-400 hover:underline">Zobrazit scan</a>
                  ) : (
                    <span className="text-xs text-slate-500">Bez přílohy</span>
                  )}
                  <button onClick={() => handleDeleteDoc(d.id)} className="text-xs text-red-400 hover:text-red-300">Smazat</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODÁL: Přidat nářadí */}
      {showAddTool && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleAddTool} className="bg-slate-900 border border-slate-700 rounded-xl p-5 w-full max-w-md space-y-3">
            <h2 className="text-lg font-bold">Nové nářadí</h2>
            <input required placeholder="Název (např. Hilti TE 6-A36)" value={newTool.name} onChange={(e) => setNewTool({ ...newTool, name: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm" />
            <input required placeholder="Sériové číslo" value={newTool.serialNumber} onChange={(e) => setNewTool({ ...newTool, serialNumber: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm" />
            <input placeholder="Kategorie (Elektro, Aku, Měřící...)" value={newTool.category} onChange={(e) => setNewTool({ ...newTool, category: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm" />
            <input placeholder="Zapůjčeno osobě (nepovinné)" value={newTool.assignedUser} onChange={(e) => setNewTool({ ...newTool, assignedUser: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm" />
            <input placeholder="Projekt / Místo" value={newTool.currentProject} onChange={(e) => setNewTool({ ...newTool, currentProject: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm" />
            <div>
              <label className="text-xs text-slate-400">Příští revize</label>
              <input type="date" value={newTool.nextInspection} onChange={(e) => setNewTool({ ...newTool, nextInspection: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddTool(false)} className="px-3 py-1.5 bg-slate-800 rounded text-sm">Zrušit</button>
              <button type="submit" className="px-4 py-1.5 bg-emerald-600 rounded text-sm font-semibold">Uložit</button>
            </div>
          </form>
        </div>
      )}

      {/* MODÁL: Předat / Vrátit */}
      {assignTool && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleAssign} className="bg-slate-900 border border-slate-700 rounded-xl p-5 w-full max-w-md space-y-3">
            <h2 className="text-lg font-bold">Předat / Vrátit: {assignTool.name}</h2>
            <input placeholder="Osoba (nechte prázdné pro vrácení na sklad)" value={assignForm.assignedUser} onChange={(e) => setAssignForm({ ...assignForm, assignedUser: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm" />
            <input required placeholder="Projekt / Sklad" value={assignForm.currentProject} onChange={(e) => setAssignForm({ ...assignForm, currentProject: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAssignTool(null)} className="px-3 py-1.5 bg-slate-800 rounded text-sm">Zrušit</button>
              <button type="submit" className="px-4 py-1.5 bg-sky-600 rounded text-sm font-semibold">Uložit</button>
            </div>
          </form>
        </div>
      )}

      {/* MODÁL: Zapsat kontrolu (kdo, kde, podpis, foto) */}
      {inspectTool && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50 overflow-y-auto">
          <form onSubmit={handleSaveInspection} className="bg-slate-900 border border-slate-700 rounded-xl p-5 w-full max-w-lg space-y-3">
            <h2 className="text-lg font-bold">Kontrola / Údržba: {inspectTool.name}</h2>
            <input required placeholder="Kdo kontroloval" value={inspForm.inspectorName} onChange={(e) => setInspForm({ ...inspForm, inspectorName: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm" />
            <input required placeholder="Kde (stavba / sklad)" value={inspForm.location} onChange={(e) => setInspForm({ ...inspForm, location: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm" />
            <select value={inspForm.condition} onChange={(e) => setInspForm({ ...inspForm, condition: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm">
              <option value="OK">OK – V pořádku</option>
              <option value="SERVIS">SERVIS – Nutná údržba</option>
              <option value="ZAVADA">ZÁVADA – Mimo provoz</option>
            </select>
            <textarea placeholder="Poznámka k údržbě / závadě" value={inspForm.notes} onChange={(e) => setInspForm({ ...inspForm, notes: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm" rows={2} />
            <div>
              <label className="text-xs text-slate-400">Foto / Scan protokolu</label>
              <input type="file" accept="image/*" onChange={(e) => handleFileBase64(e.target.files?.[0], (url) => setInspForm({ ...inspForm, photoUrl: url }))} className="w-full text-xs text-slate-300 mt-1" />
            </div>
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="text-xs text-slate-400">Podpis (myší nebo prstem)</label>
                <button type="button" onClick={clearCanvas} className="text-xs text-sky-400">Smazat podpis</button>
              </div>
              <canvas
                ref={canvasRef}
                width={420}
                height={120}
                onMouseDown={startDraw}
                onMouseMove={draw}
                onMouseUp={endDraw}
                onMouseLeave={endDraw}
                onTouchStart={startDraw}
                onTouchMove={draw}
                onTouchEnd={endDraw}
                className="w-full bg-slate-950 border border-slate-700 rounded touch-none cursor-crosshair"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setInspectTool(null)} className="px-3 py-1.5 bg-slate-800 rounded text-sm">Zrušit</button>
              <button type="submit" className="px-4 py-1.5 bg-sky-600 rounded text-sm font-semibold">Uložit kontrolu</button>
            </div>
          </form>
        </div>
      )}

      {/* MODÁL: Historie kontrol */}
      {historyTool && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-5 w-full max-w-lg space-y-3">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold">Historie: {historyTool.name}</h2>
              <button onClick={() => setHistoryTool(null)} className="text-slate-400 hover:text-white">✕</button>
            </div>
            <div className="space-y-3 max-h-[60vh] overflow-y-auto">
              {(historyTool.inspections || []).length === 0 ? (
                <p className="text-sm text-slate-400">Zatím žádné záznamy.</p>
              ) : (
                historyTool.inspections.map((i) => (
                  <div key={i.id} className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-sm space-y-1">
                    <div className="flex justify-between">
                      <span className="font-semibold text-white">{i.inspectorName}</span>
                      <span className="text-xs text-slate-400">{new Date(i.inspectedAt).toLocaleString('cs-CZ')}</span>
                    </div>
                    <div className="text-xs text-slate-300">Místo: {i.location} • Stav: {i.condition}</div>
                    {i.notes && <div className="text-xs text-slate-400">{i.notes}</div>}
                    <div className="flex gap-3 pt-2">
                      {i.signatureData && <img src={i.signatureData} alt="Podpis" className="h-12 bg-slate-900 rounded border border-slate-800" />}
                      {i.photoUrl && <img src={i.photoUrl} alt="Foto" className="h-12 rounded border border-slate-800" />}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODÁL: Přidat dokument */}
      {showAddDoc && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleAddDoc} className="bg-slate-900 border border-slate-700 rounded-xl p-5 w-full max-w-md space-y-3">
            <h2 className="text-lg font-bold">Nový dokument / oprávnění</h2>
            <input required placeholder="Název (A1, Freistellung, ŘP, VZV, Svářečák...)" value={newDoc.title} onChange={(e) => setNewDoc({ ...newDoc, title: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm" />
            <select value={newDoc.category} onChange={(e) => setNewDoc({ ...newDoc, category: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm">
              <option value="OSOBNI">Osobní průkaz / zkoušky</option>
              <option value="FIREMNI">Firemní (A1, Freistellung...)</option>
              <option value="BEZPECNOST">BOZP / Horolezecké / Školení</option>
            </select>
            <input required placeholder="Jméno pracovníka nebo firmy" value={newDoc.ownerName} onChange={(e) => setNewDoc({ ...newDoc, ownerName: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm" />
            <input placeholder="Číslo dokladu (nepovinné)" value={newDoc.documentNo} onChange={(e) => setNewDoc({ ...newDoc, documentNo: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm" />
            <div>
              <label className="text-xs text-slate-400">Platnost do (povinné)</label>
              <input required type="date" value={newDoc.expiresAt} onChange={(e) => setNewDoc({ ...newDoc, expiresAt: e.target.value })} className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs text-slate-400">Scan / Foto dokumentu</label>
              <input type="file" accept="image/*,.pdf" onChange={(e) => handleFileBase64(e.target.files?.[0], (url) => setNewDoc({ ...newDoc, fileUrl: url }))} className="w-full text-xs text-slate-300 mt-1" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddDoc(false)} className="px-3 py-1.5 bg-slate-800 rounded text-sm">Zrušit</button>
              <button type="submit" className="px-4 py-1.5 bg-emerald-600 rounded text-sm font-semibold">Uložit</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
