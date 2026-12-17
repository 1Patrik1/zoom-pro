import { useCallback, useEffect, useState } from 'react';
import { FileText, FolderUp, RefreshCw, Download, Eye, Box, X, CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api.js';

const PLAN_DISCIPLINES = ["VZT","ELEKTRO","VODA","TOPENI","STAVEBNI","SITUACE","OTHER"];
const PLAN_FORMATS = ["IMAGE","PDF","DXF","DWG"];
const DOCUMENT_TYPES = ["INVOICE","PROFORMA_INVOICE","CREDIT_NOTE","ATTENDANCE_STATEMENT","ATTENDANCE_CLOSURE","DAILY_LOG_ENTRY","DAILY_LOG_REPORT","PROJECT_ASSIGNMENT","PROJECT_HANDOVER_PROTOCOL","CHANGE_PROTOCOL","INVENTORY_ISSUE_NOTE","INVENTORY_RECEIPT_NOTE","INVENTORY_AUDIT_PROTOCOL","VZT_CALCULATION_SHEET","VZT_PRODUCTION_SHEET","PRICE_OFFER","SERVICE_REPORT","LICENSE_AGREEMENT","USER_APPROVAL","SIGNATURE_AUTHORIZATION","PAYMENT_REMINDER","PAYMENT_CONFIRMATION"];
const MAX_UPLOAD_BYTES = 3_500_000;

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Soubor se nepodařilo načíst.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('IFC soubor se nepodařilo přečíst.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsText(file);
  });
}

function guessPlanFormat(fileName = '') {
  const ext = fileName.split('.').pop()?.toUpperCase() || '';
  if (PLAN_FORMATS.includes(ext)) return ext;
  if (['PNG', 'JPG', 'JPEG', 'WEBP'].includes(ext)) {
    return PLAN_FORMATS.find((f) => ['IMAGE', 'PNG', 'JPG', 'IMG'].includes(f)) || PLAN_FORMATS[0];
  }
  return PLAN_FORMATS.includes('OTHER') ? 'OTHER' : PLAN_FORMATS[0];
}

function parseBasicIfcElements(text) {
  const lines = String(text || '').split(/\r?\n/);
  const elements = [];
  for (const line of lines) {
    const m = line.match(/^#(\d+)\s*=\s*(IFC(?:DUCT|PIPE|FLOW|AIR|FITTING|VALVE|BUILDING|WALL|SLAB)[A-Z0-9_]*)\s*\((.*)\);/i);
    if (!m) continue;
    const nameMatch = m[3].match(/'([^']{2,80})'/);
    elements.push({
      guid: `IFC-${m[1]}`,
      ifcType: m[2],
      discipline: /DUCT|AIR/i.test(m[2]) ? 'VZT' : /PIPE|FLOW|VALVE/i.test(m[2]) ? 'VODA' : 'STAVBA',
      name: nameMatch ? nameMatch[1] : `${m[2]} #${m[1]}`
    });
    if (elements.length >= 250) break;
  }
  return elements;
}

