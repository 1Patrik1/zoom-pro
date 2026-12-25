import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

function disposeObject3D(root) {
  if (!root) return;
  root.traverse((obj) => {
    obj.geometry?.dispose?.();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        m?.map?.dispose?.();
        m?.dispose?.();
      }
    }
  });
}
import {
  Layers,
  RotateCcw,
  MapPin,
  Sliders,
  Zap,
  Droplets,
  Building2,
  Crosshair,
  Save,
} from 'lucide-react';

function resolveCoords(collision, index = 0) {
  let detail = collision?.detailJson;
  if (typeof detail === 'string') {
    try { detail = JSON.parse(detail); } catch { detail = {}; }
  }
  const c = collision?.coordinates3d || detail?.coordinates3d;
  if (c && Number.isFinite(Number(c.x))) {
    return {
      x: Number(c.x),
      y: Number(c.y ?? 8.2),
      z: Number(c.z ?? 3.1),
      floor: c.floor || '1.NP',
      zone: collision?.zoneLabel || detail?.zoneLabel || c.zone || 'Hlavní koridor TZB'
    };
  }
  // Deterministické výchozí pozice na půdorysu stavby podle indexu kolize
  const presets = [
    { x: 14.5, y: 8.2, z: 3.1, floor: '1.NP', zone: 'Strojovna VZT — větev A' },
    { x: 8.0, y: 12.5, z: 2.9, floor: '1.NP', zone: 'Křížení VZT a elektro žlabu' },
    { x: 20.2, y: 6.4, z: 3.4, floor: '2.NP', zone: 'Stoupačka ZTI / VZT' },
    { x: 11.4, y: 15.0, z: 2.7, floor: '1.PP', zone: 'Páteřní rozvod suterén' },
  ];
  return presets[index % presets.length];
}

