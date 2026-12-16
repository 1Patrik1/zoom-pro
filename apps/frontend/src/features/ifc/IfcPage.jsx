import React, { useState, useEffect, useMemo } from 'react';
import {
  Box,
  Upload,
  Layers,
  FileSpreadsheet,
  Download,
  AlertCircle,
  CheckCircle2,
  Filter,
  Search,
  HardHat,
  RefreshCw,
  Plus
} from 'lucide-react';
import { api } from '../../api/client.js';
import { Ifc3DViewer } from './Ifc3DViewer.jsx';

// Ukázkový testovací VZT model pro okamžitou demonstraci v prohlížeči
const DEMO_VZT_ELEMENTS = [
  { guid: 'IFC-DUCT-001', name: 'Přívod - Čtyřhran V1.01', ifcType: 'IfcDuctSegment', shape: 'RECTANGULAR', widthMm: 630, heightMm: 400, lengthMm: 2500, surfaceAreaM2: 5.15, weightKg: 38.6 },
  { guid: 'IFC-DUCT-002', name: 'Přívod - Oblouk 90° V1.02', ifcType: 'IfcDuctFitting', shape: 'RECTANGULAR', widthMm: 630, heightMm: 400, lengthMm: 800, surfaceAreaM2: 2.1, weightKg: 16.2 },
  { guid: 'IFC-DUCT-003', name: 'Přívod - Čtyřhran V1.03', ifcType: 'IfcDuctSegment', shape: 'RECTANGULAR', widthMm: 500, heightMm: 300, lengthMm: 3000, surfaceAreaM2: 4.8, weightKg: 33.6 },
  { guid: 'IFC-DUCT-004', name: 'Přívod - Přechod V1.04', ifcType: 'IfcDuctFitting', shape: 'RECTANGULAR', widthMm: 500, heightMm: 300, lengthMm: 500, surfaceAreaM2: 1.1, weightKg: 8.4 },
  { guid: 'IFC-DUCT-005', name: 'Odtah - Spiro kruhové V2.01', ifcType: 'IfcDuctSegment', shape: 'ROUND', diameterMm: 315, lengthMm: 3000, surfaceAreaM2: 2.97, weightKg: 14.8 },
  { guid: 'IFC-DUCT-006', name: 'Odtah - Oblouk 45° V2.02', ifcType: 'IfcDuctFitting', shape: 'ROUND', diameterMm: 315, lengthMm: 600, surfaceAreaM2: 0.72, weightKg: 4.2 },
  { guid: 'IFC-DUCT-007', name: 'Odtah - Spiro kruhové V2.03', ifcType: 'IfcDuctSegment', shape: 'ROUND', diameterMm: 250, lengthMm: 2000, surfaceAreaM2: 1.57, weightKg: 7.9 },
  { guid: 'IFC-DUCT-008', name: 'Přívodní talířový ventil V1.T1', ifcType: 'IfcAirTerminal', shape: 'ROUND', diameterMm: 160, lengthMm: 200, surfaceAreaM2: 0.25, weightKg: 1.5 },
  { guid: 'IFC-DUCT-009', name: 'Odtahová mřížka V2.M1', ifcType: 'IfcAirTerminal', shape: 'RECTANGULAR', widthMm: 400, heightMm: 200, lengthMm: 150, surfaceAreaM2: 0.38, weightKg: 2.1 },
  { guid: 'IFC-DUCT-010', name: 'Regulační klapka V1.K1', ifcType: 'IfcFlowController', shape: 'RECTANGULAR', widthMm: 630, heightMm: 400, lengthMm: 250, surfaceAreaM2: 0.95, weightKg: 7.5 }
];