export function FilesScreen({ token }) {
  const [tab, setTab] = useState('plans'); // plans | docs | ifc
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [plans, setPlans] = useState([]);
  const [docs, setDocs] = useState([]);
  const [ifcModels, setIfcModels] = useState([]);

  const [title, setTitle] = useState('');
  const [discipline, setDiscipline] = useState(PLAN_DISCIPLINES[0] || 'VZT');
  const [docType, setDocType] = useState(DOCUMENT_TYPES[0] || 'PROTOCOL');
  const [note, setNote] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [preview, setPreview] = useState(null);

  const loadProjects = useCallback(async () => {
    try {
      const r = await api.request('/api/sync', { token });
      const list = Array.isArray(r?.projects) ? r.projects : [];
      setProjects(list);
      setProjectId((prev) => prev || list[0]?.id || '');
    } catch {}
  }, [token]);

  const loadCurrent = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      if (tab === 'plans') {
        const q = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
        const r = await api.request(`/api/plans${q}`, { token });
        setPlans(Array.isArray(r) ? r : Array.isArray(r?.plans) ? r.plans : Array.isArray(r?.items) ? r.items : []);
      } else if (tab === 'docs') {
        const r = await api.request('/api/documents', { token });
        setDocs(Array.isArray(r) ? r : Array.isArray(r?.documents) ? r.documents : Array.isArray(r?.items) ? r.items : []);
      } else if (tab === 'ifc') {
        if (!projectId) { setIfcModels([]); return; }
        const r = await api.request(`/api/ifc/models?projectId=${encodeURIComponent(projectId)}`, { token });
        setIfcModels(Array.isArray(r?.models) ? r.models : []);
      }
    } catch (e) {
      setErr(e?.message || 'Nepodařilo se načíst seznam souborů.');
    } finally {
      setLoading(false);
    }
  }, [tab, projectId, token]);

  useEffect(() => { loadProjects(); }, [loadProjects]);
  useEffect(() => { loadCurrent(); }, [loadCurrent]);

  const onFilePick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      setErr(`Soubor "${file.name}" je moc velký (${(file.size / 1024 / 1024).toFixed(1)} MB). Limit pro mobilní nahrání je 3.5 MB.`);
      e.target.value = '';
      return;
    }
    setErr('');
    setSelectedFile(file);
    if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, ''));
    e.target.value = '';
  };

  const upload = async (e) => {
    e.preventDefault();
    if (!selectedFile) { setErr('Vyber soubor z telefonu.'); return; }
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      if (tab === 'plans') {
        if (!projectId) throw new Error('Vyber projekt, ke kterému výkres patří.');
        const fileUrl = await readFileAsDataUrl(selectedFile);
        await api.request('/api/plans', {
          method: 'POST',
          token,
          body: {
            projectId,
            title: title.trim() || selectedFile.name,
            discipline,
            format: guessPlanFormat(selectedFile.name),
            fileUrl,
            fileName: selectedFile.name,
            fileSizeBytes: selectedFile.size,
            note: note.trim()
          }
        });
        setMsg(`Výkres "${selectedFile.name}" byl úspěšně nahrán.`);
      } else if (tab === 'docs') {
        const fileDataUrl = await readFileAsDataUrl(selectedFile);
        await api.request('/api/documents', {
          method: 'POST',
          token,
          body: {
            documentType: docType,
            title: title.trim() || selectedFile.name,
            dataJson: {
              projectId: projectId || null,
              fileName: selectedFile.name,
              mimeType: selectedFile.type || 'application/octet-stream',
              fileSizeBytes: selectedFile.size,
              note: note.trim(),
              fileDataUrl
            }
          }
        });
        setMsg(`Dokument "${selectedFile.name}" byl uložen.`);
      } else if (tab === 'ifc') {
        if (!projectId) throw new Error('Vyber projekt pro IFC model.');
        const rawText = await readFileAsText(selectedFile);
        const elements = parseBasicIfcElements(rawText);
        await api.request('/api/ifc/models', {
          method: 'POST',
          token,
          body: {
            projectId,
            name: title.trim() || selectedFile.name,
            fileName: selectedFile.name,
            elements
          }
        });
        setMsg(`IFC model "${selectedFile.name}" nahrán (${elements.length} prvků).`);
      }
      setSelectedFile(null);
      setTitle('');
      setNote('');
      await loadCurrent();
    } catch (e2) {
      setErr(e2?.message || 'Nahrání souboru selhalo.');
    } finally {
      setBusy(false);
    }
  };

  const openFile = (url, name) => {
    if (!url) return;
    if (url.startsWith('data:image/') || /\.(png|jpg|jpeg|webp)$/i.test(name || '')) {
      setPreview({ url, name, kind: 'image' });
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = name || 'soubor';
      a.target = '_blank';
      a.rel = 'noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  };

  return (
    <div className="space-y-3 pb-24">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-black flex items-center gap-2"><FileText size={20} className="text-sky-400" /> Soubory & Výkresy</h2>
          <p className="text-xs text-slate-400">Nahrávání PDF, fotek, dokumentů a IFC z mobilu.</p>
        </div>
        <button type="button" onClick={loadCurrent} className="btn-ghost text-xs"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /></button>
      </header>

      <div className="grid grid-cols-3 gap-1.5">
        {[
          { id: 'plans', label: 'Výkresy' },
          { id: 'docs', label: 'Dokumenty' },
          { id: 'ifc', label: 'IFC / BIM' }
        ].map((t) => (
          <button key={t.id} type="button" onClick={() => { setTab(t.id); setSelectedFile(null); setErr(''); setMsg(''); }}
            className={`rounded-xl py-2 text-xs font-black ${tab === t.id ? 'bg-sky-600 text-white' : 'bg-slate-900 text-slate-400 border border-white/10'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {projects.length > 0 && (
        <select value={projectId} onChange={(e) => setProjectId(e.target.value)}
          className="w-full rounded-xl bg-slate-900 border border-white/10 p-3 text-sm font-bold text-white">
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}

      {msg && <div className="rounded-xl bg-emerald-500/20 border border-emerald-500/40 p-3 text-xs text-emerald-200 flex items-center gap-2"><CheckCircle2 size={14} /> {msg}</div>}
      {err && <div className="rounded-xl bg-rose-500/20 border border-rose-500/40 p-3 text-xs text-rose-200">{err}</div>}

      <form onSubmit={upload} className="card space-y-2.5">
        <p className="text-xs font-black uppercase tracking-wider text-sky-400">Nahrát soubor z telefonu</p>
        <label className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-sky-500/50 bg-slate-950/70 p-4 text-xs font-bold text-sky-300 cursor-pointer active:scale-[0.99]">
          <FolderUp size={18} />
          <span className="truncate">{selectedFile ? `${selectedFile.name} (${(selectedFile.size / 1024).toFixed(0)} KB)` : 'Vybrat soubor (PDF, foto, DXF, IFC, DOCX…)'}</span>
          <input
            type="file"
            accept={tab === 'ifc' ? '.ifc,.txt' : '.pdf,.png,.jpg,.jpeg,.webp,.dwg,.dxf,.ifc,.csv,.xlsx,.doc,.docx'}
            onChange={onFilePick}
            className="hidden"
          />
        </label>

        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Název souboru / výkresu"
          className="w-full rounded-xl bg-slate-950 border border-white/10 p-2.5 text-sm text-white" />

        {tab === 'plans' && (
          <select value={discipline} onChange={(e) => setDiscipline(e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-white/10 p-2.5 text-sm text-white">
            {PLAN_DISCIPLINES.map((d) => <option key={d} value={d}>Profese: {d}</option>)}
          </select>
        )}

        {tab === 'docs' && (
          <select value={docType} onChange={(e) => setDocType(e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-white/10 p-2.5 text-sm text-white">
            {DOCUMENT_TYPES.map((d) => <option key={d} value={d}>Typ: {d}</option>)}
          </select>
        )}

        {tab !== 'ifc' && (
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Poznámka (volitelné)"
            className="w-full rounded-xl bg-slate-950 border border-white/10 p-2.5 text-sm text-white" />
        )}

        <button type="submit" disabled={busy || !selectedFile} className="btn-primary w-full text-xs disabled:opacity-50">
          <FolderUp size={15} /> {busy ? 'Nahrávám…' : 'Nahrát na server'}
        </button>
      </form>

      <div className="space-y-2">
        {loading && <div className="card text-xs text-slate-400">Načítám soubory…</div>}

        {!loading && tab === 'plans' && (
          plans.length === 0 ? <div className="card text-xs text-slate-400">Pro tento projekt zatím nejsou nahrané výkresy.</div> :
          plans.map((p) => {
            const url = p.fileUrl || p.latestVersion?.fileUrl;
            const fname = p.fileName || p.latestVersion?.fileName || p.title;
            return (
              <div key={p.id} className="card flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-black truncate">{p.title || fname}</p>
                  <p className="text-[11px] text-slate-400">{p.discipline || 'VZT'} · {p.format || 'SOUBOR'}</p>
                </div>
                {url && (
                  <button type="button" onClick={() => openFile(url, fname)} className="btn-ghost text-xs shrink-0">
                    {url.startsWith('data:image/') ? <Eye size={14} /> : <Download size={14} />} Otevřít
                  </button>
                )}
              </div>
            );
          })
        )}

        {!loading && tab === 'docs' && (
          docs.length === 0 ? <div className="card text-xs text-slate-400">Zatím žádné dokumenty.</div> :
          docs.map((d) => {
            const dj = typeof d.dataJson === 'string' ? (() => { try { return JSON.parse(d.dataJson); } catch { return {}; } })() : (d.dataJson || {});
            const url = dj.fileDataUrl || d.fileUrl;
            return (
              <div key={d.id} className="card flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-black truncate">{d.title}</p>
                  <p className="text-[11px] text-slate-400">{d.documentType || 'DOKUMENT'} · {d.status || 'DRAFT'}</p>
                </div>
                {url && (
                  <button type="button" onClick={() => openFile(url, dj.fileName || d.title)} className="btn-ghost text-xs shrink-0">
                    <Download size={14} /> Otevřít
                  </button>
                )}
              </div>
            );
          })
        )}

        {!loading && tab === 'ifc' && (
          ifcModels.length === 0 ? <div className="card text-xs text-slate-400">Pro tento projekt zatím nejsou IFC modely.</div> :
          ifcModels.map((m) => (
            <div key={m.id} className="card flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-black truncate flex items-center gap-1.5"><Box size={14} className="text-cyan-400" /> {m.name || m.fileName}</p>
                <p className="text-[11px] text-slate-400">Revize: {m.latestRevision || 1} · {m.elementCount ?? '—'} prvků</p>
              </div>
            </div>
          ))
        )}
      </div>

      {preview && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4" onClick={() => setPreview(null)}>
          <button type="button" className="self-end mb-2 rounded-full bg-slate-800 p-2 text-white"><X size={18} /></button>
          <img src={preview.url} alt={preview.name} className="max-h-[80vh] max-w-full rounded-2xl object-contain" />
          <p className="mt-2 text-xs text-slate-300">{preview.name}</p>
        </div>
      )}
    </div>
  );
}
