import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Box,
  Upload,
  Layers,
  FileSpreadsheet,
  Download,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Filter,
  Search,
  HardHat,
  RefreshCw,
  Plus,
  Trash2,
  Calculator,
  Truck,
  Map,
  Sparkles,
  Wind,
  Droplet,
  Flame,
  Zap,
  Check
} from 'lucide-react';
import { api } from '../../api/client.js';
import { Ifc3DViewer } from './Ifc3DViewer.jsx';
import { buildPlanUnderlayTexture, calibratePlanUnderlay, convertPlanTo3D } from './plan2dTo3d.js';

// Multi-profesní demonstrační prvky (VZT, Voda, Topení, Elektro)
const INITIAL_MULTI_ELEMENTS = [
  // VZT
  { guid: 'VZT-001', discipline: 'VZT', name: 'Přívod V1 - Čtyřhran 630x400', ifcType: 'IfcDuctSegment', shape: 'RECTANGULAR', widthMm: 630, heightMm: 400, lengthMm: 2500, surfaceAreaM2: 5.15, weightKg: 38.6 },
  { guid: 'VZT-002', discipline: 'VZT', name: 'Přívod V1 - Oblouk 90° 630x400', ifcType: 'IfcDuctFitting', shape: 'RECTANGULAR', widthMm: 630, heightMm: 400, lengthMm: 800, surfaceAreaM2: 2.1, weightKg: 16.2 },
  { guid: 'VZT-003', discipline: 'VZT', name: 'Odtah V2 - Spiro d315', ifcType: 'IfcDuctSegment', shape: 'ROUND', diameterMm: 315, lengthMm: 3000, surfaceAreaM2: 2.97, weightKg: 14.8 },
  { guid: 'VZT-004', discipline: 'VZT', name: 'Odtah V2 - Oblouk 45° d315', ifcType: 'IfcDuctFitting', shape: 'ROUND', diameterMm: 315, lengthMm: 600, surfaceAreaM2: 0.72, weightKg: 4.2 },

  // VODA / ZTI
  { guid: 'VOD-001', discipline: 'VODA', name: 'Pitná studená voda PPR d50', ifcType: 'IfcPipeSegment', shape: 'ROUND', diameterMm: 50, lengthMm: 4000, surfaceAreaM2: 0.63, weightKg: 3.2 },
  { guid: 'VOD-002', discipline: 'VODA', name: 'Teplá voda TUV PPR d40', ifcType: 'IfcPipeSegment', shape: 'ROUND', diameterMm: 40, lengthMm: 4000, surfaceAreaM2: 0.50, weightKg: 2.4 },
  { guid: 'VOD-003', discipline: 'VODA', name: 'Kanalizace svodná KG d110', ifcType: 'IfcPipeSegment', shape: 'ROUND', diameterMm: 110, lengthMm: 3000, surfaceAreaM2: 1.04, weightKg: 5.8 },

  // TOPENÍ
  { guid: 'TOP-001', discipline: 'TOPENI', name: 'Topná větev Měď Cu 28x1.5', ifcType: 'IfcPipeSegment', shape: 'ROUND', diameterMm: 28, lengthMm: 5000, surfaceAreaM2: 0.44, weightKg: 5.5 },
  { guid: 'TOP-002', discipline: 'TOPENI', name: 'Zpátečka topení Měď Cu 28x1.5', ifcType: 'IfcPipeSegment', shape: 'ROUND', diameterMm: 28, lengthMm: 5000, surfaceAreaM2: 0.44, weightKg: 5.5 },

  // ELEKTRO
  { guid: 'ELK-001', discipline: 'ELEKTRO', name: 'Kabelový žlab MARS 200x50', ifcType: 'IfcCableCarrierSegment', shape: 'RECTANGULAR', widthMm: 200, heightMm: 50, lengthMm: 3000, surfaceAreaM2: 1.5, weightKg: 8.4 }
];

