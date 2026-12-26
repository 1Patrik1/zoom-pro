import React, { useState } from 'react';
import { Box, ChevronDown, Info, Ruler, ShieldAlert, Wrench, Layers } from 'lucide-react';
import { SiteCollision, Project, User, QrLabelSpec } from '../types';
import { CollisionsQrView } from './CollisionsQrView';
import { Vzt3DViewer } from './Vzt3DViewer';
import { Collision3DViewer } from './Collision3DViewer';

export interface Scenes3DViewProps {
  collisions: SiteCollision[];
  qrLabels?: QrLabelSpec[];
  projects?: Project[];
  currentUser?: User;
  onAddCollision?: (collision: Omit<SiteCollision, 'id' | 'createdAt'>) => void;
  onUpdateCollisionStatus?: (id: string, status: SiteCollision['status']) => void;
  onPrintQrLabel?: (id: string) => void;
  onUpdateQrLabel?: (id: string, updates: Partial<QrLabelSpec>) => void;
  onDeleteCollision?: (id: string) => void;
  initialScene?: 'vzt' | 'bim' | 'kolize';
}

interface SceneOption {
  id: 'vzt' | 'bim' | 'kolize';
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  tags: string[];
}

const SCENES: SceneOption[] = [
  {
    id: 'vzt',
    label: 'VZT trasa a tvarovky',
    icon: Ruler,
    description: '3D parametrický náhled VZT komponent, tvarovek a tras s reálnou geometrií a výpočtem materiálu.',
    tags: ['RouteBuilder 3D', 'katalog tvarovek', 'BOM kusovník'],
  },
  {
    id: 'bim',
    label: '3D BIM / IFC a stavební struktura',
    icon: Box,
    description: 'Prostorové uspořádání tras se stavební strukturou (sloupy, stěny, průchody) a detekcí přesahů.',
    tags: ['BIM / IFC', 'stavební prvky', 'detekce kolizí'],
  },
  {
    id: 'kolize',
    label: 'Kolize na stavbě a QR štítky',
    icon: ShieldAlert,
    description: 'Registr staveništních kolizí s 3D vizualizací pozice, foto-evidencí a generováním QR štítků.',
    tags: ['3D souřadnice', 'QR tisk', 'stavební deník'],
  },
];

