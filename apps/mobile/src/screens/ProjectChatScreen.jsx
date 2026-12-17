import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Send, MessageSquare, RefreshCw, Camera, Image as ImageIcon, X, FolderOpen } from 'lucide-react';
import { api } from '../lib/api.js';

function fileToImageDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Soubor se nepodařilo načíst'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Obrázek se nepodařilo zpracovat'));
      img.onload = () => {
        const maxSize = 1280;
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function ProjectChatScreen({ token, online }) {
  const [projects, setProjects] = useState([]);
  const [chats, setChats] = useState([]);
  const [gallery, setGallery] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [view, setView] = useState('chat');
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [lightbox, setLightbox] = useState(null);
  const endRef = useRef(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      setErr('');
      const r = await api.request('/api/sync', { token });
      const list = Array.isArray(r?.projects) ? r.projects : [];
      setProjects(list);
      setChats(Array.isArray(r?.chats) ? r.chats : []);
      setGallery(Array.isArray(r?.projectGallery) ? r.projectGallery : []);
      setProjectId((prev) => prev || list[0]?.id || '');
    } catch (e) {
      if (!silent) setErr(e.message || 'Nepodařilo se načíst chat projektu.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!online) return undefined;
    const t = setInterval(() => load(true), 10000);
    return () => clearInterval(t);
  }, [online, load]);

  const projectChats = useMemo(() => {
    return chats
      .filter((c) => !projectId || c.projectId === projectId)
      .slice()
      .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
  }, [chats, projectId]);

  const projectGallery = useMemo(() => {
    return gallery.filter((g) => !projectId || g.projectId === projectId);
  }, [gallery, projectId]);

  useEffect(() => {
    if (view === 'chat') endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [projectChats.length, projectId, view]);

  const onPickFiles = (e) => {
    const picked = Array.from(e.target.files || []).slice(0, 4);
    if (picked.length) setFiles((prev) => [...prev, ...picked].slice(0, 4));
    e.target.value = '';
  };

  const send = async (e) => {
    e.preventDefault();
    if (!projectId || (!text.trim() && !files.length)) return;
    setBusy(true);
    setErr('');
    setInfo('');
    try {
      const attachments = await Promise.all(files.map(fileToImageDataUrl));
      const payload = {
        projectId,
        text: text.trim(),
        ...(attachments.length ? { attachments } : {})
      };
      const res = await api.requestOrQueue('/api/projects/chat', {
        method: 'POST',
        token,
        body: payload
      });
      setText('');
      setFiles([]);
      if (res?.queued) {
        setInfo('Jsi offline — zpráva byla zařazena do Sync fronty.');
      } else {
        await load(true);
      }
    } catch (e2) {
      setErr(e2.message || 'Zprávu se nepodařilo odeslat.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 pb-24">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-black flex items-center gap-2">
            <MessageSquare size={20} className="text-sky-400" /> Chat projektu
          </h2>
          <p className="text-xs text-slate-400">Zprávy a fotky z terénu v reálném čase.</p>
        </div>
        <button type="button" onClick={() => load(false)} className="btn-ghost text-xs" title="Obnovit">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
        </button>
      </header>

      {projects.length > 0 ? (
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="w-full rounded-xl bg-slate-900 border border-white/10 p-3 text-sm font-bold text-white"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      ) : !loading && (
        <div className="card text-xs text-slate-400">Zatím nemáš žádný přiřazený projekt.</div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setView('chat')}
          className={`rounded-xl py-2 text-xs font-black transition ${view === 'chat' ? 'bg-sky-600 text-white' : 'bg-slate-900 text-slate-400 border border-white/10'}`}
        >
          Zprávy ({projectChats.length})
        </button>
        <button
          type="button"
          onClick={() => setView('gallery')}
          className={`rounded-xl py-2 text-xs font-black transition ${view === 'gallery' ? 'bg-sky-600 text-white' : 'bg-slate-900 text-slate-400 border border-white/10'}`}
        >
          Galerie ({projectGallery.length})
        </button>
      </div>

      {err && <div className="rounded-xl bg-rose-500/20 border border-rose-500/40 p-3 text-xs text-rose-200">{err}</div>}
      {info && <div className="rounded-xl bg-amber-500/20 border border-amber-500/40 p-3 text-xs text-amber-200">{info}</div>}

      {view === 'chat' ? (
        <>
          <div className="space-y-2 max-h-[46vh] overflow-y-auto pr-1">
            {loading && !projectChats.length && (
              <div className="card text-xs text-slate-400">Načítám zprávy...</div>
            )}
            {!loading && projectChats.length === 0 && (
              <div className="card text-xs text-slate-400">Pro tento projekt zatím nejsou žádné zprávy. Napiš první!</div>
            )}
            {projectChats.map((c) => {
              const author = c.authorName || [c.firstName, c.lastName].filter(Boolean).join(' ') || c.email || 'Uživatel';
              const dt = c.createdAt ? new Date(c.createdAt).toLocaleString('cs-CZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
              return (
                <article key={c.id} className="card space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-black text-sky-400 truncate">{author}</p>
                    {dt && <time className="text-[10px] text-slate-500 shrink-0">{dt}</time>}
                  </div>
                  {c.text && <p className="text-sm text-slate-100 whitespace-pre-wrap break-words">{c.text}</p>}
                  {c.attachmentUrl && (
                    <button
                      type="button"
                      onClick={() => setLightbox({ url: c.attachmentUrl, caption: c.text || author })}
                      className="block w-full overflow-hidden rounded-xl border border-white/10"
                    >
                      <img src={c.attachmentUrl} alt="Příloha" className="max-h-48 w-full object-cover" />
                    </button>
                  )}
                  {!!c.galleryCount && c.galleryCount > 1 && (
                    <p className="text-[11px] text-slate-400">+ celkem {c.galleryCount} fotek v galerii</p>
                  )}
                </article>
              );
            })}
            <div ref={endRef} />
          </div>

          <form onSubmit={send} className="card space-y-2">
            {files.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {files.map((f, i) => (
                  <span key={i} className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] text-slate-200">
                    <ImageIcon size={12} className="text-sky-400" />
                    <span className="max-w-[120px] truncate">{f.name || `Foto ${i + 1}`}</span>
                    <button type="button" onClick={() => setFiles((prev) => prev.filter((_, idx) => idx !== i))}>
                      <X size={12} className="text-rose-400" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={2}
              placeholder="Napiš zprávu k projektu nebo přidej fotku..."
              className="w-full rounded-xl bg-slate-950 border border-white/10 p-2.5 text-sm text-white"
            />
            <div className="flex items-center gap-2">
              <label className="btn-ghost text-xs cursor-pointer flex-1 justify-center">
                <Camera size={14} /> Vyfotit
                <input type="file" accept="image/*" capture="environment" onChange={onPickFiles} className="hidden" />
              </label>
              <label className="btn-ghost text-xs cursor-pointer flex-1 justify-center">
                <FolderOpen size={14} /> Galerie
                <input type="file" accept="image/*" multiple onChange={onPickFiles} className="hidden" />
              </label>
              <button
                type="submit"
                disabled={busy || !projectId || (!text.trim() && !files.length)}
                className="btn-primary text-xs px-4"
              >
                <Send size={14} /> {busy ? '...' : 'Poslat'}
              </button>
            </div>
          </form>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {projectGallery.length === 0 ? (
            <div className="col-span-2 card text-xs text-slate-400">Žádné fotky v galerii projektu.</div>
          ) : (
            projectGallery.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setLightbox({ url: item.imageUrl, caption: item.caption || item.projectName || '' })}
                className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900 text-left"
              >
                <img src={item.imageUrl} alt={item.caption || 'Foto'} className="h-32 w-full object-cover" />
                {item.caption && <p className="p-2 text-[11px] text-slate-300 truncate">{item.caption}</p>}
              </button>
            ))
          )}
        </div>
      )}

      {lightbox && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4" onClick={() => setLightbox(null)}>
          <button type="button" className="self-end mb-2 rounded-full bg-slate-800 p-2 text-white"><X size={18} /></button>
          <img src={lightbox.url} alt="Náhled" className="max-h-[75vh] max-w-full rounded-2xl object-contain" />
          {lightbox.caption && <p className="mt-3 text-xs text-slate-300 text-center">{lightbox.caption}</p>}
        </div>
      )}
    </div>
  );
}
