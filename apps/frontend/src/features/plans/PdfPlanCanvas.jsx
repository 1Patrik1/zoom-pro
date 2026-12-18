import { useEffect, useMemo, useRef, useState } from 'react';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { fileUrlToBlob, fileUrlToUint8Array } from './planDataUrl.js';

/**
 * Vykreslí PDF výkres na canvas pomocí pdfjs-dist v6 (Uint8Array + min. worker).
 * Nabízí zoom, otevření v novém okně, stažení a automatický fallback na nativní PDF prohlížeč.
 */
export function PdfPlanCanvas({ fileUrl, fileName, pageNumber, onPageCountChange, onMarkerClick, children }) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [viewMode, setViewMode] = useState('canvas'); // 'canvas' | 'native'

  const blobUrl = useMemo(() => {
    if (!fileUrl) return '';
    try {
      const blob = fileUrlToBlob(fileUrl, 'application/pdf');
      return blob ? URL.createObjectURL(blob) : fileUrl;
    } catch {
      return fileUrl;
    }
  }, [fileUrl]);

  useEffect(() => {
    return () => {
      if (blobUrl && blobUrl.startsWith('blob:')) URL.revokeObjectURL(blobUrl);
    };
  }, [blobUrl]);

  useEffect(() => {
    if (viewMode !== 'canvas') {
      setLoading(false);
      return;
    }
    let cancelled = false;
    let renderTask = null;
    let loadingTask = null;

    async function render() {
      setLoading(true);
      setError('');
      try {
        const bytes = await fileUrlToUint8Array(fileUrl);
        if (cancelled) return;
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

        loadingTask = pdfjs.getDocument({ data: bytes.slice() });
        const doc = await loadingTask.promise;
        if (cancelled) return;
        onPageCountChange?.(doc.numPages);

        const safePage = Math.min(Math.max(1, pageNumber || 1), doc.numPages);
        const page = await doc.getPage(safePage);
        if (cancelled) return;

        const containerWidth = Math.max(320, containerRef.current?.clientWidth || 900);
        const baseViewport = page.getViewport({ scale: 1 });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const fitScale = (containerWidth / baseViewport.width) * zoom;
        const viewport = page.getViewport({ scale: fitScale * dpr });

        const canvas = canvasRef.current;
        if (!canvas) return;
        const context = canvas.getContext('2d');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.style.width = `${Math.round(baseViewport.width * fitScale)}px`;
        canvas.style.height = `${Math.round(baseViewport.height * fitScale)}px`;

        renderTask = page.render({ canvas, canvasContext: context, viewport });
        await renderTask.promise;
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || 'PDF canvas renderer selhal — přepnuto na nativní PDF náhled.');
          setViewMode('native');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    render();
    return () => {
      cancelled = true;
      renderTask?.cancel?.();
      loadingTask?.destroy?.();
    };
  }, [fileUrl, pageNumber, zoom, viewMode, onPageCountChange]);

  return (
    <div ref={containerRef} className="relative w-full space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-950/90 px-3 py-2 text-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode('canvas')}
            className={`rounded-lg px-2.5 py-1 font-bold ${viewMode === 'canvas' ? 'bg-blue-600 text-white' : 'border border-slate-700 text-slate-300'}`}
          >
            Výkres + značky
          </button>
          <button
            type="button"
            onClick={() => setViewMode('native')}
            className={`rounded-lg px-2.5 py-1 font-bold ${viewMode === 'native' ? 'bg-blue-600 text-white' : 'border border-slate-700 text-slate-300'}`}
          >
            Nativní PDF
          </button>
          {viewMode === 'canvas' && (
            <>
              <span className="mx-1 h-4 w-px bg-slate-800" />
              <button type="button" onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))} className="rounded-lg border border-slate-700 px-2 py-1 font-bold text-slate-200 hover:bg-slate-800">−</button>
              <span className="min-w-[44px] text-center font-mono text-slate-300">{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))} className="rounded-lg border border-slate-700 px-2 py-1 font-bold text-slate-200 hover:bg-slate-800">+</button>
              <button type="button" onClick={() => setZoom(1)} className="rounded-lg border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800">100%</button>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          {blobUrl && (
            <a href={blobUrl} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-700 px-2.5 py-1 font-bold text-slate-200 hover:bg-slate-800">
              Otevřít v okně
            </a>
          )}
          {blobUrl && (
            <a href={blobUrl} download={fileName || 'vykres.pdf'} className="rounded-lg border border-emerald-700/60 bg-emerald-950/30 px-2.5 py-1 font-bold text-emerald-300 hover:bg-emerald-900/40">
              Stáhnout PDF
            </a>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-amber-800/60 bg-amber-950/30 px-4 py-2 text-xs text-amber-200">
          {error}
        </div>
      )}

      {viewMode === 'native' ? (
        <iframe
          title={fileName || 'PDF výkres'}
          src={blobUrl}
          className="h-[720px] w-full rounded-2xl border border-slate-800 bg-white"
        />
      ) : (
        <div className="relative max-h-[780px] overflow-auto rounded-2xl border border-slate-800 bg-slate-950">
          {loading && (
            <div className="flex min-h-[260px] items-center justify-center text-sm text-slate-400">
              Vykresluji PDF výkres…
            </div>
          )}
          <div className={`relative inline-block cursor-crosshair ${loading ? 'opacity-0 h-0 overflow-hidden' : 'opacity-100'}`} onClick={onMarkerClick}>
            <canvas ref={canvasRef} className="block bg-white" />
            {children}
          </div>
        </div>
      )}
    </div>
  );
}