export const Scenes3DView: React.FC<Scenes3DViewProps> = ({
  collisions,
  qrLabels = [],
  projects = [],
  currentUser,
  onAddCollision = () => {},
  onUpdateCollisionStatus = () => {},
  onPrintQrLabel = () => {},
  onUpdateQrLabel,
  onDeleteCollision,
  initialScene = 'vzt',
}) => {
  const [sceneId, setSceneId] = useState<'vzt' | 'bim' | 'kolize'>(() => {
    try {
      const saved = sessionStorage.getItem('zoompro:scenes3d:selected');
      if (saved === 'vzt' || saved === 'bim' || saved === 'kolize') return saved;
    } catch {
      // ignore
    }
    return initialScene;
  });

  const [selectedShape, setSelectedShape] = useState<'ROUND' | 'RECT'>('ROUND');
  const [diameter, setDiameter] = useState<number>(315);
  const [width, setWidth] = useState<number>(500);
  const [height, setHeight] = useState<number>(300);

  const activeScene = SCENES.find((s) => s.id === sceneId) || SCENES[0];
  const ActiveIcon = activeScene.icon;

  const handleSceneChange = (id: 'vzt' | 'bim' | 'kolize') => {
    setSceneId(id);
    try {
      sessionStorage.setItem('zoompro:scenes3d:selected', id);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      {/* Hlavní hlavička sjednoceného modulu */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 text-blue-400 font-bold text-xs uppercase tracking-wider mb-1">
              <Box className="w-4 h-4" />
              <span>Jednotný prostorový modul</span>
            </div>
            <h1 className="text-2xl font-black text-white">3D Scény & Modelování</h1>
            <p className="text-slate-400 text-sm mt-1 max-w-2xl">
              Sjednocené 3D zobrazení: parametrický trasovač VZT komponent, prostorové vztahy BIM/IFC a evidence kolizí s QR štítky.
            </p>
          </div>

          {/* Přepínač scén */}
          <div className="min-w-[280px]">
            <label htmlFor="scene-select" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Aktivní 3D Scéna
            </label>
            <div className="relative">
              <select
                id="scene-select"
                value={sceneId}
                onChange={(e) => handleSceneChange(e.target.value as any)}
                className="w-full appearance-none rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 pr-10 text-sm font-bold text-white transition focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              >
                {SCENES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            </div>
          </div>
        </div>

        {/* Informační lišta vybrané scény */}
        <div className="mt-4 flex flex-wrap items-start gap-3 rounded-2xl border border-slate-800 bg-slate-950 p-4">
          <span className="rounded-xl bg-blue-500/10 p-2 text-blue-400 mt-0.5">
            <ActiveIcon className="h-5 w-5" />
          </span>
          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-bold text-white">{activeScene.label}</h2>
            <p className="mt-0.5 text-xs text-slate-400">{activeScene.description}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {activeScene.tags.map((tag) => (
                <span key={tag} className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
                  {tag}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Tělo scény dle výběru */}
      {sceneId === 'vzt' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-3xl p-5 overflow-hidden">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center space-x-2">
                  <Wrench className="w-5 h-5 text-blue-400" />
                  <h3 className="font-bold text-white text-base">3D WebGL Náhled VZT Trasy</h3>
                </div>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setSelectedShape('ROUND')}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                      selectedShape === 'ROUND'
                        ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    Kruhové (Ø)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedShape('RECT')}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                      selectedShape === 'RECT'
                        ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    Čtyřhranné (WxH)
                  </button>
                </div>
              </div>

              <div className="h-[460px] rounded-2xl overflow-hidden border border-slate-800 bg-slate-950">
                <Vzt3DViewer
                  component={{
                    shape: selectedShape,
                    diameter: selectedShape === 'ROUND' ? diameter : undefined,
                    width: selectedShape === 'RECT' ? width : undefined,
                    height: selectedShape === 'RECT' ? height : undefined,
                    length: 1500,
                  }}
                  autoRotate
                />
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-5">
              <h3 className="font-bold text-white text-base flex items-center space-x-2">
                <Layers className="w-4 h-4 text-emerald-400" />
                <span>Geometrie tvarovky</span>
              </h3>

              {selectedShape === 'ROUND' ? (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Průměr Ø [mm]</label>
                    <select
                      value={diameter}
                      onChange={(e) => setDiameter(Number(e.target.value))}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white font-mono"
                    >
                      {[100, 125, 160, 200, 250, 315, 355, 400, 450, 500, 560, 630].map((d) => (
                        <option key={d} value={d}>
                          Ø {d} mm
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Šířka A [mm]</label>
                    <input
                      type="number"
                      step={50}
                      value={width}
                      onChange={(e) => setWidth(Number(e.target.value))}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Výška B [mm]</label>
                    <input
                      type="number"
                      step={50}
                      value={height}
                      onChange={(e) => setHeight(Number(e.target.value))}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white font-mono"
                    />
                  </div>
                </div>
              )}

              <div className="border-t border-slate-800 pt-4 space-y-2 text-xs text-slate-400">
                <div className="flex justify-between">
                  <span>Průřez potrubí:</span>
                  <span className="font-mono text-white font-semibold">
                    {selectedShape === 'ROUND'
                      ? `${(Math.PI * Math.pow(diameter / 2000, 2)).toFixed(3)} m²`
                      : `${((width * height) / 1000000).toFixed(3)} m²`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Plocha pláště na 1 m:</span>
                  <span className="font-mono text-white font-semibold">
                    {selectedShape === 'ROUND'
                      ? `${(Math.PI * (diameter / 1000)).toFixed(2)} m²/m`
                      : `${((2 * (width + height)) / 1000).toFixed(2)} m²/m`}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {sceneId === 'bim' && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5">
          <div className="flex items-center space-x-2 mb-4 text-emerald-400 font-bold text-sm">
            <Box className="w-5 h-5" />
            <span>3D Prostorová struktura stavby & kolizní scéna</span>
          </div>
          <div className="h-[520px] rounded-2xl overflow-hidden border border-slate-800 bg-slate-950">
            <Collision3DViewer
              collisions={collisions}
              onSelectCollision={() => {}}
            />
          </div>
        </div>
      )}

      {sceneId === 'kolize' && (
        <CollisionsQrView
          collisions={collisions}
          qrLabels={qrLabels}
          projects={projects}
          currentUser={currentUser}
          onAddCollision={onAddCollision}
          onUpdateCollisionStatus={onUpdateCollisionStatus}
          onPrintQrLabel={onPrintQrLabel}
          onUpdateQrLabel={onUpdateQrLabel}
          onDeleteCollision={onDeleteCollision}
        />
      )}

      {/* Patička s referencí na Master Plan */}
      <div className="rounded-3xl border border-slate-800 bg-slate-900 p-4 text-xs text-slate-400 flex items-center space-x-3">
        <Info className="w-4 h-4 text-blue-400 shrink-0" />
        <span>
          Tento sjednocený 3D pohled synchronizuje VZT geometrii (engineering-core), BIM prostorové entity a evidenci kolizí dle
          specifikace <strong>AGENT-INSTRUCTIONS-3D-SCENY</strong> a mapy modulů.
        </span>
      </div>
    </div>
  );
};
