import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { fileUrlToBlob, fileUrlToUint8Array } from './planDataUrl.js';
import { extractVectorSnapFromOperatorList } from './pdfVectorSnap.js';

/**
 * Vektorový PDF renderer s HiDPI vykreslováním jen viditelného výřezu (viewport-cropped).
 * Udržuje ostré písmo i na A0/A1 CAD výkresech při přiblížení až 1200 % bez přetečení RAM.
 */
export function PdfPlanCanvas({ fileUrl, fileName, pageNumber, onPageCountChange, onMarkerClick, onMarkerHover, onVectorSnapReady, children }) {
  const containerRef = useRef(null);
  const scrollRef = useRef(null);
  const canvasRef = useRef(null);
  const docRef = useRef(null);
  const pageRef = useRef(null);
  const renderTaskRef = useRef(null);
  const dragRef = useRef(null);
  const scrollTimerRef = useRef(null);

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [renderingTile, setRenderingTile] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [panMode, setPanMode] = useState(false);
  const [viewMode, setViewMode] = useState('canvas'); // 'canvas' | 'native'
  const [baseSize, setBaseSize] = useState({ width: 0, height: 0 });
  const [containerWidth, setContainerWidth] = useState(960);
  const [tilePos, setTilePos] = useState({ left: 0, top: 0, width: 0, height: 0 });

  const blobUrl = useMemo(() => {
    if (!fileUrl) return '';
    try {
      const blob = fileUrlToBlob(fileUrl, 'application/pdf');
      return blob ? URL.createObjectURL(blob) : fileUrl;
    } catch {
      return fileUrl;
    }
  }, [fileUrl]);

  useEffect(() => () => {
    if (blobUrl && blobUrl.startsWith('blob:')) URL.revokeObjectURL(blobUrl);
  }, [blobUrl]);

  // Sledování šířky kontejneru
  useEffect(() => {
    const updateWidth = () => {
      const w = scrollRef.current?.clientWidth || containerRef.current?.clientWidth || 960;
      if (w > 200) setContainerWidth(w);
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // 1) Načtení PDF dokumentu + stránky (jednou pro daný soubor a stranu)
  useEffect(() => {
    if (viewMode !== 'canvas' || !fileUrl) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    let loadingTask = null;

    async function loadPage() {
      setLoading(true);
      setError('');
      try {
        const bytes = await fileUrlToUint8Array(fileUrl);
        if (cancelled) return;
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

        loadingTask = pdfjs.getDocument({ data: bytes.slice() });
        const doc = await loadingTask.promise;
        if (cancelled) {
          doc.destroy?.();
          return;
        }
        docRef.current?.destroy?.();
        docRef.current = doc;
        onPageCountChange?.(doc.numPages);

        const safePage = Math.min(Math.max(1, pageNumber || 1), doc.numPages);
        const page = await doc.getPage(safePage);
        if (cancelled) return;
        pageRef.current = page;

        const vp1 = page.getViewport({ scale: 1 });
        setBaseSize({ width: vp1.width, height: vp1.height });
        if (onVectorSnapReady) {
          page.getOperatorList().then((opList) => {
            if (cancelled) return;
            const snap = extractVectorSnapFromOperatorList(opList, pdfjs.OPS, vp1);
            onVectorSnapReady(snap.snapPoints || []);
          }).catch(() => {
            if (!cancelled) onVectorSnapReady([]);
          });
        }
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || 'PDF canvas renderer selhal — přepnuto na nativní PDF náhled.');
          setViewMode('native');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadPage();
    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel?.();
      loadingTask?.destroy?.();
    };
  }, [fileUrl, pageNumber, viewMode, onPageCountChange]);

  useEffect(() => () => {
    renderTaskRef.current?.cancel?.();
    docRef.current?.destroy?.();
    docRef.current = null;
    pageRef.current = null;
  }, []);

  const fitScale = baseSize.width > 0 ? (Math.max(320, containerWidth - 4) / baseSize.width) * zoom : 1;
  const totalW = Math.max(1, Math.round(baseSize.width * fitScale));
  const totalH = Math.max(1, Math.round(baseSize.height * fitScale));

  // 2) HiDPI vektorové vykreslení pouze viditelného výřezu stránky
  const renderVisibleTile = useCallback(async () => {
    const page = pageRef.current;
    const canvas = canvasRef.current;
    const scroller = scrollRef.current;
    if (!page || !canvas || !scroller || !baseSize.width || viewMode !== 'canvas') return;

    try {
      renderTaskRef.current?.cancel?.();
    } catch { /* ignore */ }

    const margin = 180;
    const viewW = Math.max(320, scroller.clientWidth || containerWidth);
    const viewH = Math.max(320, scroller.clientHeight || 740);
    const left = Math.max(0, Math.floor(scroller.scrollLeft - margin));
    const top = Math.max(0, Math.floor(scroller.scrollTop - margin));
    const width = Math.max(1, Math.min(totalW - left, Math.ceil(viewW + margin * 2)));
    const height = Math.max(1, Math.min(totalH - top, Math.ceil(viewH + margin * 2)));

    // Ostré HiDPI rozlišení (strop 3200 px na jeden výřez = perfektní ostrost i při 1200% a nízká RAM)
    const desiredDpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const dpr = Math.max(1, Math.min(desiredDpr, 3200 / Math.max(width, height)));

    setRenderingTile(true);
    setTilePos({ left, top, width, height });

    canvas.width = Math.max(1, Math.ceil(width * dpr));
    canvas.height = Math.max(1, Math.ceil(height * dpr));
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const viewport = page.getViewport({ scale: fitScale * dpr });
    const task = page.render({
      canvas,
      canvasContext: ctx,
      viewport,
      transform: [1, 0, 0, 1, -left * dpr, -top * dpr]
    });
    renderTaskRef.current = task;

    try {
      await task.promise;
    } catch (err) {
      if (err?.name !== 'RenderingCancelledException') {
        console.warn('PDF tile render:', err?.message || err);
      }
    } finally {
      if (renderTaskRef.current === task) {
        setRenderingTile(false);
      }
    }
  }, [baseSize.width, containerWidth, fitScale, totalH, totalW, viewMode]);

  useEffect(() => {
    if (loading || !baseSize.width || viewMode !== 'canvas') return;
    const id = requestAnimationFrame(() => renderVisibleTile());
    return () => cancelAnimationFrame(id);
  }, [loading, baseSize.width, viewMode, renderVisibleTile]);

  function changeZoom(nextZoomRaw) {
    const nextZoom = Math.max(0.5, Math.min(12, Number(nextZoomRaw.toFixed(2))));
    const scroller = scrollRef.current;
    if (!scroller || !totalW || !totalH) {
      setZoom(nextZoom);
      return;
    }
    // Zachovat střed aktuálního pohledu při zoomování
    const ratioX = (scroller.scrollLeft + scroller.clientWidth / 2) / totalW;
    const ratioY = (scroller.scrollTop + scroller.clientHeight / 2) / totalH;
    const nextScale = (Math.max(320, containerWidth - 4) / Math.max(1, baseSize.width)) * nextZoom;
    const nextW = baseSize.width * nextScale;
    const nextH = baseSize.height * nextScale;
    setZoom(nextZoom);
    requestAnimationFrame(() => {
      if (!scrollRef.current) return;
      scrollRef.current.scrollLeft = Math.max(0, ratioX * nextW - scrollRef.current.clientWidth / 2);
      scrollRef.current.scrollTop = Math.max(0, ratioY * nextH - scrollRef.current.clientHeight / 2);
    });
  }

  function handleScroll() {
    clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = setTimeout(() => {
      renderVisibleTile();
    }, 55);
  }

  return (
    <div ref={containerRef} className="relative w-full space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-950/90 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode('canvas')}
            className={`rounded-lg px-2.5 py-1 font-bold ${viewMode === 'canvas' ? 'bg-blue-600 text-white' : 'border border-slate-700 text-slate-300'}`}
          >
            Výkres + zóny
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
              <button
                type="button"
                onClick={() => changeZoom(zoom > 4 ? zoom - 1.5 : zoom > 2 ? zoom - 0.5 : zoom - 0.25)}
                className="rounded-lg border border-slate-700 px-2.5 py-1 font-black text-slate-200 hover:bg-slate-800"
              >
                −
              </button>
              <span className="min-w-[52px] text-center font-mono font-bold text-sky-300">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => changeZoom(zoom >= 4 ? zoom + 1.5 : zoom >= 2 ? zoom + 0.5 : zoom + 0.25)}
                className="rounded-lg border border-slate-700 px-2.5 py-1 font-black text-slate-200 hover:bg-slate-800"
              >
                +
              </button>
              <button type="button" onClick={() => changeZoom(1)} className="rounded-lg border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800">100%</button>
              <button type="button" onClick={() => changeZoom(4)} className="rounded-lg border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800">400%</button>
              <button type="button" onClick={() => changeZoom(8)} className="rounded-lg border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800">800%</button>
              <span className="mx-1 h-4 w-px bg-slate-800" />
              <button
                type="button"
                onClick={() => setPanMode((v) => !v)}
                className={`rounded-lg px-2.5 py-1 font-bold ${panMode ? 'bg-amber-500 text-slate-950' : 'border border-slate-700 text-slate-300 hover:bg-slate-800'}`}
              >
                {panMode ? 'Posun rukou ON' : 'Klik / Zóna'}
              </button>
              {renderingTile && <span className="text-[10px] text-sky-400">doostřuji…</span>}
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
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault();
              const step = zoom >= 4 ? 1.5 : zoom >= 2 ? 0.5 : 0.25;
              changeZoom(zoom + (e.deltaY < 0 ? step : -step));
            }
          }}
          onMouseDown={(e) => {
            if (!panMode && e.button !== 1) return;
            const el = scrollRef.current;
            if (!el) return;
            dragRef.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
          }}
          onMouseMove={(e) => {
            const drag = dragRef.current;
            const el = scrollRef.current;
            if (!drag || !el) return;
            el.scrollLeft = drag.left - (e.clientX - drag.x);
            el.scrollTop = drag.top - (e.clientY - drag.y);
          }}
          onMouseUp={() => { dragRef.current = null; }}
          onMouseLeave={() => { dragRef.current = null; }}
          className={`relative max-h-[780px] overflow-auto rounded-2xl border border-slate-800 bg-slate-950 ${panMode ? 'cursor-grab active:cursor-grabbing' : ''}`}
        >
          {loading && (
            <div className="flex min-h-[260px] items-center justify-center text-sm text-slate-400">
              Načítám vektorové PDF…
            </div>
          )}
          {!loading && baseSize.width > 0 && (
            <div
              className={`relative bg-white select-none ${panMode ? 'pointer-events-none' : 'cursor-crosshair'}`}
              style={{ width: `${totalW}px`, height: `${totalH}px` }}
              onClick={panMode ? undefined : onMarkerClick}
              onMouseMove={panMode ? undefined : onMarkerHover}
            >
              <canvas
                ref={canvasRef}
                className="pointer-events-none absolute block bg-white"
                style={{
                  left: `${tilePos.left}px`,
                  top: `${tilePos.top}px`,
                  width: `${tilePos.width}px`,
                  height: `${tilePos.height}px`
                }}
              />
              {children}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
