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

function getZoneTone(zone, selected) {
  if (selected) return 'border-amber-400 bg-amber-400/25 shadow-lg shadow-amber-500/30 z-20 text-amber-200';
  const dt = String(zone.ductType || '').toUpperCase();
  if (dt === 'RISER' || dt.includes('_UP') || dt.includes('_DOWN')) {
    return 'border-fuchsia-400 bg-fuchsia-500/25 hover:bg-fuchsia-400/35 z-15 text-fuchsia-200';
  }
  const sys = String(zone.systemType || 'PRIVOD').toUpperCase();
  if (sys === 'ODVOD' || sys === 'VYFUK') {
    return 'border-orange-400 bg-orange-500/20 hover:bg-orange-400/30 z-10 text-orange-200';
  }
  if (sys === 'CERSTVY') {
    return 'border-emerald-400 bg-emerald-500/20 hover:bg-emerald-400/30 z-10 text-emerald-200';
  }
  return 'border-sky-400 bg-sky-500/20 hover:bg-sky-400/30 z-10 text-sky-300';
}

function ZoneRect({ zone, selected, onSelect }) {
  const left = Math.min(Number(zone.x1), Number(zone.x2)) * 100;
  const top = Math.min(Number(zone.y1), Number(zone.y2)) * 100;
  const width = Math.max(1.2, Math.abs(Number(zone.x2) - Number(zone.x1)) * 100);
  const height = Math.max(1.2, Math.abs(Number(zone.y2) - Number(zone.y1)) * 100);
  const dim = zone.shape === 'ROUND'
    ? `Ø${zone.diameterMm || 315}`
    : `${zone.widthMm || 500}×${zone.heightMm || 300}`;
  const tone = getZoneTone(zone, selected);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(e) => { e.stopPropagation(); onSelect?.(zone); }}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); onSelect?.(zone); } }}
      title={`${zone.code} • ${zone.label} (${dim}, L=${zone.lengthMm || 0} mm, ${zone.heightRef || 'UK'} +${zone.mountHeightMm} mm)`}
      className={`absolute cursor-pointer rounded-md border-2 transition ${tone}`}
      style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }}
    >
      <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-slate-950/90 px-1.5 py-0.5 text-[10px] font-black border border-slate-700 shadow">
        {zone.code} • {dim} • {zone.heightRef || 'UK'} +{zone.mountHeightMm}
      </span>
    </div>
  );
}

