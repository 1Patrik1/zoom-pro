import { useCallback, useEffect, useRef, useState } from 'react';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { fileUrlToUint8Array } from '../plans/planDataUrl.js';

export function SharpCalibCanvas({
  underlayPlan,
  calibZoom,
  calibPanMode,
  calibPtA,
  calibPtB,
  onPickPoint,
  onZoomChange
}) {
  const scrollRef = useRef(null);
  const canvasRef = useRef(null);
  const docRef = useRef(null);
  const pageRef = useRef(null);
  const renderTaskRef = useRef(null);
  const dragRef = useRef(null);
  const scrollTimerRef = useRef(null);

  const [baseSize, setBaseSize] = useState({ width: 0, height: 0 });
  const [viewportW, setViewportW] = useState(900);
  const [tilePos, setTilePos] = useState({ left: 0, top: 0, width: 0, height: 0 });
  const [rendering, setRendering] = useState(false);

  const isVectorPdf = underlayPlan?.format === 'PDF' && Boolean(underlayPlan?.sourceFileUrl);

  useEffect(() => {
    const syncW = () => {
      const w = scrollRef.current?.clientWidth || 900;
      if (w > 200) setViewportW(w);
    };
    syncW();
    window.addEventListener('resize', syncW);
    return () => window.removeEventListener('resize', syncW);
  }, []);

  useEffect(() => {
    if (!isVectorPdf) {
      setBaseSize({ width: 0, height: 0 });
      return;
    }
    let cancelled = false;
    let loadingTask = null;

    async function loadPdf() {
      try {
        const bytes = await fileUrlToUint8Array(underlayPlan.sourceFileUrl);
        if (cancelled) return;
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        loadingTask = pdfjs.getDocument({ data: bytes.slice() });
        const doc = await loadingTask.promise;
        if (cancelled) { doc.destroy?.(); return; }
        docRef.current?.destroy?.();
        docRef.current = doc;
        const page = await doc.getPage(1);
        if (cancelled) return;
        pageRef.current = page;
        const vp = page.getViewport({ scale: 1 });
        setBaseSize({ width: vp.width, height: vp.height });
      } catch {
        if (!cancelled) setBaseSize({ width: 0, height: 0 });
      }
    }

    loadPdf();
    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel?.();
      loadingTask?.destroy?.();
    };
  }, [isVectorPdf, underlayPlan?.sourceFileUrl]);

  useEffect(() => () => {
    renderTaskRef.current?.cancel?.();
    docRef.current?.destroy?.();
    docRef.current = null;
    pageRef.current = null;
  }, []);

  const fitScale = baseSize.width > 0 ? (Math.max(320, viewportW - 4) / baseSize.width) * calibZoom : 1;
  const totalW = Math.max(1, Math.round(baseSize.width * fitScale));
  const totalH = Math.max(1, Math.round(baseSize.height * fitScale));

  const renderTile = useCallback(async () => {
    const page = pageRef.current;
    const canvas = canvasRef.current;
    const scroller = scrollRef.current;
    if (!isVectorPdf || !page || !canvas || !scroller || !baseSize.width) return;

    try { renderTaskRef.current?.cancel?.(); } catch { /* ignore */ }

    const margin = 160;
    const vw = Math.max(320, scroller.clientWidth || viewportW);
    const vh = Math.max(320, scroller.clientHeight || 520);
    const left = Math.max(0, Math.floor(scroller.scrollLeft - margin));
    const top = Math.max(0, Math.floor(scroller.scrollTop - margin));
    const width = Math.max(1, Math.min(totalW - left, Math.ceil(vw + margin * 2)));
    const height = Math.max(1, Math.min(totalH - top, Math.ceil(vh + margin * 2)));

    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2.5, 3200 / Math.max(width, height)));
    setRendering(true);
    setTilePos({ left, top, width, height });

    canvas.width = Math.max(1, Math.ceil(width * dpr));
    canvas.height = Math.max(1, Math.ceil(height * dpr));
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const vp = page.getViewport({ scale: fitScale * dpr });
    const task = page.render({
      canvas,
      canvasContext: ctx,
      viewport: vp,
      transform: [1, 0, 0, 1, -left * dpr, -top * dpr]
    });
    renderTaskRef.current = task;
    try {
      await task.promise;
    } catch (err) {
      if (err?.name !== 'RenderingCancelledException') console.warn(err);
    } finally {
      if (renderTaskRef.current === task) setRendering(false);
    }
  }, [baseSize.width, fitScale, isVectorPdf, totalH, totalW, viewportW]);

  useEffect(() => {
    if (!isVectorPdf || !baseSize.width) return;
    const id = requestAnimationFrame(() => renderTile());
    return () => cancelAnimationFrame(id);
  }, [isVectorPdf, baseSize.width, renderTile]);

  function handleScroll() {
    if (!isVectorPdf) return;
    clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = setTimeout(() => renderTile(), 55);
  }

  function handleSurfaceClick(e) {
    if (calibPanMode) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pxW = Number(underlayPlan.pixelWidth) || rect.width;
    const pxH = Number(underlayPlan.pixelHeight) || rect.height;
    const pt = {
      x: Math.max(0, Math.min(pxW, Math.round(((e.clientX - rect.left) / rect.width) * pxW))),
      y: Math.max(0, Math.min(pxH, Math.round(((e.clientY - rect.top) / rect.height) * pxH)))
    };
    onPickPoint(pt);
  }

  const pxW = Number(underlayPlan.pixelWidth) || 1;
  const pxH = Number(underlayPlan.pixelHeight) || 1;

  const overlay = (
    <>
      {calibPtA && calibPtB && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${pxW} ${pxH}`} preserveAspectRatio="none">
          <line
            x1={calibPtA.x}
            y1={calibPtA.y}
            x2={calibPtB.x}
            y2={calibPtB.y}
            stroke="#f59e0b"
            strokeWidth={Math.max(2, pxW / 450)}
            strokeDasharray="10 6"
          />
        </svg>
      )}
      {calibPtA && (
        <div
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center h-6 w-6 rounded-full border-2 border-white bg-sky-600 text-[11px] font-black text-white shadow-lg"
          style={{ left: `${(calibPtA.x / pxW) * 100}%`, top: `${(calibPtA.y / pxH) * 100}%` }}
        >
          A
        </div>
      )}
      {calibPtB && (
        <div
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center h-6 w-6 rounded-full border-2 border-white bg-amber-500 text-[11px] font-black text-slate-950 shadow-lg"
          style={{ left: `${(calibPtB.x / pxW) * 100}%`, top: `${(calibPtB.y / pxH) * 100}%` }}
        >
          B
        </div>
      )}
    </>
  );

  return (
    <div
      ref={scrollRef}
      onScroll={handleScroll}
      onWheel={(e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          const step = calibZoom >= 4 ? 1.5 : calibZoom >= 2 ? 0.5 : 0.25;
          onZoomChange(Math.max(1, Math.min(12, Number((calibZoom + (e.deltaY < 0 ? step : -step)).toFixed(2)))));
        }
      }}
      onMouseDown={(e) => {
        if (!calibPanMode && e.button !== 1) return;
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
      className={`relative flex-1 max-h-[65vh] overflow-auto rounded-xl border border-slate-700 bg-slate-950 ${calibPanMode ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      {rendering && (
        <span className="pointer-events-none sticky top-2 left-2 z-30 inline-block rounded bg-slate-950/90 px-2 py-0.5 text-[10px] font-bold text-sky-300 border border-sky-500/40">
          Vektorové doostření {Math.round(calibZoom * 100)}%…
        </span>
      )}
      {isVectorPdf && baseSize.width > 0 ? (
        <div
          className={`relative bg-white select-none ${calibPanMode ? 'pointer-events-none' : 'cursor-crosshair'}`}
          style={{ width: `${totalW}px`, height: `${totalH}px` }}
          onClick={handleSurfaceClick}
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
          {overlay}
        </div>
      ) : (
        <div
          className={`relative inline-block select-none ${calibPanMode ? 'pointer-events-none' : 'cursor-crosshair'}`}
          style={{ width: `${Math.round(calibZoom * 100)}%` }}
          onClick={handleSurfaceClick}
        >
          <img
            src={underlayPlan.dataUrl}
            alt="Kalibrace podkladu"
            draggable={false}
            className="block w-full h-auto bg-white"
          />
          {overlay}
        </div>
      )}
    </div>
  );
}
