import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client.js';
import { PlanCanvas } from './PlanCanvas.jsx';
import { PlanUploadForm } from './PlanUploadForm.jsx';
import { DISCIPLINE_LABELS, FORMAT_LABELS, PLAN_DISCIPLINES } from './planFormat.js';
import { fileToDataUrl } from './fileToDataUrl.js';
import { extractVztSpecsFromPlanZone } from './planZoneExtractor.js';
import { buildPlanZoneBom, bomToCsv, DUCT_TYPE_LABELS, SYSTEM_LABELS } from './planZoneBom.js';
import { buildZonesFromPolyline, computeCalibrationFromPoints, snapOrthoPoint } from './planPolylineRoute.js';
import { planZonesToRouteElements, sendElementsToCalculator } from '../vzt/vztBridge.js';
import { findNearestCadSnap } from './pdfVectorSnap.js';
import { convertPlanZonesTo3DElements } from '../ifc/plan2dTo3d.js';

const LazyIfc3DViewer = lazy(() => import('../ifc/Ifc3DViewer.jsx').then((m) => ({ default: m.Ifc3DViewer })));

const EXTRA_DUCT_LABELS = {
  ...DUCT_TYPE_LABELS,
  RISER: 'Stoupačka / Svod (svislé)',
  ELBOW_90_UP: 'Koleno 90° nahoru ↑',
  ELBOW_90_DOWN: 'Koleno 90° dolů ↓',
  ELBOW_45_UP: 'Koleno 45° nahoru ↗',
  ELBOW_45_DOWN: 'Koleno 45° dolů ↘'
};

function makeEmptyZoneForm(nextIndex = 1, coords = null) {
  return {
    id: null,
    x1: coords?.x1 ?? 0.2,
    y1: coords?.y1 ?? 0.2,
    x2: coords?.x2 ?? 0.4,
    y2: coords?.y2 ?? 0.35,
    pageNumber: coords?.pageNumber || 1,
    code: `P-${String(nextIndex).padStart(2, '0')}`,
    label: 'Hlavní VZT trasa',
    discipline: 'VZT',
    systemType: 'PRIVOD',
    ductType: 'STRAIGHT',
    shape: 'RECTANGULAR',
    widthMm: 500,
    heightMm: 300,
    diameterMm: 315,
    lengthMm: 2000,
    insulationMm: 0,
    directionDeg: coords?.directionDeg ?? 0,
    mountHeightMm: 2800,
    heightRef: 'UK',
    ceilingHeightMm: 3400,
    distWallLeftMm: '',
    distWallRightMm: '',
    distWallBackMm: 300,
    distWallFrontMm: '',
    note: ''
  };
}

function calcZonePreview(form) {
  const isRound = form.shape === 'ROUND';
  const hMm = isRound ? Number(form.diameterMm) || 315 : Number(form.heightMm) || 300;
  const wMm = isRound ? Number(form.diameterMm) || 315 : Number(form.widthMm) || 500;
  const lM = Math.max(0.1, (Number(form.lengthMm) || 2000) / 1000);
  const mount = Number(form.mountHeightMm) || 0;
  const ref = form.heightRef || 'UK';
  const osa = ref === 'UK' ? mount + hMm / 2 : ref === 'OK' ? mount - hMm / 2 : mount;
  const uk = Math.round(osa - hMm / 2);
  const ok = Math.round(osa + hMm / 2);
  const ceil = Number(form.ceilingHeightMm) || 3400;
  const hanger = ceil - ok;
  const area = isRound ? Math.PI * (wMm / 1000) * lM : 2 * ((wMm + hMm) / 1000) * lM;
  return {
    uk,
    osa: Math.round(osa),
    ok,
    hanger,
    collisionCeiling: hanger < 0,
    areaM2: Number(area.toFixed(2)),
    weightKg: Number((area * (isRound ? 6.5 : 7.8)).toFixed(1))
  };
}

