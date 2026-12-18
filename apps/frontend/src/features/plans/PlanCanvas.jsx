import { useMemo, useState, useEffect } from 'react';
import { PdfPlanCanvas } from './PdfPlanCanvas.jsx';
import { DxfPlanCanvas } from './DxfPlanCanvas.jsx';
import { fileUrlToBlob } from './planDataUrl.js';

function MarkerPin({ marker }) {
  return (
    <div
      title={marker.text}
      className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-rose-600 text-[10px] font-black text-white shadow-lg"
      style={{ left: `${marker.positionX * 100}%`, top: `${marker.positionY * 100}%` }}
    >
      !
    </div>
  );
}

export function PlanCanvas({ plan, markers, pageNumber, onPageCountChange, onCanvasClick }) {
  const [imgZoom, setImgZoom] = useState(1);

  const blobUrl = useMemo(() => {
    if (!plan?.fileUrl) return '';
    try {
      const blob = fileUrlToBlob(plan.fileUrl);
      return blob ? URL.createObjectURL(blob) : plan.fileUrl;
    } catch {
      return plan.fileUrl;
    }
  }, [plan?.fileUrl]);

  useEffect(() => {
    return () => {
      if (blobUrl && blobUrl.startsWith('blob:')) URL.revokeObjectURL(blobUrl);
    };
  }, [blobUrl]);

  function handleClick(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const positionX = (event.clientX - rect.left) / rect.width;
    const positionY = (event.clientY - rect.top) / rect.height;
    onCanvasClick?.({ positionX, positionY, pageNumber: pageNumber || 1 });
  }

  const visibleMarkers = (markers || []).filter((marker) => (marker.pageNumber || 1) === (pageNumber || 1));
  const markerOverlay = visibleMarkers.map((marker) => <MarkerPin key={marker.id} marker={marker} />);

  if (plan.format === 'IMAGE') {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-950/90 px-3 py-2 text-xs">
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setImgZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))} className="rounded-lg border border-slate-700 px-2 py-1 font-bold text-slate-200">−</button>
            <span className="min-w-[44px] text-center font-mono text-slate-300">{Math.round(imgZoom * 100)}%</span>
            <button type="button" onClick={() => setImgZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))} className="rounded-lg border border-slate-700 px-2 py-1 font-bold text-slate-200">+</button>
            <button type="button" onClick={() => setImgZoom(1)} className="rounded-lg border border-slate-700 px-2 py-1 text-slate-300">100%</button>
          </div>
          <div className="flex items-center gap-2">
            <a href={blobUrl || plan.fileUrl} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-700 px-2.5 py-1 font-bold text-slate-200 hover:bg-slate-800">Otevřít v okně</a>
            <a href={blobUrl || plan.fileUrl} download={plan.fileName || 'vykres.png'} className="rounded-lg border border-emerald-700/60 bg-emerald-950/30 px-2.5 py-1 font-bold text-emerald-300">Stáhnout</a>
          </div>
        </div>
        <div className="max-h-[780px] overflow-auto rounded-2xl border border-slate-800 bg-slate-950">
          <div
            className="relative inline-block cursor-crosshair"
            style={{ width: `${Math.round(imgZoom * 100)}%` }}
            onClick={handleClick}
          >
            <img src={blobUrl || plan.fileUrl} alt={plan.title} className="block w-full bg-white object-contain" />
            {markerOverlay}
          </div>
        </div>
      </div>
    );
  }

  if (plan.format === 'PDF') {
    return (
      <PdfPlanCanvas
        fileUrl={plan.fileUrl}
        fileName={plan.fileName}
        pageNumber={pageNumber}
        onPageCountChange={onPageCountChange}
        onMarkerClick={handleClick}
      >
        {markerOverlay}
      </PdfPlanCanvas>
    );
  }

  if (plan.format === 'DXF') {
    return (
      <div className="space-y-2">
        <div className="flex justify-end gap-2 rounded-2xl border border-slate-800 bg-slate-950/90 px-3 py-2 text-xs">
          <a href={blobUrl || plan.fileUrl} download={plan.fileName || 'vykres.dxf'} className="rounded-lg border border-emerald-700/60 bg-emerald-950/30 px-2.5 py-1 font-bold text-emerald-300">
            Stáhnout DXF
          </a>
        </div>
        <DxfPlanCanvas fileUrl={plan.fileUrl} onMarkerClick={handleClick}>
          {markerOverlay}
        </DxfPlanCanvas>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-amber-900/40 bg-amber-950/20 p-6 text-sm text-amber-200">
      <p className="font-black uppercase tracking-wide text-amber-300">Náhled DWG není podporován</p>
      <p className="mt-2">
        DWG je uzavřený binární formát AutoCADu bez otevřené specifikace, proto jej nelze bezpečně vykreslit přímo v prohlížeči.
        Soubor je uložený a lze jej stáhnout. Pro náhled a 2D→3D převod exportujte výkres z CAD programu do PDF nebo DXF a nahrajte jej jako novou verzi.
      </p>
      <a href={blobUrl || plan.fileUrl} download={plan.fileName || 'vykres.dwg'} className="mt-4 inline-block rounded-2xl bg-amber-600 px-4 py-2 text-xs font-black uppercase text-white">
        Stáhnout DWG soubor
      </a>
    </div>
  );
}