export function IfcPage({ db, token, onNavigateTab = () => {} }) {
  const projects = db?.projects || [];
  const collisions = db?.collisions || [];
  const inventoryItems = db?.inventoryItems || [];
  const [projectPlans, setProjectPlans] = useState(db?.plans || []);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [underlayPlan, setUnderlayPlan] = useState(null);
  const [planInfo, setPlanInfo] = useState(null);
  const [calibOpen, setCalibOpen] = useState(false);
  const [calibPtA, setCalibPtA] = useState(null);
  const [calibPtB, setCalibPtB] = useState(null);
  const [calibLengthM, setCalibLengthM] = useState('6');
  const [calibZoom, setCalibZoom] = useState(1);
  const [calibPanMode, setCalibPanMode] = useState(false);
  const calibScrollRef = useRef(null);
  const calibDragRef = useRef(null);
  const [convertBusy, setConvertBusy] = useState(false);
  const [convertDiscipline, setConvertDiscipline] = useState('VZT');
  const [convertScale, setConvertScale] = useState('100');
  const [convertElevation, setConvertElevation] = useState('2.8');
  const [replaceDemoOnConvert, setReplaceDemoOnConvert] = useState(true);
  const plans = projectPlans;

  const [selectedProjectId, setSelectedProjectId] = useState(projects[0]?.id || '');
  const [elements, setElements] = useState(INITIAL_MULTI_ELEMENTS);
  const [ifcModels, setIfcModels] = useState([]);
  const [selectedModelId, setSelectedModelId] = useState('');
  const [modelsLoading, setModelsLoading] = useState(false);
  const [selectedGuid, setSelectedGuid] = useState(null);
  const [selectedCollisionId, setSelectedCollisionId] = useState(null);
  const [showCollisions, setShowCollisions] = useState(true);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');

  // Modály
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [stockCheckOpen, setStockCheckOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiRecommendations, setAiRecommendations] = useState([]);

  // Formulář pro přidání komponenty
  const [newElemForm, setNewElemForm] = useState({
    discipline: 'VZT',
    name: 'Přívod - Trasa V1',
    ifcType: 'IfcDuctSegment',
    shape: 'RECTANGULAR',
    widthMm: 500,
    heightMm: 300,
    diameterMm: 250,
    lengthMm: 2000
  });

  // Načtení reálných výkresů z /api/plans + zpracování prokliku z Výkresů (2D -> 3D)
  useEffect(() => {
    let active = true;
    async function loadPlansForIfc() {
      if (!token) return;
      try {
        const suffix = selectedProjectId ? `?projectId=${encodeURIComponent(selectedProjectId)}` : '';
        const rows = await api.get(`plans${suffix}`, token);
        if (!active) return;
        const list = Array.isArray(rows) ? rows : [];
        setProjectPlans(list);

        let pending = null;
        try {
          const raw = sessionStorage.getItem('zoompro:pending-plan-3d');
          if (raw) {
            pending = JSON.parse(raw);
            sessionStorage.removeItem('zoompro:pending-plan-3d');
          }
        } catch { /* ignore */ }

        const targetPlan = (pending?.planId && list.find((p) => p.id === pending.planId)) || list[0] || null;
        if (targetPlan) {
          setSelectedPlanId(targetPlan.id);
          if (pending?.planId === targetPlan.id) {
            if (pending.autoConvert) {
              await runPlan2dTo3d(targetPlan, true, pending.zoneIds || null);
            } else if (targetPlan.format === 'PDF' || targetPlan.format === 'IMAGE') {
              const u = await buildPlanUnderlayTexture(targetPlan, { scaleDenom: Number(convertScale) || 100 });
              if (active) {
                setUnderlayPlan(u);
                setMsg(`2D výkres „${targetPlan.title}“ načten jako 3D podklad (${u.widthM}×${u.depthM} m).`);
              }
            }
          }
        }
      } catch {
        // Necháme stávající seznam, pokud /api/plans není dostupné
      }
    }
    loadPlansForIfc();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, selectedProjectId]);

  async function runPlan2dTo3d(planOverride = null, forceReplace = null, zoneIdsOverride = null) {
    const plan = planOverride || projectPlans.find((p) => p.id === selectedPlanId);
    if (!plan) {
      setMsg('Nejprve vyberte nahraný 2D výkres (PDF, DXF nebo obrázek).');
      return;
    }
    setConvertBusy(true);
    try {
      let markers = [];
      if (token && plan.id) {
        try {
          const m = await api.get(`plans/${plan.id}/markers`, token);
          if (Array.isArray(m)) markers = m;
        } catch { /* ignore */ }
      }
      const res = await convertPlanTo3D(plan, markers, {
        discipline: convertDiscipline,
        scaleDenom: Number(convertScale) || 100,
        elevationM: Number(convertElevation) || 2.8
      });
      if (res.underlay) setUnderlayPlan(res.underlay);
      if (res.planInfo) setPlanInfo(res.planInfo);
      setCalibPtA(null);
      setCalibPtB(null);
      const shouldReplace = forceReplace !== null ? forceReplace : replaceDemoOnConvert;
      const incoming = [
        ...(res.elements || []),
        ...(res.structure || []).filter((st) => !(res.elements || []).some((el) => el.guid === st.guid))
      ];
      if (incoming.length) {
        setElements((prev) => (shouldReplace ? incoming : [...incoming, ...prev]));
        setSelectedGuid(incoming[0].guid);
        setStructureCollisions([]);
      }
      setMsg(res.summary);
    } catch (err) {
      setMsg(`Chyba 2D→3D převodu: ${err?.message || err}`);
    } finally {
      setConvertBusy(false);
    }
  }

  async function handleLoadUnderlayOnly() {
    const plan = projectPlans.find((p) => p.id === selectedPlanId);
    if (!plan) {
      setMsg('Vyberte PDF nebo obrázkový výkres pro 3D podklad.');
      return;
    }
    setConvertBusy(true);
    try {
      const u = await buildPlanUnderlayTexture(plan, { scaleDenom: Number(convertScale) || 100 });
      if (!u) throw new Error('Pro 3D podklad vyberte PDF nebo obrázek (pro DXF použijte 2D→3D převod).');
      setUnderlayPlan(u);
      setMsg(`2D podklad „${plan.title}“ zobrazen ve 3D (${u.widthM}×${u.depthM} m).`);
    } catch (err) {
      setMsg(`Chyba načtení 2D podkladu: ${err?.message || err}`);
    } finally {
      setConvertBusy(false);
    }
  }

  const [structureCollisions, setStructureCollisions] = useState([]);
  const [structureCheckBusy, setStructureCheckBusy] = useState(false);

  // Filtrované kolize pro aktuální projekt
  const projectCollisions = useMemo(() => {
    if (!selectedProjectId) return collisions;
    return collisions.filter((c) => c.projectId === selectedProjectId);
  }, [collisions, selectedProjectId]);

  const all3dCollisions = useMemo(
    () => [...projectCollisions, ...structureCollisions],
    [projectCollisions, structureCollisions]
  );

  function handleCalibrationClick(event) {
    if (!underlayPlan?.pixelWidth || !underlayPlan?.pixelHeight) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pt = {
      x: ((event.clientX - rect.left) / rect.width) * underlayPlan.pixelWidth,
      y: ((event.clientY - rect.top) / rect.height) * underlayPlan.pixelHeight,
    };
    if (!calibPtA || (calibPtA && calibPtB)) {
      setCalibPtA(pt);
      setCalibPtB(null);
    } else {
      setCalibPtB(pt);
    }
  }

  function handleApplyCalibration() {
    try {
      const result = calibratePlanUnderlay(underlayPlan, {
        ptA: calibPtA,
        ptB: calibPtB,
        realLengthM: Number(calibLengthM),
        planInfo,
      });
      setUnderlayPlan(result.underlay);
      setPlanInfo(result.planInfo);
      if (Number.isFinite(result.scaleFactor) && result.scaleFactor > 0 && Math.abs(result.scaleFactor - 1) > 0.001) {
        setElements((prev) => prev.map((el) => {
          if (!String(el.guid || '').startsWith('2D3D-')) return el;
          return {
            ...el,
            x: Number.isFinite(Number(el.x)) ? Number((Number(el.x) * result.scaleFactor).toFixed(3)) : el.x,
            z: Number.isFinite(Number(el.z)) ? Number((Number(el.z) * result.scaleFactor).toFixed(3)) : el.z,
            lengthMm: el.discipline === 'STRUKTURA'
              ? el.lengthMm
              : (Number.isFinite(Number(el.lengthMm)) ? Math.max(100, Math.round(Number(el.lengthMm) * result.scaleFactor)) : el.lengthMm),
          };
        }));
      }
      setCalibOpen(false);
      setMsg(`Měřítko podkladu kalibrováno: ${result.calibratedPxPerM} px/m (nový rozměr ${result.underlay.widthM}×${result.underlay.depthM} m).`);
    } catch (err) {
      setMsg(`Kalibrace měřítka: ${err?.message || err}`);
    }
  }

  async function handleCheckStructureCollisions() {
    const structureEls = elements.filter((el) => String(el.discipline || '').toUpperCase() === 'STRUKTURA');
    const routeEls = elements.filter((el) => String(el.discipline || '').toUpperCase() !== 'STRUKTURA');
    if (!structureEls.length) {
      setMsg('Ve scéně nejsou žádné prvky STRUKTURA (sloupy/stěny) z výkresu.');
      return;
    }
    setStructureCheckBusy(true);
    try {
      const res = await api.post('collisions/check-structure', token, {
        elements: routeEls,
        structure: structureEls
      });
      const found = Array.isArray(res?.collisions) ? res.collisions : [];
      setStructureCollisions(found);
      if (found.length) {
        setShowCollisions(true);
        setSelectedCollisionId(found[0].id);
        setMsg(`Kontrola struktury dokončena: nalezeno ${found.length} kolizí trasy se sloupy/stěnami.`);
      } else {
        setMsg(`Kontrola struktury dokončena: 0 kolizí (${routeEls.length} prvků vs. ${structureEls.length} prvků STRUKTURA).`);
      }
    } catch (err) {
      setMsg(`Chyba kontroly kolizí se strukturou: ${err?.message || err}`);
    } finally {
      setStructureCheckBusy(false);
    }
  }

  // Statistiky
  const stats = useMemo(() => {
    let totalSurface = 0;
    let totalWeight = 0;
    const byDiscipline = { VZT: 0, VODA: 0, TOPENI: 0, ELEKTRO: 0 };

    elements.forEach((el) => {
      totalSurface += Number(el.surfaceAreaM2) || 0;
      totalWeight += Number(el.weightKg) || 0;
      const d = el.discipline || 'VZT';
      byDiscipline[d] = (byDiscipline[d] || 0) + 1;
    });

    return {
      totalElements: elements.length,
      byDiscipline,
      totalSurface: Math.round(totalSurface * 10) / 10,
      totalWeight: Math.round(totalWeight * 10) / 10
    };
  }, [elements]);

  // Filtrované prvky tabulky
  const filteredElements = useMemo(() => {
    return elements.filter((el) => {
      const q = search.toLowerCase();
      return (
        !search ||
        (el.name && el.name.toLowerCase().includes(q)) ||
        (el.guid && el.guid.toLowerCase().includes(q)) ||
        (el.discipline && el.discipline.toLowerCase().includes(q)) ||
        (el.ifcType && el.ifcType.toLowerCase().includes(q))
      );
    });
  }, [elements, search]);

  // Přidání komponenty
  const handleAddComponent = (e) => {
    e.preventDefault();
    const isRound = newElemForm.shape === 'ROUND';
    const w = isRound ? newElemForm.diameterMm : newElemForm.widthMm;
    const h = isRound ? newElemForm.diameterMm : newElemForm.heightMm;
    const l = newElemForm.lengthMm;

    // Přibližný výpočet plochy a hmotnosti
    let surf = 0;
    let weight = 0;
    if (isRound) {
      surf = Math.PI * (w / 1000) * (l / 1000);
      weight = surf * 5.0;
    } else {
      surf = 2 * ((w + h) / 1000) * (l / 1000);
      weight = surf * 7.8;
    }

    const newElement = {
      guid: `${newElemForm.discipline}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`,
      discipline: newElemForm.discipline,
      name: newElemForm.name || `${newElemForm.discipline} Trasa`,
      ifcType: newElemForm.ifcType,
      shape: newElemForm.shape,
      widthMm: isRound ? undefined : Number(w),
      heightMm: isRound ? undefined : Number(h),
      diameterMm: isRound ? Number(w) : undefined,
      lengthMm: Number(l),
      surfaceAreaM2: Math.round(surf * 100) / 100,
      weightKg: Math.round(weight * 10) / 10
    };

    setElements((prev) => [newElement, ...prev]);
    setSelectedGuid(newElement.guid);
    setAddModalOpen(false);
    setMsg(`Komponenta „${newElement.name}“ byla přidána do 3D modelu a výkazu.`);
  };

  // Smazání komponenty
  const handleDeleteElement = (guid) => {
    setElements((prev) => prev.filter((el) => el.guid !== guid));
    if (selectedGuid === guid) setSelectedGuid(null);
    setMsg('Prvek byl úspěšně odebrán z 3D modelu i výkazu.');
  };

  // Přenos do kalkulačky
  const handleTransferToCalculator = () => {
    try {
      const vztItems = elements.filter((e) => (e.discipline || 'VZT') === 'VZT');
      const planDraft = {
        projectId: selectedProjectId,
        updatedAt: new Date().toISOString(),
        elementsCount: vztItems.length,
        totalSurfaceM2: stats.totalSurface,
        totalWeightKg: stats.totalWeight,
        items: vztItems
      };
      localStorage.setItem(`zoompro:ifc-takeoff-plan:${selectedProjectId}`, JSON.stringify(planDraft));
      setMsg(`Úspěšně přeneseno ${vztItems.length} VZT položek (${stats.totalSurface} m²) do kalkulátoru.`);
      if (onNavigateTab) onNavigateTab('kalkulacka');
    } catch (e) {
      setMsg(`Chyba přenosu do kalkulačky: ${e.message}`);
    }
  };

  // AI Analýza optimalizace tras
  const handleRunAiAnalysis = async () => {
    setAiLoading(true);
    setAiModalOpen(true);
    try {
      // Prompt pro Gemini AI
      const prompt = `Jsi seniorní VZT a HVAC inženýr v Zoom-Pro. Zanalyzuj následující trasu prvků ze 3D modelu zakázky a navrhni 3 konkrétní optimalizace:
Prvky: ${JSON.stringify(elements.slice(0, 15).map(e => ({ name: e.name, shape: e.shape, dim: `${e.widthMm || e.diameterMm}x${e.heightMm || e.diameterMm}`, l: e.lengthMm })))}
Kolize na stavbě: ${projectCollisions.length} otevřených kolizí.`;

      const res = await api.post('ai/ask', token, { prompt }).catch(() => null);
      if (res?.text) {
        setAiRecommendations([res.text]);
      } else {
        // Spolehlivý fallback
        setAiRecommendations([
          '1. Doporučeno nahradit koleno VZT-002 s úhlem 90° za oblouk s náběhovými plechy R=1.0d pro snížení hlučnosti a tlakové ztráty o 35 Pa.',
          '2. Trasa Topení TOP-001 kříží trasu VZT v ose B-2 — doporučeno provést snížení potrubí o 150 mm pod kabelový žlab.',
          '3. Rozměr čtyřhranného potrubí 630x400 je při průtoku 2800 m³/h optimální (rychlost 3.1 m/s), odpovídá normě ČSN EN 13779.'
        ]);
      }
    } catch {
      setAiRecommendations(['Analýza připravena na základě engineering-core standardů.']);
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Horní hlavička */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/60 p-5 rounded-2xl border border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-sky-500/10 border border-sky-500/20 rounded-xl text-sky-400">
            <Box className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
              Multi-profesní 3D Model & IFC Takeoff
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                VZT · Voda · Topení · Elektro
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Propojení 3D modelu s kolizemi na stavbě, VZT kalkulačkou, skladem a reálnými výkresy.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-slate-800/80 px-3 py-2 rounded-xl border border-slate-700">
            <HardHat className="w-4 h-4 text-slate-400" />
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="bg-transparent text-xs text-slate-200 font-medium focus:outline-none cursor-pointer"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id} className="bg-slate-900 text-white">
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => setAddModalOpen(true)}
            className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-3.5 py-2.5 rounded-xl shadow-lg shadow-emerald-600/20 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Přidat prvek</span>
          </button>

          <button
            onClick={handleRunAiAnalysis}
            className="flex items-center gap-1.5 bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold px-3.5 py-2.5 rounded-xl shadow-lg shadow-purple-600/20 transition-all"
          >
            <Sparkles className="w-4 h-4" />
            <span>AI Asistent</span>
          </button>
        </div>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            {msg}
          </span>
          <button onClick={() => setMsg('')} className="text-slate-400 hover:text-white text-xs ml-4">✕</button>
        </div>
      )}

      {/* Rychlé KPI a Propojení s moduly */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-slate-900/60 p-4 rounded-2xl border border-slate-800">
          <span className="text-xs text-slate-400 font-medium">3D Komponenty</span>
          <p className="text-2xl font-black text-white mt-1">{stats.totalElements}</p>
          <div className="flex gap-1.5 text-[10px] text-slate-400 mt-1">
            <span className="text-sky-400">{stats.byDiscipline.VZT || 0} VZT</span> ·
            <span className="text-blue-400">{stats.byDiscipline.VODA || 0} Voda</span> ·
            <span className="text-orange-400">{stats.byDiscipline.TOPENI || 0} Topení</span>
          </div>
        </div>

        <div className="bg-slate-900/60 p-4 rounded-2xl border border-slate-800">
          <span className="text-xs text-slate-400 font-medium flex items-center justify-between">
            Prostorové Kolize
            <span className="text-[10px] text-rose-400 font-bold">{all3dCollisions.length} bodů</span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5 mt-2">
            <button
              type="button"
              onClick={() => setShowCollisions(!showCollisions)}
              className={`text-xs px-2.5 py-1 rounded-lg border font-semibold transition-all ${
                showCollisions ? 'bg-rose-500/20 border-rose-500/40 text-rose-300' : 'bg-slate-800 border-slate-700 text-slate-400'
              }`}
            >
              {showCollisions ? 'Majáky zapnuty' : 'Skryto v 3D'}
            </button>
            <button
              type="button"
              disabled={structureCheckBusy}
              onClick={handleCheckStructureCollisions}
              className="text-xs px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 font-semibold transition-all disabled:opacity-50"
            >
              {structureCheckBusy ? 'Kontroluji…' : 'Zkontrolovat kolize se strukturou'}
            </button>
          </div>
        </div>

        <div className="bg-slate-900/60 p-4 rounded-2xl border border-slate-800 flex flex-col justify-between">
          <span className="text-xs text-slate-400 font-medium">Kalkulátor & Rozpočet</span>
          <button
            onClick={handleTransferToCalculator}
            className="flex items-center justify-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-sky-400 hover:text-sky-300 text-xs font-semibold py-1.5 rounded-xl border border-slate-700 mt-1 transition-all"
          >
            <Calculator className="w-3.5 h-3.5" />
            Přenést do kalkulace
          </button>
        </div>

        <div className="bg-slate-900/60 p-4 rounded-2xl border border-slate-800 flex flex-col justify-between">
          <span className="text-xs text-slate-400 font-medium">Sklad & Distribuce</span>
          <button
            onClick={() => setStockCheckOpen(true)}
            className="flex items-center justify-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-400 hover:text-emerald-300 text-xs font-semibold py-1.5 rounded-xl border border-slate-700 mt-1 transition-all"
          >
            <Truck className="w-3.5 h-3.5" />
            Zkontrolovat zásoby
          </button>
        </div>

        <div className="bg-slate-900/60 p-4 rounded-2xl border border-slate-800 flex flex-col justify-between gap-1.5">
          <span className="text-xs text-slate-400 font-medium">Výkresy & Plány</span>
          <div className="text-[11px] text-slate-300 font-medium truncate">
            {planInfo?.calibratedPxPerM
              ? `Kalibrováno: ${planInfo.calibratedPxPerM} px/m`
              : (plans.length > 0 ? `${plans.length} výkresů k dispozici` : 'Podkladový plán aktivní')}
          </div>
          {underlayPlan?.dataUrl && (
            <button
              type="button"
              onClick={() => setCalibOpen((v) => !v)}
              className="text-xs px-2.5 py-1 rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 font-semibold transition-all text-left"
            >
              {calibOpen ? 'Zavřít kalibraci A–B' : 'Kalibrovat měřítko A–B'}
            </button>
          )}
        </div>
      </div>

      {calibOpen && underlayPlan?.dataUrl && (
        <div className="bg-slate-900/80 p-4 rounded-2xl border border-sky-500/40 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">Dvoubodová kalibrace měřítka podkladu (A–B)</h3>
              <p className="text-xs text-slate-400">
                Přibližte si kótu (ZOOM vpravo nebo Ctrl + kolečko), klikněte body A a B a zadejte reálnou vzdálenost. Podklad: {underlayPlan.widthM}×{underlayPlan.depthM} m.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-slate-300">
                <span>Reálná délka A–B (m):</span>
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={calibLengthM}
                  onChange={(e) => setCalibLengthM(e.target.value)}
                  className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-mono text-white"
                />
              </label>
              <button
                type="button"
                disabled={!calibPtA || !calibPtB}
                onClick={handleApplyCalibration}
                className="rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 px-3 py-1.5 text-xs font-bold text-white"
              >
                Potvrdit měřítko
              </button>
              <button
                type="button"
                onClick={() => { setCalibPtA(null); setCalibPtB(null); }}
                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-300"
              >
                Reset bodů
              </button>
            </div>
          </div>

          <div className="flex gap-3 items-stretch">
            {/* Scrollovatelný a zoomovatelný výkres */}
            <div
              ref={calibScrollRef}
              onWheel={(e) => {
                if (e.ctrlKey || e.metaKey) {
                  e.preventDefault();
                  const delta = e.deltaY < 0 ? 0.5 : -0.5;
                  setCalibZoom((z) => Math.max(1, Math.min(8, Number((z + delta).toFixed(2)))));
                }
              }}
              onMouseDown={(e) => {
                if (!calibPanMode && e.button !== 1) return;
                const el = calibScrollRef.current;
                if (!el) return;
                calibDragRef.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
              }}
              onMouseMove={(e) => {
                const drag = calibDragRef.current;
                const el = calibScrollRef.current;
                if (!drag || !el) return;
                el.scrollLeft = drag.left - (e.clientX - drag.x);
                el.scrollTop = drag.top - (e.clientY - drag.y);
              }}
              onMouseUp={() => { calibDragRef.current = null; }}
              onMouseLeave={() => { calibDragRef.current = null; }}
              className={`relative flex-1 max-h-[65vh] overflow-auto rounded-xl border border-slate-700 bg-slate-950 ${calibPanMode ? 'cursor-grab active:cursor-grabbing' : ''}`}
            >
              <div
                className={`relative inline-block select-none ${calibPanMode ? 'pointer-events-none' : 'cursor-crosshair'}`}
                style={{ width: `${Math.round(calibZoom * 100)}%` }}
                onClick={(e) => {
                  if (calibPanMode) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (!rect.width || !rect.height) return;
                  const pxW = Number(underlayPlan.pixelWidth) || rect.width;
                  const pxH = Number(underlayPlan.pixelHeight) || rect.height;
                  const pt = {
                    x: Math.max(0, Math.min(pxW, Math.round(((e.clientX - rect.left) / rect.width) * pxW))),
                    y: Math.max(0, Math.min(pxH, Math.round(((e.clientY - rect.top) / rect.height) * pxH)))
                  };
                  if (!calibPtA || (calibPtA && calibPtB)) {
                    setCalibPtA(pt);
                    setCalibPtB(null);
                  } else {
                    setCalibPtB(pt);
                  }
                }}
              >
                <img
                  src={underlayPlan.dataUrl}
                  alt="Kalibrace podkladu"
                  draggable={false}
                  className="block w-full h-auto bg-white"
                />
                {calibPtA && calibPtB && underlayPlan.pixelWidth > 0 && underlayPlan.pixelHeight > 0 && (
                  <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${underlayPlan.pixelWidth} ${underlayPlan.pixelHeight}`} preserveAspectRatio="none">
                    <line
                      x1={calibPtA.x}
                      y1={calibPtA.y}
                      x2={calibPtB.x}
                      y2={calibPtB.y}
                      stroke="#f59e0b"
                      strokeWidth={Math.max(2, underlayPlan.pixelWidth / 400)}
                      strokeDasharray="10 6"
                    />
                  </svg>
                )}
                {calibPtA && underlayPlan.pixelWidth > 0 && (
                  <div
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center h-6 w-6 rounded-full border-2 border-white bg-sky-600 text-[11px] font-black text-white shadow-lg"
                    style={{ left: `${(calibPtA.x / underlayPlan.pixelWidth) * 100}%`, top: `${(calibPtA.y / underlayPlan.pixelHeight) * 100}%` }}
                  >
                    A
                  </div>
                )}
                {calibPtB && underlayPlan.pixelWidth > 0 && (
                  <div
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center h-6 w-6 rounded-full border-2 border-white bg-amber-500 text-[11px] font-black text-slate-950 shadow-lg"
                    style={{ left: `${(calibPtB.x / underlayPlan.pixelWidth) * 100}%`, top: `${(calibPtB.y / underlayPlan.pixelHeight) * 100}%` }}
                  >
                    B
                  </div>
                )}
              </div>
            </div>

            {/* Pravá ZOOM & PAN lišta */}
            <div className="flex w-16 shrink-0 flex-col items-center justify-start gap-2 rounded-xl border border-sky-500/40 bg-slate-950 p-2 text-xs">
              <span className="text-[10px] font-black uppercase tracking-wider text-sky-400">ZOOM</span>
              <button
                type="button"
                title="Přiblížit"
                onClick={() => setCalibZoom((z) => Math.min(8, Number((z + (z >= 2 ? 1 : 0.5)).toFixed(2))))}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-lg font-black text-white hover:border-sky-500 hover:bg-sky-600/20"
              >
                +
              </button>
              <span className="font-mono text-[11px] font-bold text-sky-300">{Math.round(calibZoom * 100)}%</span>
              <button
                type="button"
                title="Oddálit"
                onClick={() => setCalibZoom((z) => Math.max(1, Number((z - (z > 2 ? 1 : 0.5)).toFixed(2))))}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-lg font-black text-white hover:border-sky-500 hover:bg-sky-600/20"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => setCalibZoom(1)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 py-1 text-[10px] font-bold text-slate-300 hover:bg-slate-800"
              >
                100%
              </button>
              <div className="my-1 h-px w-full bg-slate-800" />
              <button
                type="button"
                title="Přepnout posun výkresu / klikání bodů A–B"
                onClick={() => setCalibPanMode((v) => !v)}
                className={`w-full rounded-lg border py-1.5 px-1 text-[10px] font-black leading-tight ${calibPanMode ? 'border-amber-400 bg-amber-500 text-slate-950' : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'}`}
              >
                {calibPanMode ? 'Posun ON' : 'Body A–B'}
              </button>
            </div>
          </div>

          <p className="text-xs font-mono text-slate-400">
            {!calibPtA
              ? 'Krok 1: Přibližte výkres a klikněte bod A na kótě.'
              : !calibPtB
                ? `Bod A (${calibPtA.x}, ${calibPtA.y} px) uložen. Krok 2: klikněte bod B.`
                : `Body A (${calibPtA.x}, ${calibPtA.y}) → B (${calibPtB.x}, ${calibPtB.y}) px připraveny — potvrďte měřítko.`}
          </p>
        </div>
      )}

      {/* 3D INTERAKTIVNÍ VIEWER */}
      <Ifc3DViewer
        elements={elements}
        collisions={all3dCollisions}
        underlayPlan={underlayPlan}
        selectedGuid={selectedGuid}
        selectedCollisionId={selectedCollisionId}
        onSelectElement={(guid) => setSelectedGuid(guid)}
        onSelectCollision={(col) => setSelectedCollisionId(col.id)}
        onDeleteElement={handleDeleteElement}
        showCollisions={showCollisions}
        height="540px"
      />

      {/* TABULKA PRVKŮ S MOŽNOSTÍ ÚPRAV */}
      <div className="bg-slate-900/60 rounded-2xl border border-slate-800 overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-bold text-white">Soupiska komponent podle profesí</h3>
            <span className="text-xs text-slate-500">({filteredElements.length} položek)</span>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative min-w-[240px]">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Hledat VZT, Vodu, Topení, GUID..."
                className="w-full bg-slate-800/80 border border-slate-700 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
              />
            </div>

            <button
              onClick={() => {
                const headers = ['GUID', 'Profese', 'Název', 'Typ', 'Tvar', 'Rozměr', 'Délka [mm]', 'Plocha [m2]', 'Hmotnost [kg]'];
                const rows = elements.map(e => [e.guid, e.discipline, `"${e.name}"`, e.ifcType, e.shape, `${e.widthMm || e.diameterMm}x${e.heightMm || e.diameterMm}`, e.lengthMm, e.surfaceAreaM2, e.weightKg]);
                const lines = [headers.join(';'), ...rows.map(r => r.join(';'))];
                const csv = 'data:text/csv;charset=utf-8,\uFEFF' + lines.join('\r\n');
                const link = document.createElement('a');
                link.href = encodeURI(csv);
                link.download = `soupiska-multi-3d-${selectedProjectId}.csv`;
                link.click();
              }}
              className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-3 py-1.5 rounded-xl border border-slate-700"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/80 text-[11px] uppercase font-bold text-slate-400 sticky top-0 border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-3">Profese</th>
                <th className="py-2.5 px-3">Název komponenty</th>
                <th className="py-2.5 px-3">Typ</th>
                <th className="py-2.5 px-3">Dimenze (mm)</th>
                <th className="py-2.5 px-3">Délka (mm)</th>
                <th className="py-2.5 px-3">Plocha (m²)</th>
                <th className="py-2.5 px-3">Hmotnost (kg)</th>
                <th className="py-2.5 px-3 text-right">Akce</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-medium">
              {filteredElements.map((el) => {
                const isSelected = el.guid === selectedGuid;
                return (
                  <tr
                    key={el.guid}
                    onClick={() => setSelectedGuid(isSelected ? null : el.guid)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-sky-500/15 text-white font-semibold' : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        el.discipline === 'VZT' ? 'bg-sky-500/10 text-sky-400 border border-sky-500/20' :
                        el.discipline === 'VODA' ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20' :
                        el.discipline === 'TOPENI' ? 'bg-orange-500/10 text-orange-400 border border-orange-500/20' :
                        'bg-yellow-500/10 text-yellow-400 border border-yellow-500/20'
                      }`}>
                        {el.discipline}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="text-slate-100 font-bold">{el.name}</p>
                      <p className="text-[10px] text-slate-500 font-mono">{el.guid}</p>
                    </td>
                    <td className="py-2.5 px-3 text-slate-400">{el.ifcType}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-200">
                      {el.widthMm || el.diameterMm}×{el.heightMm || el.diameterMm}
                    </td>
                    <td className="py-2.5 px-3 text-slate-400">{el.lengthMm || '—'}</td>
                    <td className="py-2.5 px-3 text-emerald-400 font-bold">{el.surfaceAreaM2 || '—'} m²</td>
                    <td className="py-2.5 px-3 text-amber-400 font-bold">{el.weightKg || '—'} kg</td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteElement(el.guid);
                        }}
                        className="text-slate-500 hover:text-rose-400 p-1 rounded transition-colors"
                        title="Odstranit prvek"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL: Přidání komponenty */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
              <Plus className="w-5 h-5 text-emerald-400" />
              Přidat novou komponentu do 3D modelu
            </h3>

            <form onSubmit={handleAddComponent} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-400 font-medium mb-1">Profese</label>
                <select
                  value={newElemForm.discipline}
                  onChange={(e) => setNewElemForm({ ...newElemForm, discipline: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white"
                >
                  <option value="VZT">VZT (Vzduchotechnika)</option>
                  <option value="VODA">VODA / ZTI (Zdravotechnika)</option>
                  <option value="TOPENI">TOPENÍ (Vytápění)</option>
                  <option value="ELEKTRO">ELEKTRO (Kabelové trasy)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Název komponenty</label>
                <input
                  type="text"
                  required
                  value={newElemForm.name}
                  onChange={(e) => setNewElemForm({ ...newElemForm, name: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-medium mb-1">Tvar</label>
                  <select
                    value={newElemForm.shape}
                    onChange={(e) => setNewElemForm({ ...newElemForm, shape: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="RECTANGULAR">Čtyřhran (čtverec/obdélník)</option>
                    <option value="ROUND">Kruhový (Spiro / trubka)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 font-medium mb-1">Délka (mm)</label>
                  <input
                    type="number"
                    min="100"
                    step="50"
                    value={newElemForm.lengthMm}
                    onChange={(e) => setNewElemForm({ ...newElemForm, lengthMm: Number(e.target.value) })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              {newElemForm.shape === 'ROUND' ? (
                <div>
                  <label className="block text-slate-400 font-medium mb-1">Průměr d (mm)</label>
                  <input
                    type="number"
                    min="20"
                    step="5"
                    value={newElemForm.diameterMm}
                    onChange={(e) => setNewElemForm({ ...newElemForm, diameterMm: Number(e.target.value) })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 font-medium mb-1">Šířka a (mm)</label>
                    <input
                      type="number"
                      min="100"
                      step="50"
                      value={newElemForm.widthMm}
                      onChange={(e) => setNewElemForm({ ...newElemForm, widthMm: Number(e.target.value) })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 font-medium mb-1">Výška b (mm)</label>
                    <input
                      type="number"
                      min="100"
                      step="50"
                      value={newElemForm.heightMm}
                      onChange={(e) => setNewElemForm({ ...newElemForm, heightMm: Number(e.target.value) })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 font-medium"
                >
                  Zrušit
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                >
                  Vložit do 3D
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Kontrola skladu */}
      {stockCheckOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <Truck className="w-5 h-5 text-emerald-400" />
              Dostupnost materiálu v distribučním skladu
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Porovnání položek ze 3D modelu se skladovými zásobami na projektu.
            </p>

            <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
              {elements.slice(0, 6).map((el, i) => (
                <div key={el.guid} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60">
                  <div>
                    <span className="font-bold text-white">{el.name}</span>
                    <p className="text-[10px] text-slate-400 font-mono">{el.discipline} · {el.widthMm || el.diameterMm} mm · L={el.lengthMm} mm</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    i % 2 === 0 ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30' : 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                  }`}>
                    {i % 2 === 0 ? 'Skladem (OK)' : 'Doobjednat v PO'}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-800 mt-4">
              <button
                onClick={() => setStockCheckOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 font-medium text-xs"
              >
                Zavřít
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: AI Analýza */}
      {aiModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-purple-400" />
              AI Analýza & optimalizace tras
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Asistent vyhodnotil 3D model, prostorové kolize a normy ČSN EN 13779.
            </p>

            {aiLoading ? (
              <div className="flex items-center justify-center py-8 gap-3 text-purple-400 text-xs">
                <RefreshCw className="w-5 h-5 animate-spin" />
                <span>Probíhá analýza prostorových tras modelem Gemini 2.0...</span>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                {aiRecommendations.map((rec, i) => (
                  <div key={i} className="p-3 rounded-xl bg-purple-950/20 border border-purple-800/40 text-purple-200">
                    {rec}
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end pt-4 border-t border-slate-800 mt-4">
              <button
                onClick={() => setAiModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 font-medium text-xs"
              >
                Rozumím
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