export function PlanViewerPage({ db, token, onNavigateTab = () => {} }) {
  const projects = db?.projects || [];
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [pageNumber, setPageNumber] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [markers, setMarkers] = useState([]);
  const [zones, setZones] = useState([]);
  const [busy, setBusy] = useState(false);

  // Nástroje: 'polyline' | 'calibrate' | 'zone' | 'marker'
  const [toolMode, setToolMode] = useState('polyline');
  const [draftPointA, setDraftPointA] = useState(null);
  const [zoneForm, setZoneForm] = useState(null);
  const [savingZone, setSavingZone] = useState(false);
  const [autoSaveZone, setAutoSaveZone] = useState(true);
  const [useAiVision, setUseAiVision] = useState(true);
  const [planScaleDenom, setPlanScaleDenom] = useState(100);
  const [extractingZone, setExtractingZone] = useState(false);
  const [lastExtractInfo, setLastExtractInfo] = useState(null);

  // Polyline trasa (P1 -> P2 -> P3...)
  const [polylineNodes, setPolylineNodes] = useState([]);
  const [polyOrtho, setPolyOrtho] = useState(true);
  const [polyConfig, setPolyConfig] = useState({
    systemType: 'PRIVOD',
    shape: 'RECTANGULAR',
    widthMm: 500,
    heightMm: 300,
    diameterMm: 250,
    mountHeightMm: 2800,
    ceilingHeightMm: 3400,
    insulationMm: 0
  });
  const [savingPolyline, setSavingPolyline] = useState(false);

  // 2D Kalibrace měřítka A-B (ukládá se do DB výkresu a sdílí s 3D podkladem)
  const [calibDraft, setCalibDraft] = useState({ a: null, b: null });
  const [calibRealM, setCalibRealM] = useState('5');
  const [savingCalib, setSavingCalib] = useState(false);
  const [cadSnapEnabled, setCadSnapEnabled] = useState(true);
  const [cadSnapPoints, setCadSnapPoints] = useState([]);
  const [hoverSnap, setHoverSnap] = useState(null);
  const [splitView3D, setSplitView3D] = useState(false);

  const handleVectorSnapReady = useCallback((pts) => {
    setCadSnapPoints(Array.isArray(pts) ? pts : []);
  }, []);

  const handleCanvasHover = useCallback(({ positionX, positionY }) => {
    if (!cadSnapEnabled || !cadSnapPoints.length || (toolMode !== 'polyline' && toolMode !== 'calibrate')) {
      setHoverSnap(null);
      return;
    }
    setHoverSnap(findNearestCadSnap({ x: positionX, y: positionY }, cadSnapPoints, { radiusNorm: 0.015 }));
  }, [cadSnapEnabled, cadSnapPoints, toolMode]);

  async function loadPlans() {
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams();
      if (projectFilter) query.set('projectId', projectFilter);
      if (disciplineFilter) query.set('discipline', disciplineFilter);
      const suffix = query.toString() ? `?${query.toString()}` : '';
      const result = await api.get(`plans${suffix}`, token);
      const rows = Array.isArray(result) ? result : [];
      setPlans(rows);
      setSelectedId((current) => (rows.some((item) => item.id === current) ? current : rows[0]?.id || ''));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPlans();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, projectFilter, disciplineFilter]);

  const selectedPlan = useMemo(() => plans.find((item) => item.id === selectedId) || null, [plans, selectedId]);
  const bom = useMemo(() => buildPlanZoneBom(zones), [zones]);

  // Efektivní rozměry výkresu v metrech (uložená DB kalibrace má vždy přednost)
  const planWidthM = useMemo(() => {
    if (selectedPlan?.calibratedWidthM > 0) return Number(selectedPlan.calibratedWidthM);
    return Number((18 * ((Number(planScaleDenom) || 100) / 100)).toFixed(2));
  }, [selectedPlan?.calibratedWidthM, planScaleDenom]);

  const planDepthM = useMemo(() => {
    if (selectedPlan?.calibratedDepthM > 0) return Number(selectedPlan.calibratedDepthM);
    return Number((planWidthM * 0.707).toFixed(2));
  }, [selectedPlan?.calibratedDepthM, planWidthM]);

  useEffect(() => {
    setPageNumber(1);
    setPageCount(1);
    setMarkers([]);
    setZones([]);
    setDraftPointA(null);
    setPolylineNodes([]);
    setCalibDraft({ a: null, b: null });
    setZoneForm(null);
    setLastExtractInfo(null);
    setCadSnapPoints([]);
    setHoverSnap(null);
    if (!selectedPlan) return;
    if (selectedPlan.scaleDenom) setPlanScaleDenom(Number(selectedPlan.scaleDenom));
    api.get(`plans/${selectedPlan.id}/markers`, token)
      .then((result) => setMarkers(Array.isArray(result) ? result : []))
      .catch(() => setMarkers([]));
    api.get(`plans/${selectedPlan.id}/zones`, token)
      .then((result) => setZones(Array.isArray(result) ? result : []))
      .catch(() => setZones([]));
  }, [selectedPlan?.id, token]);

  async function handleUpload(payload) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const created = await api.post('plans', token, payload);
      setMessage(`Výkres „${created.title}“ byl nahrán.`);
      await loadPlans();
      setSelectedId(created.id);
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadVersion(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !selectedPlan) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const fileUrl = await fileToDataUrl(file);
      const created = await api.post(`plans/${selectedPlan.id}/versions`, token, {
        fileUrl,
        fileName: file.name,
        fileSizeBytes: file.size
      });
      setMessage(`Nová verze (v${created.version}) výkresu byla nahrána.`);
      await loadPlans();
      setSelectedId(created.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive(plan) {
    setError('');
    setMessage('');
    try {
      await api.post(`plans/${plan.id}/archive`, token, {});
      setMessage(`Výkres „${plan.title}“ byl archivován.`);
      await loadPlans();
    } catch (err) {
      setError(err.message);
    }
  }

  function handleOpenIn3D(autoConvert = false, zoneIds = null) {
    if (!selectedPlan) return;
    try {
      sessionStorage.setItem('zoompro:pending-plan-3d', JSON.stringify({
        planId: selectedPlan.id,
        projectId: selectedPlan.projectId,
        autoConvert,
        ...(Array.isArray(zoneIds) && zoneIds.length ? { zoneIds } : {})
      }));
      sessionStorage.setItem('zoompro:scenes3d:selected', 'bim');
    } catch { /* ignore storage quota */ }
    onNavigateTab('scenes-3d');
  }

  function handleSendZonesToCalculator() {
    if (!zones.length) return;
    sendElementsToCalculator(planZonesToRouteElements(zones), {
      source: 'Výkresy (2D zóny / Polyline)',
      title: selectedPlan?.title || 'Označené zóny výkresu',
      flowM3h: 2500
    });
    onNavigateTab('kalkulacka');
  }

  function handleExportBomCsv() {
    if (!zones.length) return;
    const csv = bomToCsv(bom, selectedPlan?.title || 'vykres');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vzt-vypis-materialu-${(selectedPlan?.title || 'vykres').replace(/[^a-z0-9_-]+/gi, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleSaveCalibration() {
    if (!selectedPlan || !calibDraft.a || !calibDraft.b) return;
    const realM = Number(String(calibRealM).replace(',', '.'));
    const aspect = planDepthM / Math.max(0.5, planWidthM);
    const cal = computeCalibrationFromPoints(calibDraft.a, calibDraft.b, realM, aspect);
    if (!cal) {
      setError('Zadejte platnou reálnou vzdálenost v metrech a označte 2 odlišné body A–B.');
      return;
    }
    setSavingCalib(true);
    setError('');
    try {
      const updated = await api.patch(`plans/${selectedPlan.id}/calibration`, token, {
        calibratedWidthM: cal.calibratedWidthM,
        calibratedDepthM: cal.calibratedDepthM,
        scaleDenom: Number(planScaleDenom) || 100
      });
      setPlans((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setCalibDraft({ a: null, b: null });
      setToolMode('polyline');
      setMessage(`Měřítko uloženo do DB (${cal.calibratedWidthM} × ${cal.calibratedDepthM} m) — sdíleno s 2D Polyline, BOM i 3D podkladem.`);
    } catch (err) {
      setError(`Chyba ukládání kalibrace: ${err?.message || err}`);
    } finally {
      setSavingCalib(false);
    }
  }

  async function handleFinishPolyline() {
    if (!selectedPlan || polylineNodes.length < 2) return;
    setSavingPolyline(true);
    setError('');
    try {
      const built = buildZonesFromPolyline(polylineNodes, {
        widthM: planWidthM,
        depthM: planDepthM,
        pageNumber,
        discipline: ['VZT', 'VODA', 'TOPENI', 'ELEKTRO'].includes(selectedPlan.discipline) ? selectedPlan.discipline : 'VZT',
        systemType: polyConfig.systemType,
        insulationMm: Number(polyConfig.insulationMm) || 0,
        ceilingHeightMm: Number(polyConfig.ceilingHeightMm) || 3400,
        nextIndex: zones.length + 1
      });
      const createdList = [];
      for (const item of built) {
        const saved = await api.post(`plans/${selectedPlan.id}/zones`, token, item);
        createdList.push(saved);
      }
      setZones((prev) => [...prev, ...createdList]);
      setPolylineNodes([]);
      setMessage(`Trasa z Polyline uložena (${createdList.length} položek: rovné úseky + automatická kolena/stoupačky/přechody). Klikněte „Převést zóny do 3D“.`);
    } catch (err) {
      setError(`Chyba uložení Polyline trasy: ${err?.message || err}`);
    } finally {
      setSavingPolyline(false);
    }
  }

  async function handleCanvasClick({ positionX, positionY, pageNumber: clickPage, shiftKey }) {
    if (!selectedPlan) return;
    let snapX = positionX;
    let snapY = positionY;
    if (cadSnapEnabled && cadSnapPoints.length && (toolMode === 'polyline' || toolMode === 'calibrate')) {
      const hit = findNearestCadSnap({ x: positionX, y: positionY }, cadSnapPoints, { radiusNorm: 0.015 });
      if (hit) {
        snapX = hit.x;
        snapY = hit.y;
      }
    }

    // 1) Režim 2D Kalibrace měřítka A-B
    if (toolMode === 'calibrate') {
      if (!calibDraft.a || (calibDraft.a && calibDraft.b)) {
        setCalibDraft({ a: { x: snapX, y: snapY }, b: null });
        setMessage('Bod A kalibrace označen. Klikněte bod B na druhém konci známé kóty.');
      } else {
        setCalibDraft((prev) => ({ ...prev, b: { x: snapX, y: snapY } }));
        setMessage('Body A–B označeny. Zadejte reálnou vzdálenost v metrech a klikněte „Uložit měřítko do DB“.');
      }
      return;
    }

    // 2) Režim Polyline trasy (P1 -> P2 -> P3...)
    if (toolMode === 'polyline') {
      const prevPt = polylineNodes[polylineNodes.length - 1] || null;
      const snapped = snapOrthoPoint(prevPt, { x: snapX, y: snapY }, {
        widthM: planWidthM,
        depthM: planDepthM,
        enabled: polyOrtho || Boolean(shiftKey)
      });
      const node = {
        x: snapped.x,
        y: snapped.y,
        pageNumber: clickPage,
        shape: polyConfig.shape,
        widthMm: Number(polyConfig.widthMm) || 500,
        heightMm: Number(polyConfig.heightMm) || 300,
        diameterMm: Number(polyConfig.diameterMm) || 250,
        mountHeightMm: Number(polyConfig.mountHeightMm) || 2800
      };
      setPolylineNodes((prev) => [...prev, node]);
      setMessage(`Bod P${polylineNodes.length + 1} přidán (UK +${node.mountHeightMm} mm). Pro stoupačku změňte výšku UK před dalším bodem.`);
      return;
    }

    // 3) Režim obdélníkové zóny + AI Vision výpis
    if (toolMode === 'zone') {
      if (!draftPointA) {
        setDraftPointA({ positionX, positionY, pageNumber: clickPage });
        setMessage('Bod A označen. Klikněte druhý roh (bod B) — spustí se výpis.');
        return;
      }
      const coords = {
        x1: Math.min(draftPointA.positionX, positionX),
        y1: Math.min(draftPointA.positionY, positionY),
        x2: Math.max(draftPointA.positionX, positionX),
        y2: Math.max(draftPointA.positionY, positionY),
        pageNumber: clickPage
      };
      setDraftPointA(null);
      setExtractingZone(true);
      setError('');
      setMessage(useAiVision ? 'AI Vision analyzuje výřez (kulaté/hranaté potrubí, redukce, kolena, délky, výšky)…' : 'Čtu vektorové kóty ze zóny…');
      try {
        const extracted = await extractVztSpecsFromPlanZone(selectedPlan, coords, {
          nextIndex: zones.length + 1,
          scaleDenom: Number(planScaleDenom) || 100,
          token,
          useAiVision
        });
        setLastExtractInfo({
          method: extracted.method,
          summary: extracted.summary || '',
          detectedCount: extracted.detectedCount,
          rawTexts: extracted.rawTexts || []
        });

        if (autoSaveZone && extracted.items.length > 0) {
          const createdList = [];
          for (const item of extracted.items) {
            const saved = await api.post(`plans/${selectedPlan.id}/zones`, token, item);
            createdList.push(saved);
          }
          setZones((prev) => [...prev, ...createdList]);
          setZoneForm(null);
          setMessage(`Výpis (${extracted.method}): přidáno ${createdList.length} položek.`);
        } else if (extracted.items.length > 0) {
          const first = extracted.items[0];
          setZoneForm({
            id: null,
            ...first,
            widthMm: first.widthMm ?? 500,
            heightMm: first.heightMm ?? 300,
            diameterMm: first.diameterMm ?? 315,
            distWallLeftMm: first.distWallLeftMm ?? '',
            distWallRightMm: first.distWallRightMm ?? '',
            distWallBackMm: first.distWallBackMm ?? '',
            distWallFrontMm: first.distWallFrontMm ?? ''
          });
        }
      } catch (err) {
        setError(`Automatický výpis zóny selhal: ${err?.message || err}`);
        setZoneForm(makeEmptyZoneForm(zones.length + 1, coords));
      } finally {
        setExtractingZone(false);
      }
      return;
    }

    // 4) Režim značky (!)
    const text = window.prompt('Text značky na výkresu:');
    if (!text) return;
    try {
      const marker = await api.post(`plans/${selectedPlan.id}/markers`, token, { positionX, positionY, pageNumber: clickPage, text });
      setMarkers((current) => [...current, marker]);
    } catch (err) {
      setError(err.message);
    }
  }

  function handleSelectExistingZone(zone) {
    setDraftPointA(null);
    setZoneForm({
      id: zone.id,
      x1: zone.x1,
      y1: zone.y1,
      x2: zone.x2,
      y2: zone.y2,
      pageNumber: zone.pageNumber || 1,
      code: zone.code || '',
      label: zone.label || '',
      discipline: zone.discipline || 'VZT',
      systemType: zone.systemType || 'PRIVOD',
      ductType: zone.ductType || 'STRAIGHT',
      shape: zone.shape || 'RECTANGULAR',
      widthMm: zone.widthMm ?? 500,
      heightMm: zone.heightMm ?? 300,
      diameterMm: zone.diameterMm ?? 315,
      lengthMm: zone.lengthMm ?? 2000,
      insulationMm: zone.insulationMm ?? 0,
      directionDeg: zone.directionDeg ?? 0,
      mountHeightMm: zone.mountHeightMm ?? 2800,
      heightRef: zone.heightRef || 'UK',
      ceilingHeightMm: zone.ceilingHeightMm ?? 3400,
      distWallLeftMm: zone.distWallLeftMm ?? '',
      distWallRightMm: zone.distWallRightMm ?? '',
      distWallBackMm: zone.distWallBackMm ?? '',
      distWallFrontMm: zone.distWallFrontMm ?? '',
      note: zone.note || ''
    });
  }

  async function handleSaveZone(e) {
    e.preventDefault();
    if (!selectedPlan || !zoneForm) return;
    setSavingZone(true);
    setError('');
    setMessage('');
    try {
      const numOrNull = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
      const payload = {
        x1: Number(zoneForm.x1),
        y1: Number(zoneForm.y1),
        x2: Number(zoneForm.x2),
        y2: Number(zoneForm.y2),
        pageNumber: Number(zoneForm.pageNumber) || 1,
        code: zoneForm.code.trim(),
        label: zoneForm.label.trim(),
        discipline: zoneForm.discipline,
        systemType: zoneForm.systemType,
        ductType: zoneForm.ductType,
        shape: zoneForm.shape,
        widthMm: zoneForm.shape === 'ROUND' ? null : Number(zoneForm.widthMm),
        heightMm: zoneForm.shape === 'ROUND' ? null : Number(zoneForm.heightMm),
        diameterMm: zoneForm.shape === 'ROUND' ? Number(zoneForm.diameterMm) : null,
        lengthMm: Number(zoneForm.lengthMm),
        insulationMm: Number(zoneForm.insulationMm) || 0,
        directionDeg: Number(zoneForm.directionDeg) || 0,
        mountHeightMm: Number(zoneForm.mountHeightMm),
        heightRef: zoneForm.heightRef,
        ceilingHeightMm: Number(zoneForm.ceilingHeightMm),
        distWallLeftMm: numOrNull(zoneForm.distWallLeftMm),
        distWallRightMm: numOrNull(zoneForm.distWallRightMm),
        distWallBackMm: numOrNull(zoneForm.distWallBackMm),
        distWallFrontMm: numOrNull(zoneForm.distWallFrontMm),
        note: zoneForm.note || ''
      };

      if (zoneForm.id) {
        const updated = await api.patch(`plans/zones/${zoneForm.id}`, token, payload);
        setZones((prev) => prev.map((z) => (z.id === updated.id ? updated : z)));
        setMessage(`Pozice ${updated.code} aktualizována.`);
      } else {
        const created = await api.post(`plans/${selectedPlan.id}/zones`, token, payload);
        setZones((prev) => [...prev, created]);
        setMessage(`Pozice ${created.code} uložena.`);
      }
      setZoneForm(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingZone(false);
    }
  }

  async function handleDeleteZone(zoneId) {
    if (!window.confirm('Smazat označenou VZT pozici?')) return;
    setError('');
    try {
      await api.del(`plans/zones/${zoneId}`, token);
      setZones((prev) => prev.filter((z) => z.id !== zoneId));
      if (zoneForm?.id === zoneId) setZoneForm(null);
      setMessage('Označená pozice byla smazána.');
    } catch (err) {
      setError(err.message);
    }
  }

  const preview = zoneForm ? calcZonePreview(zoneForm) : null;

  const split3dElements = useMemo(() => {
    if (!splitView3D || !zones.length) return [];
    return convertPlanZonesTo3DElements(zones, {
      widthM: planWidthM,
      depthM: planDepthM,
      planId: selectedPlan?.id || null,
      labelPrefix: selectedPlan?.title?.slice(0, 16) || 'Trasa'
    }).elements;
  }, [splitView3D, zones, planWidthM, planDepthM, selectedPlan?.id, selectedPlan?.title]);

  const selectedSplitGuid = useMemo(() => {
    if (!zoneForm?.id || !split3dElements.length) return null;
    return split3dElements.find((e) => e.zoneId === zoneForm.id)?.guid || null;
  }, [zoneForm?.id, split3dElements]);

  return (
    <div className="space-y-6">
      <section className="grid gap-6 2xl:grid-cols-[380px_minmax(0,1fr)]">
        <div className="space-y-4">
          <PlanUploadForm projects={projects} onUpload={handleUpload} busy={busy} />

          <div className="space-y-3 rounded-3xl border border-slate-800 bg-slate-900 p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-amber-400">Výkresy</h3>
              <button onClick={loadPlans} className="rounded-xl border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300">Obnovit</button>
            </div>

            <div className="grid gap-2 md:grid-cols-2">
              <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className="rounded-2xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white outline-none">
                <option value="">Všechny projekty</option>
                {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select>
              <select value={disciplineFilter} onChange={(e) => setDisciplineFilter(e.target.value)} className="rounded-2xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white outline-none">
                <option value="">Všechny disciplíny</option>
                {PLAN_DISCIPLINES.map((key) => <option key={key} value={key}>{DISCIPLINE_LABELS[key]}</option>)}
              </select>
            </div>

            {loading && <div className="rounded-2xl border border-slate-800 bg-slate-950 px-4 py-3 text-xs text-slate-400">Načítám výkresy…</div>}
            {!loading && !plans.length && <div className="rounded-2xl border border-slate-800 bg-slate-950 px-4 py-6 text-xs text-slate-500">Zatím nejsou nahrané žádné výkresy.</div>}

            <div className="space-y-2">
              {plans.map((plan) => (
                <article
                  key={plan.id}
                  onClick={() => setSelectedId(plan.id)}
                  className={`cursor-pointer rounded-2xl border p-3 transition ${selectedId === plan.id ? 'border-blue-700 bg-blue-950/20' : 'border-slate-800 bg-slate-950 hover:border-slate-700'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-black text-white">{plan.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {DISCIPLINE_LABELS[plan.discipline] || plan.discipline} • {FORMAT_LABELS[plan.format] || plan.format} • v{plan.version}
                        {plan.calibratedWidthM ? ` • ${Number(plan.calibratedWidthM).toFixed(1)}×${Number(plan.calibratedDepthM).toFixed(1)} m` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(event) => { event.stopPropagation(); handleArchive(plan); }}
                      className="rounded-lg border border-slate-700 px-2 py-1 text-[10px] font-bold text-slate-400 hover:text-rose-300"
                    >
                      Archivovat
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-3xl border border-slate-800 bg-slate-900 p-5">
          {message && <div className="rounded-2xl border border-emerald-900 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-300">{message}</div>}
          {error && <div className="rounded-2xl border border-rose-900 bg-rose-950/40 px-4 py-3 text-sm text-rose-300">{error}</div>}

          {!selectedPlan && <div className="rounded-2xl border border-slate-800 bg-slate-950 p-10 text-center text-sm text-slate-500">Vyberte nebo nahrajte výkres pro náhled.</div>}

          {selectedPlan && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xl font-black text-white">{selectedPlan.title}</h3>
                  <p className="text-xs text-slate-500">
                    {DISCIPLINE_LABELS[selectedPlan.discipline] || selectedPlan.discipline} • {FORMAT_LABELS[selectedPlan.format] || selectedPlan.format} • verze {selectedPlan.version}
                    {' • '}
                    <span className={selectedPlan.calibratedWidthM ? 'text-emerald-400 font-bold' : 'text-amber-300'}>
                      {selectedPlan.calibratedWidthM ? `Kalibrováno (DB): ${planWidthM} × ${planDepthM} m` : `Odhad 1:${planScaleDenom} (${planWidthM} × ${planDepthM} m)`}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedPlan.format !== 'DWG' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleOpenIn3D(true)}
                        className="rounded-xl bg-sky-600 px-3 py-2 text-xs font-black text-white shadow-lg shadow-sky-600/20 hover:bg-sky-500"
                      >
                        {zones.length > 0 ? `Převést zóny do 3D (${zones.length})` : 'Převést 2D → 3D (BIM / IFC)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenIn3D(false)}
                        className="rounded-xl border border-sky-500/40 bg-sky-950/30 px-3 py-2 text-xs font-bold text-sky-200 hover:bg-sky-900/40"
                      >
                        Otevřít jako 3D podklad
                      </button>
                    </>
                  )}
                  <label className="cursor-pointer rounded-xl border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800">
                    Nahrát novou verzi
                    <input type="file" accept=".pdf,.dxf,.dwg,image/*" onChange={handleUploadVersion} className="hidden" />
                  </label>
                </div>
              </div>

              {/* Lišta nástrojů: Polyline trasa | Kalibrace měřítka | Zóna + AI | Značka */}
              <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-950 p-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { setToolMode('polyline'); setDraftPointA(null); setCalibDraft({ a: null, b: null }); }}
                    className={`rounded-xl px-3 py-1.5 font-black transition ${toolMode === 'polyline' ? 'bg-cyan-500 text-slate-950' : 'border border-slate-700 text-slate-300 hover:bg-slate-800'}`}
                  >
                    Trasa (Polyline P1→P2→P3)
                  </button>
                  <button
                    type="button"
                    onClick={() => { setToolMode('calibrate'); setDraftPointA(null); setPolylineNodes([]); }}
                    className={`rounded-xl px-3 py-1.5 font-bold transition ${toolMode === 'calibrate' ? 'bg-amber-500 text-slate-950' : 'border border-slate-700 text-slate-300 hover:bg-slate-800'}`}
                  >
                    Kalibrace měřítka (A–B)
                  </button>
                  <button
                    type="button"
                    onClick={() => { setToolMode('zone'); setPolylineNodes([]); setCalibDraft({ a: null, b: null }); }}
                    className={`rounded-xl px-3 py-1.5 font-bold transition ${toolMode === 'zone' ? 'bg-sky-600 text-white' : 'border border-slate-700 text-slate-300 hover:bg-slate-800'}`}
                  >
                    Zóna + AI Výpis (A→B)
                  </button>
                  <button
                    type="button"
                    onClick={() => { setToolMode('marker'); setDraftPointA(null); setPolylineNodes([]); }}
                    className={`rounded-xl px-3 py-1.5 font-bold transition ${toolMode === 'marker' ? 'bg-rose-600 text-white' : 'border border-slate-700 text-slate-300 hover:bg-slate-800'}`}
                  >
                    Značka (!)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitView3D((v) => !v)}
                    className={'rounded-xl px-3 py-1.5 font-black transition ' + (splitView3D ? 'bg-indigo-500 text-white shadow-lg shadow-indigo-500/30' : 'border border-indigo-500/50 bg-indigo-950/30 text-indigo-300 hover:bg-indigo-900/40')}
                  >
                    {splitView3D ? 'Splitview 2D | 3D ON' : 'Splitview 2D | 3D'}
                  </button>
                  {selectedPlan.format === 'PDF' && (
                    <label className="flex items-center gap-1 rounded-xl border border-emerald-700/50 bg-emerald-950/30 px-2.5 py-1 text-[11px] font-bold text-emerald-300 cursor-pointer" title="Magnetické přichycení bodů na vektorové rohy a středy čar v CAD PDF">
                      <input type="checkbox" checked={cadSnapEnabled} onChange={(e) => setCadSnapEnabled(e.target.checked)} className="accent-emerald-500" />
                      CAD OSNAP ({cadSnapPoints.length})
                    </label>
                  )}
                  <label className="ml-auto flex items-center gap-1 text-[11px] text-slate-300">
                    <span>Měřítko:</span>
                    <select
                      value={planScaleDenom}
                      onChange={(e) => setPlanScaleDenom(Number(e.target.value))}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-white"
                    >
                      <option value={25}>1:25</option>
                      <option value={50}>1:50</option>
                      <option value={100}>1:100</option>
                      <option value={150}>1:150</option>
                      <option value={200}>1:200</option>
                    </select>
                  </label>
                </div>

                {/* Parametry pro Polyline trasu */}
                {toolMode === 'polyline' && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2">
                    <select value={polyConfig.systemType} onChange={(e) => setPolyConfig({ ...polyConfig, systemType: e.target.value })} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-white">
                      {Object.entries(SYSTEM_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <select value={polyConfig.shape} onChange={(e) => setPolyConfig({ ...polyConfig, shape: e.target.value })} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-white">
                      <option value="RECTANGULAR">Hranaté</option>
                      <option value="ROUND">SPIRO (Ø)</option>
                    </select>
                    {polyConfig.shape === 'ROUND' ? (
                      <label className="flex items-center gap-1 text-slate-400">
                        Ø <input type="number" step="10" min="63" value={polyConfig.diameterMm} onChange={(e) => setPolyConfig({ ...polyConfig, diameterMm: Number(e.target.value) })} className="w-16 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-white" />
                      </label>
                    ) : (
                      <>
                        <label className="flex items-center gap-1 text-slate-400">
                          A <input type="number" step="50" min="80" value={polyConfig.widthMm} onChange={(e) => setPolyConfig({ ...polyConfig, widthMm: Number(e.target.value) })} className="w-16 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-white" />
                        </label>
                        <label className="flex items-center gap-1 text-slate-400">
                          B <input type="number" step="50" min="80" value={polyConfig.heightMm} onChange={(e) => setPolyConfig({ ...polyConfig, heightMm: Number(e.target.value) })} className="w-16 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-white" />
                        </label>
                      </>
                    )}
                    <label className="flex items-center gap-1 text-emerald-300 font-bold" title="Změnou UK mezi body automaticky vložíte svislou stoupačku / svod">
                      UK+ <input type="number" step="100" value={polyConfig.mountHeightMm} onChange={(e) => setPolyConfig({ ...polyConfig, mountHeightMm: Number(e.target.value) })} className="w-20 rounded border border-emerald-700/60 bg-slate-900 px-1.5 py-1 font-mono text-white" /> mm
                    </label>
                    <label className="flex items-center gap-1 text-slate-300 cursor-pointer">
                      <input type="checkbox" checked={polyOrtho} onChange={(e) => setPolyOrtho(e.target.checked)} className="accent-cyan-500" />
                      Ortho 0°/45°/90°
                    </label>
                    {polylineNodes.length > 0 && (
                      <div className="ml-auto flex items-center gap-1.5">
                        <span className="font-mono text-cyan-300">Uzly: {polylineNodes.length}</span>
                        <button type="button" onClick={() => setPolylineNodes((prev) => prev.slice(0, -1))} className="rounded-lg border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800">Zpět bod</button>
                        <button type="button" onClick={() => setPolylineNodes([])} className="rounded-lg border border-rose-800/60 px-2 py-1 text-rose-300 hover:bg-rose-950/40">Zrušit</button>
                        {polylineNodes.length >= 2 && (
                          <button
                            type="button"
                            disabled={savingPolyline}
                            onClick={handleFinishPolyline}
                            className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1 font-black text-white disabled:opacity-50"
                          >
                            {savingPolyline ? 'Ukládám…' : 'Dokončit a uložit trasu'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Panel 2D Kalibrace A-B */}
                {toolMode === 'calibrate' && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2">
                    <span className="text-amber-300 font-bold">
                      {!calibDraft.a ? '1) Klikněte bod A na známé kótě výkresu.' : !calibDraft.b ? '2) Klikněte bod B na druhém konci kóty.' : '3) Zadejte reálnou délku a uložte do DB:'}
                    </span>
                    <label className="flex items-center gap-1 text-slate-300">
                      Délka A–B (m):
                      <input type="number" step="0.1" min="0.1" value={calibRealM} onChange={(e) => setCalibRealM(e.target.value)} className="w-20 rounded border border-amber-500/60 bg-slate-900 px-2 py-1 font-mono text-white" />
                    </label>
                    <button
                      type="button"
                      disabled={!calibDraft.a || !calibDraft.b || savingCalib}
                      onClick={handleSaveCalibration}
                      className="rounded-lg bg-amber-500 hover:bg-amber-400 px-3 py-1 font-black text-slate-950 disabled:opacity-40"
                    >
                      {savingCalib ? 'Ukládám…' : 'Uložit měřítko do DB'}
                    </button>
                    {(calibDraft.a || calibDraft.b) && (
                      <button type="button" onClick={() => setCalibDraft({ a: null, b: null })} className="rounded-lg border border-slate-700 px-2 py-1 text-slate-300">Reset A–B</button>
                    )}
                  </div>
                )}

                {/* Parametry pro Zónu + AI Vision */}
                {toolMode === 'zone' && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2">
                    <label className="flex items-center gap-1.5 rounded-xl border border-sky-700/50 bg-sky-950/30 px-2.5 py-1 text-[11px] font-bold text-sky-300 cursor-pointer">
                      <input type="checkbox" checked={useAiVision} onChange={(e) => setUseAiVision(e.target.checked)} className="accent-sky-500" />
                      AI Vision (kulaté/hranaté + tvarovky)
                    </label>
                    <label className="flex items-center gap-1.5 rounded-xl border border-emerald-700/50 bg-emerald-950/30 px-2.5 py-1 text-[11px] font-bold text-emerald-300 cursor-pointer">
                      <input type="checkbox" checked={autoSaveZone} onChange={(e) => setAutoSaveZone(e.target.checked)} className="accent-emerald-500" />
                      Auto-uložit
                    </label>
                    {extractingZone && <span className="rounded-xl bg-sky-600/20 border border-sky-500/40 px-2.5 py-1 text-[11px] font-bold text-sky-300 animate-pulse">Analyzuji zónu…</span>}
                    {draftPointA && (
                      <button type="button" onClick={() => setDraftPointA(null)} className="rounded-xl border border-amber-500/40 px-2.5 py-1 text-amber-300">Zrušit bod A</button>
                    )}
                  </div>
                )}
              </div>

              {selectedPlan.format === 'PDF' && pageCount > 1 && (
                <div className="flex items-center gap-3 text-xs text-slate-400">
                  <button type="button" disabled={pageNumber <= 1} onClick={() => setPageNumber((p) => Math.max(1, p - 1))} className="rounded-lg border border-slate-700 px-3 py-1 font-bold text-slate-200 disabled:opacity-40">◀</button>
                  <span>Strana {pageNumber} / {pageCount}</span>
                  <button type="button" disabled={pageNumber >= pageCount} onClick={() => setPageNumber((p) => Math.min(pageCount, p + 1))} className="rounded-lg border border-slate-700 px-3 py-1 font-bold text-slate-200 disabled:opacity-40">▶</button>
                </div>
              )}

              <div className={splitView3D ? 'grid gap-4 xl:grid-cols-2 items-start' : ''}>
                <PlanCanvas
                  plan={selectedPlan}
                  markers={markers}
                  zones={zones}
                  selectedZoneId={zoneForm?.id || ''}
                  draftPointA={draftPointA}
                  polylineNodes={polylineNodes}
                  calibDraft={calibDraft}
                  planWidthM={planWidthM}
                  planDepthM={planDepthM}
                  snapCandidate={hoverSnap}
                  onVectorSnapReady={handleVectorSnapReady}
                  onCanvasHover={handleCanvasHover}
                  onZoneSelect={handleSelectExistingZone}
                  pageNumber={pageNumber}
                  onPageCountChange={setPageCount}
                  onCanvasClick={handleCanvasClick}
                />
                {splitView3D && (
                  <div className="space-y-2 rounded-2xl border border-indigo-700/50 bg-slate-950 p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-black uppercase tracking-wide text-indigo-300">
                        Živý 3D náhled tras ({split3dElements.length} prvků)
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenIn3D(true)}
                        className="rounded-lg bg-sky-600 hover:bg-sky-500 px-2.5 py-1 text-[11px] font-black text-white"
                      >
                        Otevřít plný 3D editor
                      </button>
                    </div>
                    <Suspense fallback={<div className="flex h-[540px] items-center justify-center text-xs text-slate-400">Načítám 3D pohled…</div>}>
                      <LazyIfc3DViewer
                        elements={split3dElements}
                        selectedGuid={selectedSplitGuid}
                        onSelectElement={(guid) => {
                          const hit = split3dElements.find((e) => e.guid === guid);
                          const z = hit?.zoneId ? zones.find((item) => item.id === hit.zoneId) : null;
                          if (z) handleSelectExistingZone(z);
                        }}
                        showCollisions={false}
                        height="540px"
                      />
                    </Suspense>
                  </div>
                )}
              </div>

              {lastExtractInfo && (
                <div className="rounded-2xl border border-sky-800/60 bg-slate-950/90 px-3 py-2 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-black text-sky-400">Auto-výpis ({lastExtractInfo.method}):</span>{' '}
                    {lastExtractInfo.summary || `Detekováno ${lastExtractInfo.detectedCount} položek.`}
                  </div>
                  <button type="button" onClick={() => setLastExtractInfo(null)} className="text-[11px] text-slate-400 hover:text-white">✕</button>
                </div>
              )}

              {zoneForm && (
                <form onSubmit={handleSaveZone} className="space-y-4 rounded-2xl border border-sky-700/60 bg-slate-950 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                    <h4 className="text-sm font-black uppercase tracking-wide text-sky-400">
                      {zoneForm.id ? `Úprava položky (${zoneForm.code})` : 'Nová položka VZT výpisu'}
                    </h4>
                    <button type="button" onClick={() => setZoneForm(null)} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300">Zavřít</button>
                  </div>

                  <div className="grid gap-3 md:grid-cols-4">
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400">Kód pozice *</span>
                      <input required value={zoneForm.code} onChange={(e) => setZoneForm({ ...zoneForm, code: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
                    </label>
                    <label className="space-y-1 text-xs md:col-span-2">
                      <span className="text-slate-400">Popis úseku / tvarovky *</span>
                      <input required value={zoneForm.label} onChange={(e) => setZoneForm({ ...zoneForm, label: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400">Systém</span>
                      <select value={zoneForm.systemType} onChange={(e) => setZoneForm({ ...zoneForm, systemType: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white">
                        {Object.entries(SYSTEM_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </label>
                  </div>

                  <div className="grid gap-3 md:grid-cols-5">
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400">Typ prvku / tvarovky</span>
                      <select value={zoneForm.ductType} onChange={(e) => setZoneForm({ ...zoneForm, ductType: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white">
                        {Object.entries(EXTRA_DUCT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400">Průřez</span>
                      <select value={zoneForm.shape} onChange={(e) => setZoneForm({ ...zoneForm, shape: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white">
                        <option value="RECTANGULAR">Hranaté (A × B)</option>
                        <option value="ROUND">Kruhové / SPIRO (Ø D)</option>
                        <option value="OVAL">Oválné (A × B)</option>
                      </select>
                    </label>

                    {zoneForm.shape === 'ROUND' ? (
                      <label className="space-y-1 text-xs md:col-span-2">
                        <span className="text-slate-400">Průměr Ø D (mm)</span>
                        <input type="number" min="50" max="5000" required value={zoneForm.diameterMm} onChange={(e) => setZoneForm({ ...zoneForm, diameterMm: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
                      </label>
                    ) : (
                      <>
                        <label className="space-y-1 text-xs">
                          <span className="text-slate-400">Šířka A (mm)</span>
                          <input type="number" min="50" max="5000" required value={zoneForm.widthMm} onChange={(e) => setZoneForm({ ...zoneForm, widthMm: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
                        </label>
                        <label className="space-y-1 text-xs">
                          <span className="text-slate-400">Výška B (mm)</span>
                          <input type="number" min="50" max="5000" required value={zoneForm.heightMm} onChange={(e) => setZoneForm({ ...zoneForm, heightMm: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
                        </label>
                      </>
                    )}

                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400">Délka L (mm)</span>
                      <input type="number" min="50" max="100000" required value={zoneForm.lengthMm} onChange={(e) => setZoneForm({ ...zoneForm, lengthMm: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
                    </label>
                  </div>

                  <div className="grid gap-3 md:grid-cols-5">
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400">Montážní výška (mm)</span>
                      <input type="number" value={zoneForm.mountHeightMm} onChange={(e) => setZoneForm({ ...zoneForm, mountHeightMm: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400">Vztažný bod výšky</span>
                      <select value={zoneForm.heightRef} onChange={(e) => setZoneForm({ ...zoneForm, heightRef: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white">
                        <option value="UK">UK – spodní hrana</option>
                        <option value="OSA">OSA – střed potrubí</option>
                        <option value="OK">OK – horní hrana</option>
                      </select>
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400">Výška stropu (mm)</span>
                      <input type="number" min="1000" value={zoneForm.ceilingHeightMm} onChange={(e) => setZoneForm({ ...zoneForm, ceilingHeightMm: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400">Směr trasy (°)</span>
                      <input type="number" min="-360" max="360" value={zoneForm.directionDeg} onChange={(e) => setZoneForm({ ...zoneForm, directionDeg: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400">Izolace (mm)</span>
                      <input type="number" min="0" max="300" value={zoneForm.insulationMm} onChange={(e) => setZoneForm({ ...zoneForm, insulationMm: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
                    </label>
                  </div>

                  {preview && (
                    <div className={`flex flex-wrap gap-4 rounded-xl border px-3 py-2 text-xs ${preview.collisionCeiling ? 'border-rose-700 bg-rose-950/40 text-rose-200' : 'border-slate-800 bg-slate-900 text-slate-300'}`}>
                      <span><strong>UK:</strong> +{preview.uk} mm</span>
                      <span><strong>OSA:</strong> +{preview.osa} mm</span>
                      <span><strong>OK:</strong> +{preview.ok} mm</span>
                      <span><strong>Závěsy:</strong> {preview.collisionCeiling ? `KOLIZE (${preview.hanger} mm)` : `${preview.hanger} mm`}</span>
                      <span><strong>Plocha:</strong> {preview.areaM2} m²</span>
                      <span><strong>Hmotnost:</strong> ~{preview.weightKg} kg</span>
                    </div>
                  )}

                  <input
                    placeholder="Poznámka (např. Přechod na Ø250, R osy 300 mm...)"
                    value={zoneForm.note}
                    onChange={(e) => setZoneForm({ ...zoneForm, note: e.target.value })}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />

                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" onClick={() => setZoneForm(null)} className="rounded-xl border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300">Zrušit</button>
                    <button type="submit" disabled={savingZone} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white hover:bg-emerald-500 disabled:opacity-50">
                      {savingZone ? 'Ukládám…' : (zoneForm.id ? 'Uložit změny' : 'Uložit do výpisu')}
                    </button>
                  </div>
                </form>
              )}

              {zones.length > 0 && (
                <div className="space-y-4">
                  <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-950 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-black uppercase tracking-widest text-sky-400">
                        Označené VZT pozice ({zones.length})
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={handleExportBomCsv} className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-900/50">
                          Export výpisu (CSV / Excel)
                        </button>
                        <button type="button" onClick={handleSendZonesToCalculator} className="rounded-xl border border-amber-600/60 bg-amber-950/40 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-900/50">
                          Přepočítat v Kalkulačce (DIN + Δp)
                        </button>
                        {selectedPlan.format !== 'DWG' && (
                          <button type="button" onClick={() => handleOpenIn3D(true)} className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-black text-white hover:bg-sky-500">
                            Převést vše do 3D
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-slate-300">
                        <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-500">
                          <tr>
                            <th className="py-2 pr-3">Pozice</th>
                            <th className="py-2 pr-3">Typ / Průřez</th>
                            <th className="py-2 pr-3">Rozměr & Délka</th>
                            <th className="py-2 pr-3">Výška / Strop</th>
                            <th className="py-2 text-right">Akce</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {zones.map((z) => {
                            const dim = z.shape === 'ROUND' ? `Ø${z.diameterMm}` : `${z.widthMm}×${z.heightMm}`;
                            return (
                              <tr key={z.id} className="hover:bg-slate-900/60">
                                <td className="py-2 pr-3 font-bold text-white">
                                  {z.code}
                                  <div className="text-[11px] font-normal text-slate-400">{z.label}</div>
                                </td>
                                <td className="py-2 pr-3">
                                  <span className="font-semibold text-slate-200">{EXTRA_DUCT_LABELS[z.ductType] || z.ductType}</span>
                                  <div className="text-[11px] text-slate-400">
                                    {z.shape === 'ROUND' ? 'Kruhové (SPIRO)' : 'Hranaté'} • {SYSTEM_LABELS[z.systemType] || z.systemType}
                                  </div>
                                </td>
                                <td className="py-2 pr-3 font-mono text-sky-300">
                                  {dim} • L={z.lengthMm} mm
                                </td>
                                <td className="py-2 pr-3 font-mono">
                                  {z.heightRef || 'UK'} +{z.mountHeightMm} mm
                                  <div className="text-[11px] text-slate-400">strop {z.ceilingHeightMm} mm</div>
                                </td>
                                <td className="py-2 text-right whitespace-nowrap space-x-1">
                                  {selectedPlan.format !== 'DWG' && (
                                    <button type="button" onClick={() => handleOpenIn3D(true, [z.id])} className="rounded-lg bg-sky-700 px-2 py-1 text-[11px] font-bold text-white hover:bg-sky-600">3D</button>
                                  )}
                                  <button type="button" onClick={() => handleSelectExistingZone(z)} className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800">Upravit</button>
                                  <button type="button" onClick={() => handleDeleteZone(z.id)} className="rounded-lg border border-rose-800/60 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-950/50">Smazat</button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Souhrnný BOM */}
                  <div className="space-y-3 rounded-2xl border border-emerald-800/50 bg-slate-950 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-black uppercase tracking-widest text-emerald-400">Souhrnný výpis materiálu (BOM)</p>
                      <div className="flex flex-wrap gap-3 text-xs font-mono text-slate-300">
                        <span>Hranaté: <strong className="text-white">{bom.totals.rectLengthM} m</strong></span>
                        <span>SPIRO: <strong className="text-white">{bom.totals.roundLengthM} m</strong></span>
                        <span>Tvarovky: <strong className="text-amber-300">{bom.totals.fittingCount} ks</strong></span>
                        <span>Plech: <strong className="text-sky-300">{bom.totals.areaM2} m² (~{bom.totals.weightKg} kg)</strong></span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {markers.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-black uppercase tracking-widest text-rose-400">Značky ({markers.length})</p>
                  {markers.map((marker) => (
                    <div key={marker.id} className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-300">
                      {marker.text}{marker.pageNumber > 1 ? ` (strana ${marker.pageNumber})` : ''}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
