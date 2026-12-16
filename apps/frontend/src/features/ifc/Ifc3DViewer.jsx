import React, { useEffect, useRef, useState, useMemo } from 'react';
import * as THREE from 'three';
import {
  Box,
  Layers,
  Eye,
  EyeOff,
  RotateCw,
  Maximize2,
  Minimize2,
  Info,
  CheckCircle,
  FileSpreadsheet
} from 'lucide-react';

const SYSTEM_COLORS = {
  SUPPLY: 0x38bdf8,   // Přívod - Světle modrá
  EXHAUST: 0xf97316,  // Odtah - Oranžová
  OUTSIDE: 0x10b981,  // Venkovní - Zelená
  RELIEF: 0xa855f7,   // Výfuk - Fialová
  DEFAULT: 0x94a3b8   // Ostatní / obecné VZT - Ocelová
};

export function Ifc3DViewer({
  elements = [],
  selectedGuid = null,
  onSelectElement = () => {},
  height = '500px'
}) {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const rendererRef = useRef(null);
  const cameraRef = useRef(null);
  const groupRef = useRef(null);
  const meshMapRef = useRef(new Map());

  const [wireframe, setWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [systemFilter, setSystemFilter] = useState('ALL');
  const [hoveredElement, setHoveredElement] = useState(null);

  // Zpracování prvků s detekcí VZT systémů
  const processedElements = useMemo(() => {
    return elements.map((el, idx) => {
      const name = (el.name || '').toUpperCase();
      const type = (el.ifcType || '').toUpperCase();
      let sys = 'DEFAULT';
      if (name.includes('PŘÍVOD') || name.includes('SUPPLY') || name.includes('V1')) sys = 'SUPPLY';
      else if (name.includes('ODTAH') || name.includes('EXHAUST') || name.includes('V2')) sys = 'EXHAUST';
      else if (name.includes('VENK') || name.includes('OUTSIDE')) sys = 'OUTSIDE';
      else if (name.includes('VÝFUK') || name.includes('RELIEF')) sys = 'RELIEF';

      // Pozice a rozměry (převod mm -> m)
      const w = Math.max(0.1, (el.widthMm || el.diameterMm || 400) / 1000);
      const h = Math.max(0.1, (el.heightMm || el.diameterMm || 300) / 1000);
      const l = Math.max(0.2, (el.lengthMm || 1500) / 1000);
      const isRound = el.shape === 'ROUND' || (!el.heightMm && el.diameterMm);

      // Procedurální rozložení modelu pokud chybí 3D transformační matice
      const col = idx % 6;
      const row = Math.floor(idx / 6);
      const x = el.x != null ? el.x : (col - 2.5) * 1.8;
      const y = el.y != null ? el.y : 1.5 + (row % 3) * 0.9;
      const z = el.z != null ? el.z : -(Math.floor(row / 3)) * 2.2;

      return {
        ...el,
        system: sys,
        dimW: w,
        dimH: h,
        dimL: l,
        isRound,
        pos: [x, y, z]
      };
    });
  }, [elements]);

  useEffect(() => {
    if (!mountRef.current) return;
    const container = mountRef.current;
    const width = container.clientWidth || 800;
    const heightPx = parseInt(height, 10) || 500;

    // 1. SCÉNA
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0f1d);
    sceneRef.current = scene;

    // 2. KAMERA
    const camera = new THREE.PerspectiveCamera(45, width / heightPx, 0.1, 1000);
    camera.position.set(6, 5, 8);
    camera.lookAt(0, 1.5, 0);
    cameraRef.current = camera;

    // 3. RENDERER
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, heightPx);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.replaceChildren(renderer.domElement);
    rendererRef.current = renderer;

    // Osvětlení
    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const dirLight1 = new THREE.DirectionalLight(0x38bdf8, 2.0);
    dirLight1.position.set(10, 15, 10);
    scene.add(dirLight1);
    const dirLight2 = new THREE.DirectionalLight(0xf59e0b, 1.2);
    dirLight2.position.set(-10, -5, -10);
    scene.add(dirLight2);

    // Mřížka stavby
    const grid = new THREE.GridHelper(20, 20, 0x334155, 0x1e293b);
    grid.position.y = 0;
    scene.add(grid);

    // Skupina prvků
    const modelGroup = new THREE.Group();
    scene.add(modelGroup);
    groupRef.current = modelGroup;

    // Interakce myší (OrbitControls emulace)
    let isDragging = false;
    let prevMousePos = { x: 0, y: 0 };
    let spherical = { radius: 10, theta: 0.8, phi: 1.1 };

    const updateCameraPos = () => {
      camera.position.x = spherical.radius * Math.sin(spherical.phi) * Math.sin(spherical.theta);
      camera.position.y = spherical.radius * Math.cos(spherical.phi);
      camera.position.z = spherical.radius * Math.sin(spherical.phi) * Math.cos(spherical.theta);
      camera.lookAt(0, 1.2, 0);
    };
    updateCameraPos();

    const onMouseDown = (e) => {
      isDragging = true;
      prevMousePos = { x: e.clientX, y: e.clientY };
    };

    const onMouseMove = (e) => {
      if (isDragging) {
        const deltaX = e.clientX - prevMousePos.x;
        const deltaY = e.clientY - prevMousePos.y;
        spherical.theta -= deltaX * 0.007;
        spherical.phi = Math.max(0.1, Math.min(Math.PI / 2 - 0.05, spherical.phi - deltaY * 0.007));
        prevMousePos = { x: e.clientX, y: e.clientY };
        updateCameraPos();
      }

      // Raycasting pro hover
      const rect = container.getBoundingClientRect();
      const mouse = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(mouse, camera);
      const intersects = raycaster.intersectObjects(modelGroup.children);
      if (intersects.length > 0 && intersects[0].object.userData?.guid) {
        setHoveredElement(intersects[0].object.userData);
      } else {
        setHoveredElement(null);
      }
    };

    const onMouseUp = () => { isDragging = false; };
    const onWheel = (e) => {
      e.preventDefault();
      spherical.radius = Math.max(2, Math.min(25, spherical.radius + e.deltaY * 0.015));
      updateCameraPos();
    };

    const onClick = (e) => {
      const rect = container.getBoundingClientRect();
      const mouse = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(mouse, camera);
      const intersects = raycaster.intersectObjects(modelGroup.children);
      if (intersects.length > 0 && intersects[0].object.userData?.guid) {
        onSelectElement(intersects[0].object.userData.guid);
      }
    };

    container.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    container.addEventListener('wheel', onWheel, { passive: false });
    container.addEventListener('click', onClick);

    // Animační smyčka
    let animId;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (autoRotate && !isDragging) {
        spherical.theta += 0.005;
        updateCameraPos();
      }
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      const newW = container.clientWidth;
      camera.aspect = newW / heightPx;
      camera.updateProjectionMatrix();
      renderer.setSize(newW, heightPx);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      container.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      container.removeEventListener('wheel', onWheel);
      container.removeEventListener('click', onClick);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
    };
  }, [height, autoRotate]);

  // Vykreslení a aktualizace 3D VZT geometrie
  useEffect(() => {
    if (!groupRef.current) return;
    const group = groupRef.current;

    // Vyčištění starých objektů
    while (group.children.length > 0) {
      const obj = group.children[0];
      obj.geometry.dispose();
      obj.material.dispose();
      group.remove(obj);
    }
    meshMapRef.current.clear();

    // Vytvoření 3D těles pro každý VZT prvek
    processedElements.forEach((el) => {
      if (systemFilter !== 'ALL' && el.system !== systemFilter) return;

      const isSelected = el.guid === selectedGuid;
      const baseColor = isSelected ? 0xe11d48 : (SYSTEM_COLORS[el.system] || SYSTEM_COLORS.DEFAULT);

      let geo;
      if (el.isRound) {
        geo = new THREE.CylinderGeometry(el.dimW / 2, el.dimW / 2, el.dimL, 16);
        geo.rotateZ(Math.PI / 2); // Horizontální uložení potrubí
      } else {
        geo = new THREE.BoxGeometry(el.dimL, el.dimH, el.dimW);
      }

      const mat = new THREE.MeshStandardMaterial({
        color: baseColor,
        roughness: 0.35,
        metalness: 0.65,
        wireframe: wireframe,
        emissive: isSelected ? 0x9f1239 : 0x000000,
        emissiveIntensity: isSelected ? 0.6 : 0.0
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(el.pos[0], el.pos[1], el.pos[2]);
      mesh.userData = el;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      // Okrajové zvýraznění
      const edges = new THREE.EdgesGeometry(geo);
      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: isSelected ? 0xffffff : 0x1e293b, linewidth: 1 })
      );
      mesh.add(line);

      group.add(mesh);
      meshMapRef.current.set(el.guid, mesh);
    });
  }, [processedElements, selectedGuid, wireframe, systemFilter]);

  return (
    <div className="relative w-full rounded-2xl overflow-hidden border border-slate-800 bg-slate-950">
      {/* 3D Canvas */}
      <div ref={mountRef} style={{ height }} className="w-full cursor-grab active:cursor-grabbing" />

      {/* Ovládací lišta nahoře vlevo */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2 bg-slate-900/80 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-700/60 shadow-lg text-xs">
        <span className="font-bold text-slate-300 flex items-center gap-1.5">
          <Box className="w-4 h-4 text-sky-400" />
          VZT 3D Model ({processedElements.length} prvků)
        </span>
        <div className="h-4 w-px bg-slate-700 mx-1" />
        <button
          onClick={() => setAutoRotate(!autoRotate)}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors font-medium ${
            autoRotate ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
          title="Automatická rotace modelu"
        >
          <RotateCw className={`w-3.5 h-3.5 ${autoRotate ? 'animate-spin' : ''}`} />
          Rotace
        </button>
        <button
          onClick={() => setWireframe(!wireframe)}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors font-medium ${
            wireframe ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
          title="Drátový model (Wireframe)"
        >
          <Layers className="w-3.5 h-3.5" />
          Drátový
        </button>
      </div>

      {/* Filtry systémů nahoře vpravo */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5 bg-slate-900/80 backdrop-blur-md px-2.5 py-1.5 rounded-xl border border-slate-700/60 shadow-lg text-xs">
        <span className="text-[10px] uppercase font-bold text-slate-400 px-1">Větev:</span>
        {[
          { id: 'ALL', label: 'Vše' },
          { id: 'SUPPLY', label: 'Přívod', dot: 'bg-sky-400' },
          { id: 'EXHAUST', label: 'Odtah', dot: 'bg-orange-500' }
        ].map((sys) => (
          <button
            key={sys.id}
            onClick={() => setSystemFilter(sys.id)}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-lg font-medium transition-all ${
              systemFilter === sys.id ? 'bg-slate-800 text-white font-bold border border-slate-600' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {sys.dot && <span className={`w-2 h-2 rounded-full ${sys.dot}`} />}
            {sys.label}
          </button>
        ))}
      </div>

      {/* HUD Detail vybraného nebo najetého prvku dole vlevo */}
      {(hoveredElement || selectedGuid) && (
        <div className="absolute bottom-3 left-3 z-10 max-w-sm bg-slate-900/90 backdrop-blur-md p-3 rounded-xl border border-slate-700 shadow-xl text-xs text-slate-200 animate-fadeIn">
          {(() => {
            const el = hoveredElement || processedElements.find((e) => e.guid === selectedGuid);
            if (!el) return null;
            return (
              <>
                <div className="flex items-center justify-between border-b border-slate-700/60 pb-1.5 mb-2">
                  <span className="font-bold text-sky-400 truncate max-w-[200px]">{el.name || el.ifcType}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                    {el.guid?.slice(0, 8)}...
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                  <div>Typ: <span className="text-slate-400">{el.ifcType}</span></div>
                  <div>Tvar: <span className="text-slate-400">{el.shape}</span></div>
                  <div>Rozměry: <span className="text-slate-400 font-semibold">{el.widthMm || el.diameterMm}×{el.heightMm || el.diameterMm} mm</span></div>
                  <div>Délka: <span className="text-slate-400 font-semibold">{el.lengthMm || 1500} mm</span></div>
                  <div>Plocha pláště: <span className="text-emerald-400 font-bold">{el.surfaceAreaM2 ? `${el.surfaceAreaM2} m²` : 'auto'}</span></div>
                  <div>Hmotnost: <span className="text-amber-400 font-bold">{el.weightKg ? `${el.weightKg} kg` : 'auto'}</span></div>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* Nápověda ovládání dole vpravo */}
      <div className="absolute bottom-3 right-3 z-10 bg-slate-900/70 backdrop-blur-sm px-2.5 py-1 rounded-lg border border-slate-800 text-[10px] text-slate-400 pointer-events-none">
        🖱️ Levé tl. rotace · Kolečko přiblížení · Klik výběr prvku
      </div>
    </div>
  );
}