export function PlanCanvas({
  plan,
  markers = [],
  zones = [],
  selectedZoneId = '',
  draftPointA = null,
  polylineNodes = [],
  calibDraft = { a: null, b: null },
  planWidthM = 16,
  planDepthM = 11,
  onZoneSelect,
  pageNumber,
  onPageCountChange,
  onCanvasClick,
  onCanvasHover,
  onVectorSnapReady,
  snapCandidate = null
}) {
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

  useEffect(() => () => {
    if (blobUrl && blobUrl.startsWith('blob:')) URL.revokeObjectURL(blobUrl);
  }, [blobUrl]);

  function handleClick(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const positionX = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const positionY = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    onCanvasClick?.({ positionX, positionY, pageNumber: pageNumber || 1, shiftKey: event.shiftKey });
  }

  function handleHover(event) {
    if (!onCanvasHover) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const positionX = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const positionY = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    onCanvasHover({ positionX, positionY, pageNumber: pageNumber || 1 });
  }

  const page = pageNumber || 1;
  const visibleMarkers = (Array.isArray(markers) ? markers : []).filter((m) => (m.pageNumber || 1) === page);
  const visibleZones = (Array.isArray(zones) ? zones : []).filter((z) => (z.pageNumber || 1) === page);
  const activePoly = (Array.isArray(polylineNodes) ? polylineNodes : []).filter((n) => (n.pageNumber || 1) === page);

  const overlay = (
    <>
      {visibleZones.map((zone) => (
        <ZoneRect key={zone.id} zone={zone} selected={zone.id === selectedZoneId} onSelect={onZoneSelect} />
      ))}

      {/* Rozkreslená Polyline trasa (P1 -> P2 -> P3...) s délkami úseků */}
      {activePoly.length > 0 && (
        <svg className="pointer-events-none absolute inset-0 z-30 h-full w-full" viewBox="0 0 1000 1000" preserveAspectRatio="none">
          {activePoly.length >= 2 && (
            <polyline
              fill="none"
              stroke="#22d3ee"
              strokeWidth="4"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={activePoly.map((p) => `${p.x * 1000},${p.y * 1000}`).join(' ')}
            />
          )}
        </svg>
      )}
      {activePoly.map((pt, idx) => {
        const nextPt = activePoly[idx + 1];
        const segLenM = nextPt
          ? Math.hypot((nextPt.x - pt.x) * planWidthM, (nextPt.y - pt.y) * planDepthM)
          : null;
        return (
          <div key={`poly-${idx}`}>
            <div
              className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 flex items-center gap-1"
              style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%` }}
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-cyan-500 text-[10px] font-black text-slate-950 shadow">
                P{idx + 1}
              </span>
              <span className="whitespace-nowrap rounded bg-slate-950/90 px-1 py-0.5 text-[9px] font-mono font-bold text-cyan-300 border border-cyan-500/50">
                UK +{pt.mountHeightMm}
              </span>
            </div>
            {segLenM != null && (
              <span
                className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 rounded bg-cyan-600 px-1.5 py-0.5 text-[10px] font-mono font-black text-white shadow"
                style={{ left: `${((pt.x + nextPt.x) / 2) * 100}%`, top: `${((pt.y + nextPt.y) / 2) * 100}%` }}
              >
                {segLenM.toFixed(2)} m
              </span>
            )}
          </div>
        );
      })}

      {/* 2D Kalibrační čára A - B */}
      {calibDraft?.a && calibDraft?.b && (
        <svg className="pointer-events-none absolute inset-0 z-30 h-full w-full" viewBox="0 0 1000 1000" preserveAspectRatio="none">
          <line
            x1={calibDraft.a.x * 1000}
            y1={calibDraft.a.y * 1000}
            x2={calibDraft.b.x * 1000}
            y2={calibDraft.b.y * 1000}
            stroke="#f59e0b"
            strokeWidth="4"
            strokeDasharray="12 6"
          />
        </svg>
      )}
      {calibDraft?.a && (
        <div
          className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-sky-600 text-[10px] font-black text-white shadow-lg"
          style={{ left: `${calibDraft.a.x * 100}%`, top: `${calibDraft.a.y * 100}%` }}
        >
          A
        </div>
      )}
      {calibDraft?.b && (
        <div
          className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-amber-500 text-[10px] font-black text-slate-950 shadow-lg"
          style={{ left: `${calibDraft.b.x * 100}%`, top: `${calibDraft.b.y * 100}%` }}
        >
          B
        </div>
      )}

      {draftPointA && (draftPointA.pageNumber || 1) === page && (
        <div
          className="pointer-events-none absolute z-30 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1"
          style={{ left: `${draftPointA.positionX * 100}%`, top: `${draftPointA.positionY * 100}%` }}
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-amber-500 text-[10px] font-black text-slate-950 shadow-lg">A</span>
          <span className="whitespace-nowrap rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-black text-slate-950 shadow">
            Klikněte bod B (druhý roh zóny)
          </span>
        </div>
      )}
      {snapCandidate && (
        <div
          className="pointer-events-none absolute z-40 -translate-x-1/2 -translate-y-1/2"
          style={{ left: snapCandidate.x * 100 + '%', top: snapCandidate.y * 100 + '%' }}
        >
          <span className={'block h-3.5 w-3.5 border-2 shadow-lg ' + (snapCandidate.kind === 'endpoint' ? 'border-emerald-400 bg-emerald-400/25' : 'rotate-45 border-cyan-400 bg-cyan-400/25')} />
        </div>
      )}
      {visibleMarkers.map((marker) => <MarkerPin key={marker.id} marker={marker} />)}
    </>
  );

  if (plan.format === 'IMAGE') {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-950/90 px-3 py-2 text-xs">
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setImgZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))} className="rounded-lg border border-slate-700 px-2 py-1 font-bold text-slate-200">−</button>
            <span className="min-w-[44px] text-center font-mono text-slate-300">{Math.round(imgZoom * 100)}%</span>
            <button type="button" onClick={() => setImgZoom((z) => Math.min(8, Number((z + 0.25).toFixed(2))))} className="rounded-lg border border-slate-700 px-2 py-1 font-bold text-slate-200">+</button>
            <button type="button" onClick={() => setImgZoom(1)} className="rounded-lg border border-slate-700 px-2 py-1 text-slate-300">100%</button>
            <button type="button" onClick={() => setImgZoom(4)} className="rounded-lg border border-slate-700 px-2 py-1 text-slate-300">400%</button>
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
            {overlay}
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
        onMarkerHover={handleHover}
        onVectorSnapReady={onVectorSnapReady}
      >
        {overlay}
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
          {overlay}
        </DxfPlanCanvas>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-amber-900/40 bg-amber-950/20 p-6 text-sm text-amber-200">
      <p className="font-black uppercase tracking-wide text-amber-300">Náhled DWG není podporován</p>
      <p className="mt-2">
        DWG je uzavřený binární formát AutoCADu bez otevřené specifikace. Exportujte výkres do PDF nebo DXF a nahrajte jej jako novou verzi.
      </p>
      <a href={blobUrl || plan.fileUrl} download={plan.fileName || 'vykres.dwg'} className="mt-4 inline-block rounded-2xl bg-amber-600 px-4 py-2 text-xs font-black uppercase text-white">
        Stáhnout DWG soubor
      </a>
    </div>
  );
}
