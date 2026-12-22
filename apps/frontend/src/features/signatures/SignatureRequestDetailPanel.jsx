import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { SignaturePadBox } from './SignaturePadBox.jsx';

export function SignatureRequestDetailPanel({ item, token, onSigned }) {
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [signerName, setSignerName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSignatureDataUrl('');
    setSignerName(item?.signerName || '');
    setError('');
    setSuccess('');
    setCopied(false);
  }, [item?.id, item?.signerName]);

  if (!item) {
    return <div className="rounded-3xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-500">Vyber podpisový požadavek pro detail a podpis.</div>;
  }

  async function handleSign() {
    if (!token || busy) return;
    if (!signatureDataUrl) {
      setError('Nejprve se prosím podepište do podpisového pole.');
      return;
    }
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await api.post(`signatures/requests/${item.id}/sign`, token, {
        signatureDataUrl,
        signerName: signerName.trim() || item.signerName
      });
      setSuccess('Žádost byla úspěšně podepsána s SHA-256 otiskem.');
      setSignatureDataUrl('');
      if (onSigned) await onSigned();
    } catch (err) {
      setError(err?.message || 'Nepodařilo se uložit podpis.');
    } finally {
      setBusy(false);
    }
  }

  function handleCopyUrl() {
    if (!item.signingUrl || !navigator?.clipboard) return;
    navigator.clipboard.writeText(item.signingUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  }

  return (
    <div className="space-y-4 rounded-3xl border border-slate-800 bg-slate-900 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-black text-white">{item.signerName}</h3>
          <p className="text-sm text-slate-400">
            {item.signatureLevel} •{' '}
            <span className={item.status === 'SIGNED' ? 'font-bold text-emerald-400' : 'font-bold text-amber-400'}>
              {item.status}
            </span>
          </p>
        </div>
        <div className="text-right text-xs text-slate-500">
          <div>ID: {item.id}</div>
          <div>{item.createdAt ? new Date(item.createdAt).toLocaleString('cs-CZ') : '-'}</div>
        </div>
      </div>

      <div className="space-y-1.5 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-sm text-slate-300">
        <div><span className="font-bold text-slate-400">Poskytovatel:</span> {item.providerName || item.providerId}</div>
        <div><span className="font-bold text-slate-400">E-mail podepisujícího:</span> {item.signerEmail || item.signerUserEmail || '-'}</div>
        <div><span className="font-bold text-slate-400">Dokument:</span> {item.documentTitle || item.documentId || '-'}</div>
        <div><span className="font-bold text-slate-400">Platnost do:</span> {item.expiresAt ? new Date(item.expiresAt).toLocaleString('cs-CZ') : '-'}</div>
        {item.signingUrl && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="truncate text-xs text-slate-400"><strong className="text-slate-300">Signing URL:</strong> {item.signingUrl}</span>
            <button type="button" onClick={handleCopyUrl} className="shrink-0 rounded-lg border border-slate-700 px-2 py-1 text-xs font-bold text-slate-300 hover:text-white">
              {copied ? 'Zkopírováno' : 'Kopírovat'}
            </button>
          </div>
        )}
      </div>

      {item.signatureDataUrl ? (
        <div className="space-y-2 rounded-2xl border border-emerald-900/60 bg-emerald-950/20 p-4">
          <p className="text-xs font-black uppercase tracking-wide text-emerald-400">Uložený elektronický podpis</p>
          <img
            src={item.signatureDataUrl}
            alt="Uložený podpis"
            className="max-h-36 w-full rounded-xl border border-slate-700 bg-white object-contain p-2"
          />
          {item.signatureHash && (
            <p className="break-all font-mono text-[11px] text-slate-400">
              SHA-256: {item.signatureHash}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
          <p className="text-xs font-black uppercase tracking-wide text-blue-400">Podepsat žádost přímo zde</p>
          <label className="block space-y-1 text-xs">
            <span className="font-bold text-slate-300">Jméno podepisujícího</span>
            <input
              value={signerName}
              onChange={(e) => setSignerName(e.target.value)}
              placeholder="Jméno podepisujícího"
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white outline-none"
            />
          </label>
          <SignaturePadBox
            key={item.id}
            onChange={setSignatureDataUrl}
            label="Vlastnoruční podpis (myší nebo prstem)"
          />
          <button
            type="button"
            disabled={busy || !signatureDataUrl}
            onClick={handleSign}
            className="w-full rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-black uppercase text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {busy ? 'Podepisuji...' : 'Podepsat a uložit s SHA-256'}
          </button>
        </div>
      )}

      {success && <div className="rounded-2xl border border-emerald-900 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-300">{success}</div>}
      {error && <div className="rounded-2xl border border-rose-900 bg-rose-950/40 px-4 py-3 text-sm text-rose-300">{error}</div>}
    </div>
  );
}
