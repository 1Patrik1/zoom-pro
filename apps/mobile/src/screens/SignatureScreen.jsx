// (4) UI pro podpis — předávací protokol
import { useEffect, useRef, useState } from 'react';
import { PenTool, Send, CheckCircle2 } from 'lucide-react';
import { SignaturePad } from '../components/SignaturePad.jsx';
import { api } from '../lib/api.js';

export function SignatureScreen({ token, user, online }) {
  const [projects, setProjects] = useState([]);
  const [projectsMessage, setProjectsMessage] = useState('');
  const [projectId, setProjectId] = useState('');
  const [documentType, setDocumentType] = useState('handover');
  const [signature, setSignature] = useState(null);
  const [msg, setMsg] = useState('');
  const [padKey, setPadKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const signerName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.email;

  useEffect(() => {
    let active = true;
    api.captureProjects(user, token).then((items) => {
      if (!active) return;
      setProjects(items);
      setProjectsMessage(items.length ? '' : 'Nemáš žádný přidělený projekt pro podpis.');
      setProjectId((id) => items.some((item) => item.id === id) ? id : '');
    }).catch((error) => {
      if (!active) return;
      setProjects([]);
      setProjectId('');
      setProjectsMessage(error.status ? error.message : 'Připoj se k internetu a načti přidělené projekty.');
    });
    return () => { active = false; };
  }, [token, user, online]);

  const submit = async () => {
    if (submitting.current || !signature || !projectId) return;
    submitting.current = true;
    setBusy(true);
    setMsg('');
    try {
      const result = await api.captureSignature({ projectId, documentType, ...signature }, user, token);
      setMsg(result.queued
        ? `Podpis je uložen v telefonu. Odešli jej přes Sync.${result.error ? ` ${result.error}` : ''}`
        : 'Interní podpis uložen.');
      setSignature(null);
      setPadKey((key) => key + 1);
    } catch (error) {
      setMsg(`Podpis se nepodařilo uložit: ${error.message}`);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <header>
        <h2 className="text-xl font-black flex items-center gap-2"><PenTool size={20} className="text-brand-500" /> Podpis</h2>
        <p className="text-xs text-slate-400">Vlastní interní podpis přihlášeného uživatele. Nejde o kvalifikovaný podpis ani o službu externího poskytovatele.</p>
      </header>

      <div className="card space-y-2">
        <p className="text-sm text-slate-300">Podepisuješ jako <strong>{signerName}</strong></p>
        <select aria-label="Přidělený projekt" value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={busy}
          className="w-full rounded-2xl bg-slate-800 px-3 py-3 text-white">
          <option value="">Vyber přidělený projekt</option>
          {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
        {projectsMessage && <p className="text-xs text-slate-400" role="status">{projectsMessage}</p>}
        <select aria-label="Typ dokladu" value={documentType} onChange={(e) => setDocumentType(e.target.value)} disabled={busy}
          className="w-full rounded-2xl bg-slate-800 px-3 py-3 text-white">
          <option value="handover">Předávací protokol</option>
          <option value="delivery">Dodací list</option>
          <option value="acceptance">Přejímka</option>
          <option value="damage">Reklamace</option>
        </select>
      </div>

      <SignaturePad key={padKey} disabled={busy} onSave={(dataUrl) => setSignature(dataUrl
        ? { signatureDataUrl: dataUrl, signedAt: new Date().toISOString() } : null)} label="Podepiš prstem" />

      {signature && (
        <div className="card">
          <p className="text-xs text-slate-400 flex items-center gap-2"><CheckCircle2 size={14} /> Podpis připraven</p>
          <img src={signature.signatureDataUrl} alt="Vlastní podpis" className="mt-2 w-full rounded-2xl bg-white" />
        </div>
      )}

      <button onClick={submit} disabled={busy || !signature || !projectId} className="btn-primary w-full disabled:opacity-50">
        <Send size={16} /> {busy ? 'Ukládám…' : 'Uložit interní podpis'}
      </button>

      {msg && <p className="text-center text-sm font-black" role="status">{msg}</p>}
    </div>
  );
}