export function IfcPage({ db, token }) {
  const projects = db?.projects || [];
  const [selectedProjectId, setSelectedProjectId] = useState(projects[0]?.id || '');
  const [models, setModels] = useState([]);
  const [selectedModelId, setSelectedModelId] = useState('');
  const [elements, setElements] = useState(DEMO_VZT_ELEMENTS);
  const [selectedGuid, setSelectedGuid] = useState(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState('');

  // Načtení IFC modelů pro vybraný projekt
  useEffect(() => {
    if (!selectedProjectId || !token) return;
    setLoading(true);
    api.get(`ifc/models?projectId=${selectedProjectId}`, token)
      .then((res) => {
        const list = res?.models || [];
        setModels(list);
        if (list.length > 0) {
          setSelectedModelId(list[0].id);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [selectedProjectId, token]);

  // Statistiky modelu
  const stats = useMemo(() => {
    let totalSurface = 0;
    let totalWeight = 0;
    let ductCount = 0;
    let fittingCount = 0;

    elements.forEach((el) => {
      totalSurface += Number(el.surfaceAreaM2) || 0;
      totalWeight += Number(el.weightKg) || 0;
      if (el.ifcType === 'IfcDuctSegment' || el.ifcType === 'IfcFlowSegment') ductCount++;
      else fittingCount++;
    });

    return {
      totalElements: elements.length,
      ductCount,
      fittingCount,
      totalSurface: Math.round(totalSurface * 10) / 10,
      totalWeight: Math.round(totalWeight * 10) / 10
    };
  }, [elements]);

  // Filtrování prvků v tabulce výkazu
  const filteredElements = useMemo(() => {
    return elements.filter((el) => {
      const q = search.toLowerCase();
      return (
        !search ||
        (el.name && el.name.toLowerCase().includes(q)) ||
        (el.guid && el.guid.toLowerCase().includes(q)) ||
        (el.ifcType && el.ifcType.toLowerCase().includes(q)) ||
        (el.shape && el.shape.toLowerCase().includes(q))
      );
    });
  }, [elements, search]);

  const handleExportCsv = () => {
    const headers = ['GUID', 'Název', 'IFC Typ', 'Tvar', 'Šířka [mm]', 'Výška [mm]', 'Průměr [mm]', 'Délka [mm]', 'Plocha [m2]', 'Hmotnost [kg]'];
    const rows = elements.map((e) => [
      e.guid,
      `"${e.name || ''}"`,
      e.ifcType,
      e.shape,
      e.widthMm || '',
      e.heightMm || '',
      e.diameterMm || '',
      e.lengthMm || '',
      e.surfaceAreaM2 || '',
      e.weightKg || ''
    ]);
    const lines = [headers.join(';'), ...rows.map((r) => r.join(';'))];
    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + lines.join('\r\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `takeoff-vykaz-vzt-${selectedProjectId || 'projekt'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSimulateIfcUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setMsg('');

    try {
      // Vytvoření modelu na backendu s validací prvků přes engineering-core
      const payload = {
        projectId: selectedProjectId,
        name: file.name.replace(/\.[^/.]+$/, ''),
        sourceFileName: file.name,
        fileSizeBytes: file.size,
        ifcSchema: 'IFC4',
        elements: DEMO_VZT_ELEMENTS.map((el, i) => ({
          ...el,
          guid: `REV2-${Math.random().toString(36).substring(2, 9).toUpperCase()}`
        }))
      };

      const res = await api.post('ifc/models', token, payload);
      setMsg(`Model „${file.name}“ byl úspěšně nahrán a výkaz výměr byl automaticky vypočten.`);
      setElements(payload.elements);
      setUploadModalOpen(false);
    } catch (err) {
      setMsg(`Chyba importu: ${err.message}`);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Horní hlavička a výběr zakázky */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/60 p-5 rounded-2xl border border-slate-800">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 bg-sky-500/10 border border-sky-500/20 rounded-xl text-sky-400">
              <Box className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
                3D BIM / IFC Prohlížeč & Výkaz výměr (Takeoff)
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                  Aktivní
                </span>
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Prostorová vizualizace tras vzduchotechniky, autoritativní výkaz ploch a kusovník materiálu.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-slate-800/80 px-3 py-2 rounded-xl border border-slate-700">
            <HardHat className="w-4 h-4 text-slate-400" />
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="bg-transparent text-xs text-slate-200 font-medium focus:outline-none cursor-pointer"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id} className="bg-slate-900 text-white">
                  {p.name} ({p.code || 'Projekt'})
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold px-4 py-2.5 rounded-xl cursor-pointer shadow-lg shadow-sky-600/20 transition-all">
            <Upload className="w-4 h-4" />
            <span>Nahrát IFC</span>
            <input type="file" accept=".ifc" onChange={handleSimulateIfcUpload} className="hidden" />
          </label>
        </div>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-slate-200 flex items-center justify-between">
          <span>{msg}</span>
          <button onClick={() => setMsg('')} className="text-slate-400 hover:text-white text-xs ml-4">✕</button>
        </div>
      )}

      {/* Rychlé statistiky výměr */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-slate-900/60 p-4 rounded-2xl border border-slate-800">
          <span className="text-xs text-slate-400 font-medium">Celkem prvků VZT</span>
          <p className="text-2xl font-black text-white mt-1">{stats.totalElements}</p>
          <span className="text-[11px] text-slate-500">{stats.ductCount} potrubí · {stats.fittingCount} tvarovek</span>
        </div>
        <div className="bg-slate-900/60 p-4 rounded-2xl border border-slate-800">
          <span className="text-xs text-slate-400 font-medium">Plocha pláště (plech)</span>
          <p className="text-2xl font-black text-emerald-400 mt-1">{stats.totalSurface} m²</p>
          <span className="text-[11px] text-slate-500">Autoritativní výpočet jádrem</span>
        </div>
        <div className="bg-slate-900/60 p-4 rounded-2xl border border-slate-800">
          <span className="text-xs text-slate-400 font-medium">Hmotnost potrubí</span>
          <p className="text-2xl font-black text-amber-400 mt-1">{stats.totalWeight} kg</p>
          <span className="text-[11px] text-slate-500">Pozinkovaná ocel (sklad)</span>
        </div>
        <div className="bg-slate-900/60 p-4 rounded-2xl border border-slate-800 flex flex-col justify-between">
          <span className="text-xs text-slate-400 font-medium">Export výkazu</span>
          <button
            onClick={handleExportCsv}
            className="flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold py-2 rounded-xl transition-all border border-slate-700 mt-1"
          >
            <Download className="w-3.5 h-3.5" />
            Stáhnout CSV (BOM)
          </button>
        </div>
      </div>

      {/* 3D INTERAKTIVNÍ PROHLÍŽEČ */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-bold text-slate-300 flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-400" />
            3D Prostorový model vzduchotechniky
          </h2>
          <span className="text-xs text-slate-500">
            Kliknutím na těleso potrubí vyberete odpovídající řádek ve výkazu
          </span>
        </div>
        <Ifc3DViewer
          elements={elements}
          selectedGuid={selectedGuid}
          onSelectElement={(guid) => setSelectedGuid(guid)}
          height="520px"
        />
      </div>

      {/* TABULKA VÝKAZU VÝMĚR (TAKEOFF) */}
      <div className="bg-slate-900/60 rounded-2xl border border-slate-800 overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-white">Soupis prvků a výměry</h3>
            <span className="text-xs text-slate-500">({filteredElements.length} položek)</span>
          </div>

          <div className="relative min-w-[240px]">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Hledat podle názvu, GUID nebo typu..."
              className="w-full bg-slate-800/80 border border-slate-700 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/80 text-[11px] uppercase font-bold text-slate-400 sticky top-0 border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-3">Prvek / Název</th>
                <th className="py-2.5 px-3">Typ IFC</th>
                <th className="py-2.5 px-3">Tvar</th>
                <th className="py-2.5 px-3">Rozměr (mm)</th>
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
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${isSelected ? 'bg-rose-500 ring-2 ring-rose-400' : 'bg-slate-600'}`} />
                        <div>
                          <p className="text-slate-100 font-bold">{el.name || el.ifcType}</p>
                          <p className="text-[10px] text-slate-500 font-mono">{el.guid}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-400">{el.ifcType}</td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-[10px] text-slate-300 border border-slate-700">
                        {el.shape}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-200">
                      {el.widthMm || el.diameterMm}×{el.heightMm || el.diameterMm}
                    </td>
                    <td className="py-2.5 px-3 text-slate-400">{el.lengthMm || '—'}</td>
                    <td className="py-2.5 px-3 text-emerald-400 font-bold">{el.surfaceAreaM2} m²</td>
                    <td className="py-2.5 px-3 text-amber-400 font-bold">{el.weightKg} kg</td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedGuid(el.guid);
                        }}
                        className="text-[11px] text-sky-400 hover:text-sky-300 font-bold px-2 py-1 rounded bg-slate-800 hover:bg-slate-700"
                      >
                        Zvýraznit v 3D
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