export function Collision3DViewer({
  selectedCollision,
  allCollisions = [],
  onSelectCollision,
  onSaveCoordinates,
  saving = false
}) {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const vztGroupRef = useRef(null);
  const electroGroupRef = useRef(null);
  const ztiGroupRef = useRef(null);
  const structureGroupRef = useRef(null);
  const markersGroupRef = useRef(null);
  const activeBeaconRef = useRef(null);

  const selectedIndex = Math.max(0, allCollisions.findIndex((c) => c.id === selectedCollision?.id));
  const initialCoords = resolveCoords(selectedCollision, selectedIndex);

  const [coords, setCoords] = useState(initialCoords);
  const [layers, setLayers] = useState({ vzt: true, electro: true, zti: true, structure: true });
  const [cameraPreset, setCameraPreset] = useState('ISO');
  const [showSliders, setShowSliders] = useState(true);

  const orbitRef = useRef({
    isDragging: false,
    prevX: 0,
    prevY: 0,
    theta: Math.PI / 4,
    phi: Math.PI / 3,
    radius: 26,
    target: new THREE.Vector3(0, 2, 0),
  });

  useEffect(() => {
    setCoords(resolveCoords(selectedCollision, Math.max(0, allCollisions.findIndex((c) => c.id === selectedCollision?.id))));
  }, [selectedCollision, allCollisions]);

  const toScenePos = (c) => new THREE.Vector3((Number(c.x) || 14) - 14, Number(c.z) || 3, (Number(c.y) || 9) - 9);

  const updateCameraPosition = () => {
    const cam = cameraRef.current;
    if (!cam) return;
    const { theta, phi, radius, target } = orbitRef.current;
    const safePhi = Math.max(0.15, Math.min(Math.PI / 2 - 0.05, phi));
    cam.position.x = target.x + radius * Math.sin(safePhi) * Math.cos(theta);
    cam.position.y = target.y + radius * Math.cos(safePhi);
    cam.position.z = target.z + radius * Math.sin(safePhi) * Math.sin(theta);
    cam.lookAt(target);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    const width = container.clientWidth || 760;
    const height = container.clientHeight || 440;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060b16);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 500);
    cameraRef.current = camera;
    updateCameraPosition();

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      container.innerHTML = '';
      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;
    } catch {
      return undefined;
    }

    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const dirLight = new THREE.DirectionalLight(0x93c5fd, 1.2);
    dirLight.position.set(16, 28, 18);
    scene.add(dirLight);

    const grid = new THREE.GridHelper(32, 32, 0x1e3a8a, 0x0f172a);
    scene.add(grid);

    // 1. Stavební konstrukce (sloupy + průvlaky)
    const structureGroup = new THREE.Group();
    const colMat = new THREE.MeshStandardMaterial({ color: 0x334155, transparent: true, opacity: 0.55 });
    [-10, 0, 10].forEach((cx) => {
      [-6, 6].forEach((cz) => {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.2, 0.6), colMat);
        col.position.set(cx, 2.6, cz);
        structureGroup.add(col);
      });
    });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(24, 0.45, 0.5), colMat);
    beam.position.set(0, 4.4, 0);
    structureGroup.add(beam);
    scene.add(structureGroup);
    structureGroupRef.current = structureGroup;

    // 2. VZT potrubí (hlavní čtyřhranné + kruhová SPIRO odbočka)
    const vztGroup = new THREE.Group();
    const vztMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, metalness: 0.45, roughness: 0.3 });
    const mainDuct = new THREE.Mesh(new THREE.BoxGeometry(22, 0.7, 1.1), vztMat);
    mainDuct.position.set(0, 3.2, -0.8);
    vztGroup.add(mainDuct);

    const spiroBranch = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 11, 20), vztMat);
    spiroBranch.rotation.x = Math.PI / 2;
    spiroBranch.position.set(0.5, 3.1, 1.5);
    vztGroup.add(spiroBranch);
    scene.add(vztGroup);
    vztGroupRef.current = vztGroup;

    // 3. Elektro kabelové žlaby
    const electroGroup = new THREE.Group();
    const elMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.3, roughness: 0.4 });
    const tray = new THREE.Mesh(new THREE.BoxGeometry(18, 0.16, 0.5), elMat);
    tray.position.set(-1, 3.15, 0.2);
    electroGroup.add(tray);
    scene.add(electroGroup);
    electroGroupRef.current = electroGroup;

    // 4. ZTI Voda & Topení
    const ztiGroup = new THREE.Group();
    const ztiMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, metalness: 0.4, roughness: 0.3 });
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 14, 16), ztiMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(1, 2.85, -0.4);
    ztiGroup.add(pipe);
    scene.add(ztiGroup);
    ztiGroupRef.current = ztiGroup;

    // 5. Skupina majáčků kolizí
    const markersGroup = new THREE.Group();
    scene.add(markersGroup);
    markersGroupRef.current = markersGroup;

    // Aktivní majáček (pulzující koule + prstenec)
    const activeBeacon = new THREE.Group();
    const coreSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e })
    );
    const pulseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.85, 32),
      new THREE.MeshBasicMaterial({ color: 0xfb7185, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
    );
    pulseRing.rotation.x = Math.PI / 2;
    activeBeacon.add(coreSphere);
    activeBeacon.add(pulseRing);
    scene.add(activeBeacon);
    activeBeaconRef.current = activeBeacon;

    let animId;
    let tick = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      tick += 0.04;
      if (activeBeaconRef.current) {
        const s = 1 + 0.22 * Math.sin(tick * 2);
        activeBeaconRef.current.scale.set(s, s, s);
      }
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!mountRef.current || !rendererRef.current || !cameraRef.current) return;
      const w = mountRef.current.clientWidth || 760;
      const h = mountRef.current.clientHeight || 440;
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animId);
      disposeObject3D(scene);
      renderer.dispose();
      try { renderer.forceContextLoss?.(); } catch { /* ignore */ }
      renderer.domElement?.remove?.();
    };
  }, []);

  // Aktualizace viditelnosti vrstev
  useEffect(() => {
    if (vztGroupRef.current) vztGroupRef.current.visible = layers.vzt;
    if (electroGroupRef.current) electroGroupRef.current.visible = layers.electro;
    if (ztiGroupRef.current) ztiGroupRef.current.visible = layers.zti;
    if (structureGroupRef.current) structureGroupRef.current.visible = layers.structure;
  }, [layers]);

  // Aktualizace pozice aktivního majáčku a ostatních kolizí
  useEffect(() => {
    if (activeBeaconRef.current) {
      const pos = toScenePos(coords);
      activeBeaconRef.current.position.copy(pos);
    }
    const mg = markersGroupRef.current;
    if (!mg) return;
    while (mg.children.length > 0) {
      const obj = mg.children[0];
      disposeObject3D(obj);
      mg.remove(obj);
    }
    allCollisions.forEach((col, idx) => {
      if (col.id === selectedCollision?.id) return;
      const c = resolveCoords(col, idx);
      const pos = toScenePos(c);
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 16, 16),
        new THREE.MeshBasicMaterial({
          color: (col.severity || '').toUpperCase() === 'CRITICAL' ? 0xef4444 : 0xf59e0b
        })
      );
      marker.position.copy(pos);
      mg.add(marker);
    });
  }, [coords, allCollisions, selectedCollision]);

  function applyPreset(preset) {
    setCameraPreset(preset);
    if (preset === 'TOP') {
      orbitRef.current.theta = 0;
      orbitRef.current.phi = 0.2;
      orbitRef.current.radius = 28;
    } else if (preset === 'SIDE') {
      orbitRef.current.theta = Math.PI / 2;
      orbitRef.current.phi = Math.PI / 2.3;
      orbitRef.current.radius = 24;
    } else if (preset === 'FOCUS') {
      const pos = toScenePos(coords);
      orbitRef.current.target.copy(pos);
      orbitRef.current.radius = 12;
      orbitRef.current.phi = Math.PI / 3;
    } else {
      orbitRef.current.target.set(0, 2, 0);
      orbitRef.current.theta = Math.PI / 4;
      orbitRef.current.phi = Math.PI / 3;
      orbitRef.current.radius = 26;
    }
    updateCameraPosition();
  }

  return (
    <div className="rounded-3xl border border-slate-800 bg-slate-900 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.25em] text-cyan-400">3D BIM / TZB Inspektor kolizí</p>
          <h3 className="mt-1 text-lg font-black text-white">
            {selectedCollision
              ? `Prostorová lokalizace kolize — ${coords.zone} (${coords.floor})`
              : '3D digitální dvojče křížení tras VZT, Elektro, ZTI a konstrukce'}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLayers((l) => ({ ...l, vzt: !l.vzt }))}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-black ${layers.vzt ? 'border-cyan-500/40 bg-cyan-500/20 text-cyan-300' : 'border-slate-800 bg-slate-950 text-slate-500'}`}
          >
            <Layers className="h-3.5 w-3.5" /> VZT
          </button>
          <button
            type="button"
            onClick={() => setLayers((l) => ({ ...l, electro: !l.electro }))}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-black ${layers.electro ? 'border-amber-500/40 bg-amber-500/20 text-amber-300' : 'border-slate-800 bg-slate-950 text-slate-500'}`}
          >
            <Zap className="h-3.5 w-3.5" /> Elektro
          </button>
          <button
            type="button"
            onClick={() => setLayers((l) => ({ ...l, zti: !l.zti }))}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-black ${layers.zti ? 'border-blue-500/40 bg-blue-500/20 text-blue-300' : 'border-slate-800 bg-slate-950 text-slate-500'}`}
          >
            <Droplets className="h-3.5 w-3.5" /> ZTI / Voda
          </button>
          <button
            type="button"
            onClick={() => setLayers((l) => ({ ...l, structure: !l.structure }))}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-black ${layers.structure ? 'border-slate-600 bg-slate-800 text-slate-200' : 'border-slate-800 bg-slate-950 text-slate-500'}`}
          >
            <Building2 className="h-3.5 w-3.5" /> Konstrukce
          </button>
          <button
            type="button"
            onClick={() => setShowSliders((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-black text-slate-300"
          >
            <Sliders className="h-3.5 w-3.5" /> Souřadnice X/Y/Z
          </button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
          <div
            ref={mountRef}
            onMouseDown={(e) => {
              orbitRef.current.isDragging = true;
              orbitRef.current.prevX = e.clientX;
              orbitRef.current.prevY = e.clientY;
            }}
            onMouseMove={(e) => {
              if (!orbitRef.current.isDragging) return;
              const dx = e.clientX - orbitRef.current.prevX;
              const dy = e.clientY - orbitRef.current.prevY;
              orbitRef.current.prevX = e.clientX;
              orbitRef.current.prevY = e.clientY;
              orbitRef.current.theta -= dx * 0.008;
              orbitRef.current.phi = Math.max(0.2, Math.min(Math.PI / 2 - 0.05, orbitRef.current.phi - dy * 0.008));
              updateCameraPosition();
            }}
            onMouseUp={() => { orbitRef.current.isDragging = false; }}
            onMouseLeave={() => { orbitRef.current.isDragging = false; }}
            className="h-[420px] w-full cursor-grab active:cursor-grabbing"
          />

          {/* Kamera presety */}
          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
            {[
              ['ISO', '3D Izo'],
              ['TOP', 'Půdorys'],
              ['SIDE', 'Bokorys'],
              ['FOCUS', 'Zoom na kolizi']
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`rounded-xl px-2.5 py-1 text-[11px] font-black backdrop-blur ${cameraPreset === key ? 'bg-cyan-500 text-slate-950' : 'bg-slate-900/80 text-slate-200 border border-slate-700'}`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => applyPreset('ISO')}
              className="rounded-xl border border-slate-700 bg-slate-900/80 px-2.5 py-1 text-[11px] font-black text-slate-300"
              title="Reset pohledu"
            >
              <RotateCcw className="inline h-3 w-3" />
            </button>
          </div>

          <div className="absolute bottom-3 left-3 flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur">
            <span className="flex items-center gap-1 font-mono text-rose-400">
              <Crosshair className="h-3.5 w-3.5" /> X: {coords.x} m | Y: {coords.y} m | V: {coords.z} m ({coords.floor})
            </span>
          </div>
        </div>

        {showSliders && (
          <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-950 p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-rose-400">
                <MapPin className="h-4 w-4" /> Pozice kolize ve stavbě
              </span>
              <span className="rounded-lg bg-rose-500/20 px-2 py-0.5 font-mono text-xs font-bold text-rose-300">{coords.floor}</span>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="flex justify-between text-slate-400"><span>Osa X (podélně)</span><b className="text-white">{coords.x} m</b></span>
              <input type="range" min="2" max="26" step="0.5" value={coords.x} onChange={(e) => setCoords((c) => ({ ...c, x: Number(e.target.value) }))} className="w-full" />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="flex justify-between text-slate-400"><span>Osa Y (příčně)</span><b className="text-white">{coords.y} m</b></span>
              <input type="range" min="2" max="16" step="0.5" value={coords.y} onChange={(e) => setCoords((c) => ({ ...c, y: Number(e.target.value) }))} className="w-full" />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="flex justify-between text-slate-400"><span>Výška Z (podhled)</span><b className="text-white">{coords.z} m</b></span>
              <input type="range" min="1.5" max="5.0" step="0.1" value={coords.z} onChange={(e) => setCoords((c) => ({ ...c, z: Number(e.target.value) }))} className="w-full" />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs">
                <span className="text-slate-400">Podlaží</span>
                <select value={coords.floor} onChange={(e) => setCoords((c) => ({ ...c, floor: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-2 text-xs font-bold text-white">
                  <option value="1.PP">1.PP (Suterén)</option>
                  <option value="1.NP">1.NP (Přízemí)</option>
                  <option value="2.NP">2.NP (Patro)</option>
                  <option value="Střecha">Strojovna / Střecha</option>
                </select>
              </label>
              <label className="block text-xs">
                <span className="text-slate-400">Zóna / Místnost</span>
                <input value={coords.zone} onChange={(e) => setCoords((c) => ({ ...c, zone: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-2 text-xs text-white" />
              </label>
            </div>

            {selectedCollision && onSaveCoordinates && (
              <button
                type="button"
                disabled={saving}
                onClick={() => onSaveCoordinates(selectedCollision.id, coords)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-cyan-600 px-4 py-2.5 text-xs font-black uppercase text-white shadow hover:bg-cyan-500 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Ukládám 3D pozici…' : 'Uložit 3D souřadnice kolize'}
              </button>
            )}

            {allCollisions.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-800 pt-3">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Rychlý výběr kolize ve 3D ({allCollisions.length})</p>
                <div className="max-h-32 space-y-1 overflow-auto pr-1">
                  {allCollisions.slice(0, 8).map((col, idx) => {
                    const active = col.id === selectedCollision?.id;
                    const c = resolveCoords(col, idx);
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => onSelectCollision && onSelectCollision(col)}
                        className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs ${active ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'}`}
                      >
                        <span className="truncate font-bold">{col.projectName || col.kind}</span>
                        <span className="font-mono text-[10px] text-slate-400">[{c.x}, {c.y}, {c.z}]</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
