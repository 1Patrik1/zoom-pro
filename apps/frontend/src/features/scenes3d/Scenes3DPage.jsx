import { Suspense, lazy, useState } from 'react';
import { Box, ChevronDown, Info, Ruler, ShieldAlert, Wrench } from 'lucide-react';

/**
 * 3D scény — jednotný modul pro všechny 3D pohledy aplikace.
 * Sjednocuje: VZT trasovač s kusovníkem (z Kalkulačky), 3D BIM / IFC
 * (výkresy → 3D včetně OCR anotací) a Kolize (detekce + 3D pozice).
 * Výběr scény je jedno rozbalovací menu; scény se načítají líně.
 */

export const SCENE_STORAGE_KEY = 'zoompro:scenes3d:selected';

export const SCENES = [
  {
    id: 'vzt',
    label: 'VZT trasa a kusovník',
    icon: Ruler,
    description: '3D sestavovač tras vzduchotechniky s vestavěným katalogem tvarovek, výpočtem a kusovníkem (BOM). Trasy se ukládají lokálně a přenáší se ze staré kalkulačky beze změny.',
    tags: ['RouteBuilder 3D', 'katalog tvarovek', 'BOM'],
  },
  {
    id: 'bim',
    label: '3D BIM / IFC — výkresy → 3D',
    icon: Box,
    description: 'Převod 2D výkresů (DXF vektorově, PDF/obrázky přes OCR) na 3D BIM scénu: rozměry potrubí, výšky montáže, strop, podlaží, sloupy a stěny. Zahrnuje IFC elementy a výkazový pohled.',
    tags: ['DXF', 'OCR anotace', 'IFC elementy', 'struktura budovy'],
  },
  {
    id: 'kolize',
    label: 'Kolize a QR štítky',
    icon: ShieldAlert,
    description: 'Registr kolizí s 3D náhledem umístění a tiskem QR štítků. Data kolizí zůstávají na původním místě — jen se sem přesunul vstup do modulu.',
    tags: ['3D pozice', 'QR štítky', 'evidence'],
  },
];

function readStoredSceneId() {
  try {
    const saved = sessionStorage.getItem(SCENE_STORAGE_KEY);
    if (saved && SCENES.some((s) => s.id === saved)) return saved;
  } catch { /* ignore storage restrictions */ }
  return 'vzt';
}

const LazyCollisionsPage = lazy(() => import('../collisions/CollisionsPage.jsx').then((m) => ({ default: m.CollisionsPage })));
const LazyIfcPage = lazy(() => import('../ifc/IfcPage.jsx').then((m) => ({ default: m.IfcPage })));
const LazyRouteBuilder3D = lazy(() => import('../vzt/RouteBuilder3D.jsx').then((m) => ({ default: m.RouteBuilder3D })));

export function Scenes3DPage({ db = {}, token = null, user = null, onNavigateTab = () => {}, storageKey = null }) {
  const [sceneId, setSceneId] = useState(readStoredSceneId);
  const scene = SCENES.find((s) => s.id === sceneId) ?? SCENES[0];
  const SceneIcon = scene.icon;
  // Stejný klíč uložišť tras jako v Kalkulačce — uložené trasy zůstávají kompatibilní.
  const routeKey = storageKey ?? `zoompro:engineering-plan:${db.company?.id || 'local'}`;

  function handleSceneChange(event) {
    const nextId = event.target.value;
    setSceneId(nextId);
    try {
      sessionStorage.setItem(SCENE_STORAGE_KEY, nextId);
    } catch { /* ignore storage restrictions */ }
  }

  return (
    <div className="flex min-h-full flex-col gap-5 p-3 sm:p-4 md:p-6">
      <header className="rounded-3xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-xl font-black text-blue-400">
              <Box className="h-6 w-6 shrink-0" aria-hidden="true" />
              3D scény
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-400">
              Všechny 3D pohledy aplikace na jednom místě: trasovač VZT z kalkulačky, převod výkresů do 3D (BIM/IFC) i kolize.
              Zvolte scénu z rozbalovacího menu.
            </p>
          </div>
          <div className="w-full sm:w-auto sm:min-w-[280px]">
            <label htmlFor="scene-select" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Vybraná scéna
            </label>
            <div className="relative">
              <select
                id="scene-select"
                aria-label="Výběr 3D scény"
                aria-describedby="scene-description"
                value={sceneId}
                onChange={handleSceneChange}
                className="w-full appearance-none rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 pr-10 text-sm font-bold text-white transition focus:border-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
              >
                {SCENES.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-start gap-3 rounded-2xl border border-slate-800 bg-slate-950 p-3.5 sm:p-4">
          <span className="mt-0.5 rounded-xl bg-blue-500/10 p-2 text-blue-400" aria-hidden="true"><SceneIcon className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white">{scene.label}</p>
            <p id="scene-description" className="mt-1 text-sm text-slate-400">{scene.description}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {scene.tags.map((tag) => (
                <li key={tag} className="rounded-full border border-slate-700 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">{tag}</li>
              ))}
            </ul>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <Suspense fallback={(
          <div className="flex h-64 items-center justify-center rounded-3xl border border-slate-800 bg-slate-900 text-sm text-slate-400" role="status" aria-live="polite">
            Načítám 3D scénu…
          </div>
        )}>
          {sceneId === 'vzt' && <RouteBuilder3DScene storageKey={routeKey} />}
          {sceneId === 'bim' && <LazyIfcPage db={db} token={token} onNavigateTab={onNavigateTab} />}
          {sceneId === 'kolize' && <LazyCollisionsPage db={db} token={token} user={user} />}
        </Suspense>
      </main>

      <footer className="rounded-3xl border border-slate-800 bg-slate-900 p-4 text-sm text-slate-400">
        <p className="flex items-start gap-2">
          <Info className="mt-0.5 h-4 w-4 flex-none text-blue-400" aria-hidden="true" />
          <span>
            Modul nahrazuje původní samostatné záložky <strong className="text-slate-200">3D BIM / IFC</strong> a <strong className="text-slate-200">Kolize</strong>
            {' '}a 3D záložku <strong className="text-slate-200">Kalkulačky</strong> — výpočty a data zůstávají beze změny, jen se spravují odtud.
            Výpočty dimenzí a tlakových ztrát najdete nadále v Kalkulačce.
          </span>
        </p>
      </footer>
    </div>
  );
}

/** Scéna VZT trasovače — 3D editor s katalogem a BOM (přesunuto z Kalkulačky). */
function RouteBuilder3DScene({ storageKey }) {
  return (
    <section className="space-y-4 rounded-3xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-black text-blue-400">
          <Wrench className="h-5 w-5 shrink-0" aria-hidden="true" />
          Trasy a kusovník
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          3D editor tras s katalogem tvarovek, směrováním, větvemi a automatickým kusovníkem. Uložené trasy z Kalkulačky se načtou automaticky.
        </p>
      </div>
      <LazyRouteBuilder3D storageKey={storageKey} />
    </section>
  );
}
