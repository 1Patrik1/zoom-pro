import React, { useEffect, useRef, useState, useMemo } from 'react';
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
  Box,
  Layers,
  Eye,
  EyeOff,
  RotateCw,
  Maximize2,
  Minimize2,
  Info,
  CheckCircle,
  FileSpreadsheet,
  AlertTriangle,
  Trash2,
  Plus,
  Flame,
  Droplet,
  Zap,
  Wind
} from 'lucide-react';

export const DISCIPLINE_COLORS = {
  STRUKTURA: 0x64748b,
  // VZT
  VZT_SUPPLY: 0x38bdf8,   // Přívod VZT - Azurová
  VZT_EXHAUST: 0xf97316,  // Odtah VZT - Oranžová
  VZT_DEFAULT: 0x0ea5e9,  // Obecná VZT - Modrá
  // VODA / ZTI
  VODA_COLD: 0x2563eb,    // Studená pitná voda - Modrá
  VODA_HOT: 0xef4444,     // Teplá užitková voda - Červená
  VODA_WASTE: 0x78350f,   // Kanalizace / Odpad - Hnědá
  // TOPENÍ
  TOPENI_FLOW: 0xd97706,  // Topná větev - Jantarová
  TOPENI_RETURN: 0x8b5cf6,// Zpátečka topení - Fialová
  // ELEKTRO
  ELEKTRO_TRAY: 0xeab308, // Kabelový žlab - Žlutá
  // OSTATNÍ
  DEFAULT: 0x94a3b8
};

export function Ifc3DViewer({
  elements = [],
  collisions = [],
  selectedGuid = null,
  selectedCollisionId = null,
  onSelectElement = () => {},
  onSelectCollision = () => {},
  onDeleteElement = null,
  showCollisions = true,
  showPlanGrid = true,
  underlayPlan = null,
  height = '520px'
}) {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const rendererRef = useRef(null);
  const cameraRef = useRef(null);
  const groupRef = useRef(null);
  const collisionGroupRef = useRef(null);
  const underlayGroupRef = useRef(null);
  const meshMapRef = useRef(new Map());

  const [wireframe, setWireframe] = useState(false);
  const [showUnderlay, setShowUnderlay] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [disciplineFilter, setDisciplineFilter] = useState('ALL');
  const [hoveredElement, setHoveredElement] = useState(null);
  const [hoveredCollision, setHoveredCollision] = useState(null);

  // Normalizace prvků a přiřazení barev dle profesí
  const processedElements = useMemo(() => {
    return elements.map((el, idx) => {
      const discipline = (el.discipline || 'VZT').toUpperCase();
      const name = (el.name || '').toUpperCase();
      let colorKey = 'DEFAULT';

      if (discipline === 'VZT') {
        if (name.includes('ODTAH') || name.includes('EXHAUST') || name.includes('V2')) colorKey = 'VZT_EXHAUST';
        else if (name.includes('PŘÍVOD') || name.includes('SUPPLY') || name.includes('V1')) colorKey = 'VZT_SUPPLY';
        else colorKey = 'VZT_DEFAULT';
      } else if (discipline === 'VODA') {
        if (name.includes('TEPLÁ') || name.includes('TUV') || name.includes('HOT')) colorKey = 'VODA_HOT';
        else if (name.includes('KANAL') || name.includes('ODPAD') || name.includes('WASTE')) colorKey = 'VODA_WASTE';
        else colorKey = 'VODA_COLD';
      } else if (discipline === 'TOPENI') {
        if (name.includes('ZPÁTEČKA') || name.includes('RETURN')) colorKey = 'TOPENI_RETURN';
        else colorKey = 'TOPENI_FLOW';
      } else if (discipline === 'ELEKTRO') {
        colorKey = 'ELEKTRO_TRAY';
      } else if (discipline === 'STRUKTURA') {
        colorKey = 'STRUKTURA';
      }

      // Rozměry
      const w = Math.max(0.05, (el.widthMm || el.diameterMm || 300) / 1000);
      const h = Math.max(0.05, (el.heightMm || el.diameterMm || 300) / 1000);
      const l = Math.max(0.1, (el.lengthMm || 1500) / 1000);
      const isRound = el.shape === 'ROUND' || (!el.heightMm && el.diameterMm);

      // Pozice
      const col = idx % 6;
      const row = Math.floor(idx / 6);
      const x = el.x != null ? el.x : (col - 2.5) * 1.8;
      const y = el.y != null ? el.y : 1.2 + (row % 3) * 0.8;
      const z = el.z != null ? el.z : -(Math.floor(row / 3)) * 2.0;

      return {
        ...el,
        discipline,
        colorKey,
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
    const heightPx = parseInt(height, 10) || 520;

    // SCÉNA
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0f1d);
    sceneRef.current = scene;

    // KAMERA
    const camera = new THREE.PerspectiveCamera(45, width / heightPx, 0.1, 1000);
    camera.position.set(7, 6, 9);
    camera.lookAt(0, 1.2, 0);
    cameraRef.current = camera;

    // RENDERER
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, heightPx);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.replaceChildren(renderer.domElement);
    rendererRef.current = renderer;

    // SVĚTLA
    scene.add(new THREE.AmbientLight(0xffffff, 0.95));
    const dirLight1 = new THREE.DirectionalLight(0x38bdf8, 2.2);
    dirLight1.position.set(10, 18, 12);
    scene.add(dirLight1);
    const dirLight2 = new THREE.DirectionalLight(0xf59e0b, 1.3);
    dirLight2.position.set(-10, -5, -10);
    scene.add(dirLight2);

    // Mřížka stavby / podkladový plán
    const grid = new THREE.GridHelper(24, 24, 0x334155, 0x1e293b);
    grid.position.y = 0;
    scene.add(grid);

    // Skupiny pro geometrii a kolize
    const modelGroup = new THREE.Group();
    scene.add(modelGroup);
    groupRef.current = modelGroup;

    const colGroup = new THREE.Group();
    scene.add(colGroup);
    collisionGroupRef.current = colGroup;

    // Orbit interakce
    let isDragging = false;
    let prevMousePos = { x: 0, y: 0 };
    let spherical = { radius: 11, theta: 0.8, phi: 1.05 };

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

      // Raycasting
      const rect = container.getBoundingClientRect();
      const mouse = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(mouse, camera);

      // Kontrola kolizí
      const colIntersects = raycaster.intersectObjects(colGroup.children);
      if (colIntersects.length > 0 && colIntersects[0].object.userData?.collisionId) {
        setHoveredCollision(colIntersects[0].object.userData.collision);
        setHoveredElement(null);
        return;
      }
      setHoveredCollision(null);

      // Kontrola prvků
      const elemIntersects = raycaster.intersectObjects(modelGroup.children);
      if (elemIntersects.length > 0 && elemIntersects[0].object.userData?.guid) {
        setHoveredElement(elemIntersects[0].object.userData);
      } else {
        setHoveredElement(null);
      }
    };

    const onMouseUp = () => { isDragging = false; };
    const onWheel = (e) => {
      e.preventDefault();
      spherical.radius = Math.max(2, Math.min(30, spherical.radius + e.deltaY * 0.015));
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

      // Priorita: kliknutí na kolizní marker
      const colIntersects = raycaster.intersectObjects(colGroup.children);
      if (colIntersects.length > 0 && colIntersects[0].object.userData?.collisionId) {
        onSelectCollision(colIntersects[0].object.userData.collision);
        return;
      }

      // Kliknutí na prvek
      const elemIntersects = raycaster.intersectObjects(modelGroup.children);
      if (elemIntersects.length > 0 && elemIntersects[0].object.userData?.guid) {
        onSelectElement(elemIntersects[0].object.userData.guid);
      }
    };

    container.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    container.addEventListener('wheel', onWheel, { passive: false });
    container.addEventListener('click', onClick);

    let animId;
    let clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      // Rotace kamery
      if (autoRotate && !isDragging) {
        spherical.theta += 0.005;
        updateCameraPos();
      }

      // Pulzování kolizních majáků
      colGroup.children.forEach((mesh) => {
        if (mesh.userData?.isBeacon) {
          const s = 1 + Math.sin(elapsed * 4) * 0.15;
          mesh.scale.set(s, s, s);
        }
      });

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
      disposeObject3D(scene);
      renderer.dispose();
      try { renderer.forceContextLoss?.(); } catch { /* ignore */ }
      renderer.domElement?.remove?.();
    };
  }, [height, autoRotate]);

  // Vykreslení těles prvků
  useEffect(() => {
    if (!groupRef.current) return;
    const group = groupRef.current;

    while (group.children.length > 0) {
      const obj = group.children[0];
      disposeObject3D(obj);
      group.remove(obj);
    }
    meshMapRef.current.clear();

    processedElements.forEach((el) => {
      if (disciplineFilter !== 'ALL' && el.discipline !== disciplineFilter) return;

      const isSelected = el.guid === selectedGuid;
      const baseColor = isSelected ? 0xe11d48 : (DISCIPLINE_COLORS[el.colorKey] || DISCIPLINE_COLORS.DEFAULT);

      let geo;
      if (el.isRound) {
        geo = new THREE.CylinderGeometry(el.dimW / 2, el.dimW / 2, el.dimL, 16);
        geo.rotateZ(Math.PI / 2);
      } else {
        geo = new THREE.BoxGeometry(el.dimL, el.dimH, el.dimW);
      }

      const mat = new THREE.MeshStandardMaterial({
        color: baseColor,
        roughness: 0.35,
        metalness: 0.65,
        transparent: el.discipline === 'STRUKTURA',
        opacity: el.discipline === 'STRUKTURA' ? 0.35 : 1,
        wireframe: wireframe,
        emissive: isSelected ? 0xbe123c : 0x000000,
        emissiveIntensity: isSelected ? 0.65 : 0.0
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(el.pos[0], el.pos[1], el.pos[2]);
      if (Number.isFinite(el.rotationY)) mesh.rotation.y = el.rotationY;
      mesh.userData = el;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const edges = new THREE.EdgesGeometry(geo);
      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: isSelected ? 0xffffff : 0x1e293b, linewidth: 1 })
      );
      mesh.add(line);

      group.add(mesh);
      meshMapRef.current.set(el.guid, mesh);
    });
  }, [processedElements, selectedGuid, wireframe, disciplineFilter]);

  // Vykreslení reálného 2D výkresu jako kalibrovaného podkladu ve 3D prostoru
  useEffect(() => {
    if (!underlayGroupRef.current) return;
    const uGroup = underlayGroupRef.current;
    while (uGroup.children.length > 0) {
      const obj = uGroup.children[0];
      obj.geometry?.dispose?.();
      obj.material?.map?.dispose?.();
      obj.material?.dispose?.();
      uGroup.remove(obj);
    }
    if (!showUnderlay || !underlayPlan?.dataUrl) return;

    let disposed = false;
    const loader = new THREE.TextureLoader();
    loader.load(underlayPlan.dataUrl, (texture) => {
      if (disposed || !underlayGroupRef.current) {
        texture.dispose();
        return;
      }
      texture.colorSpace = THREE.SRGBColorSpace;
      const geo = new THREE.PlaneGeometry(underlayPlan.widthM || 16, underlayPlan.depthM || 11);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: underlayPlan.opacity ?? 0.92,
        side: THREE.DoubleSide
      });
      const plane = new THREE.Mesh(geo, mat);
      plane.position.y = 0.02;
      uGroup.add(plane);
    });
    return () => { disposed = true; };
  }, [underlayPlan, showUnderlay]);

  // Vykreslení kolizních bodů ve 3D scéně
  useEffect(() => {
    if (!collisionGroupRef.current) return;
    const colGroup = collisionGroupRef.current;

    while (colGroup.children.length > 0) {
      const obj = colGroup.children[0];
      disposeObject3D(obj);
      colGroup.remove(obj);
    }

    if (!showCollisions) return;

    collisions.forEach((c, idx) => {
      // 3D souřadnice kolize
      const coords = c.coordinates3d || {};
      const cx = coords.x != null ? Number(coords.x) : (idx % 4 - 1.5) * 2.2;
      const cy = coords.y != null ? Number(coords.y) : 1.8 + (idx % 2) * 0.6;
      const cz = coords.z != null ? Number(coords.z) : -(Math.floor(idx / 4)) * 2.5;

      const isCritical = (c.severity || 'WARNING').toUpperCase() === 'CRITICAL';
      const colColor = isCritical ? 0xf43f5e : 0xf59e0b;
      const isSelected = c.id === selectedCollisionId;

      // Maják kolize (osmistěn)
      const beaconGeo = new THREE.OctahedronGeometry(0.35, 0);
      const beaconMat = new THREE.MeshStandardMaterial({
        color: colColor,
        emissive: colColor,
        emissiveIntensity: isSelected ? 0.9 : 0.5,
        wireframe: false
      });

      const beaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
      beaconMesh.position.set(cx, cy, cz);
      beaconMesh.userData = { isBeacon: true, collisionId: c.id, collision: c };

      // Paprsek k podlaze
      const beamGeo = new THREE.CylinderGeometry(0.015, 0.015, cy, 8);
      const beamMat = new THREE.MeshBasicMaterial({ color: colColor, transparent: true, opacity: 0.5 });
      const beamMesh = new THREE.Mesh(beamGeo, beamMat);
      beamMesh.position.set(cx, cy / 2, cz);

      // Terč na podlaze
      const ringGeo = new THREE.RingGeometry(0.15, 0.35, 16);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({ color: colColor, side: THREE.DoubleSide });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.position.set(cx, 0.01, cz);

      colGroup.add(beaconMesh);
      colGroup.add(beamMesh);
      colGroup.add(ringMesh);
    });
  }, [collisions, showCollisions, selectedCollisionId]);

  return (
    <div className="relative w-full rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 shadow-2xl">
      {/* 3D Canvas */}
      <div ref={mountRef} style={{ height }} className="w-full cursor-grab active:cursor-grabbing" />

      {/* Ovládací lišta vlevo nahoře */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2 bg-slate-900/85 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-700/60 shadow-lg text-xs">
        <span className="font-bold text-slate-200 flex items-center gap-1.5">
          <Box className="w-4 h-4 text-sky-400" />
          Multi-3D Model ({processedElements.length})
        </span>

        {collisions.length > 0 && (
          <span className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-300 border border-rose-500/20 font-bold text-[11px]">
            <AlertTriangle className="w-3 h-3 text-rose-400" />
            {collisions.length} kolizí
          </span>
        )}

        <div className="h-4 w-px bg-slate-700 mx-1" />

        <button
          onClick={() => setAutoRotate(!autoRotate)}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors font-medium ${
            autoRotate ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          <RotateCw className={`w-3.5 h-3.5 ${autoRotate ? 'animate-spin' : ''}`} />
          Rotace
        </button>

        <button
          onClick={() => setWireframe(!wireframe)}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors font-medium ${
            wireframe ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Drátový
        </button>

        {underlayPlan?.dataUrl && (
          <button
            onClick={() => setShowUnderlay(!showUnderlay)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors font-medium ${
              showUnderlay ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {showUnderlay ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            2D Podklad
          </button>
        )}

        {selectedGuid && onDeleteElement && (
          <button
            onClick={() => onDeleteElement(selectedGuid)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-900/40 hover:bg-rose-900/70 text-rose-300 border border-rose-700/60 transition-colors font-bold"
            title="Smazat vybraný prvek z modelu"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Smazat prvek
          </button>
        )}
      </div>

      {/* Filtry profesí vpravo nahoře */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5 bg-slate-900/85 backdrop-blur-md px-2.5 py-1.5 rounded-xl border border-slate-700/60 shadow-lg text-xs">
        {[
          { id: 'ALL', label: 'Vše' },
          { id: 'VZT', label: 'VZT', icon: Wind, color: 'text-sky-400' },
          { id: 'VODA', label: 'Voda / ZTI', icon: Droplet, color: 'text-blue-400' },
          { id: 'TOPENI', label: 'Topení', icon: Flame, color: 'text-orange-400' },
          { id: 'ELEKTRO', label: 'Elektro', icon: Zap, color: 'text-yellow-400' }
        ].map((prof) => {
          const Icon = prof.icon;
          return (
            <button
              key={prof.id}
              onClick={() => setDisciplineFilter(prof.id)}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition-all ${
                disciplineFilter === prof.id
                  ? 'bg-slate-800 text-white font-bold border border-slate-600 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {Icon && <Icon className={`w-3.5 h-3.5 ${prof.color}`} />}
              {prof.label}
            </button>
          );
        })}
      </div>

      {/* HUD Info: Detail prvku nebo kolize */}
      {(hoveredCollision || hoveredElement || selectedGuid) && (
        <div className="absolute bottom-3 left-3 z-10 max-w-sm bg-slate-900/95 backdrop-blur-md p-3.5 rounded-xl border border-slate-700 shadow-2xl text-xs text-slate-200 animate-fadeIn">
          {hoveredCollision ? (
            <div>
              <div className="flex items-center gap-2 text-rose-400 font-bold border-b border-slate-700 pb-1.5 mb-2">
                <AlertTriangle className="w-4 h-4" />
                <span>3D Kolize: {hoveredCollision.kind || 'Prostorový konflikt'}</span>
              </div>
              <p className="text-slate-300 text-xs mb-1.5">{hoveredCollision.description || hoveredCollision.message || 'Konflikt tras v prostoru.'}</p>
              <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-400 font-mono">
                <div>Podlaží: <span className="text-white">{hoveredCollision.coordinates3d?.floor || '1.NP'}</span></div>
                <div>Osa: <span className="text-white">{hoveredCollision.coordinates3d?.gridAxis || 'Osa B-2'}</span></div>
              </div>
            </div>
          ) : (
            (() => {
              const el = hoveredElement || processedElements.find((e) => e.guid === selectedGuid);
              if (!el) return null;
              return (
                <div>
                  <div className="flex items-center justify-between border-b border-slate-700 pb-1.5 mb-2">
                    <span className="font-bold text-sky-400 truncate max-w-[200px]">{el.name || el.ifcType}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                      {el.discipline}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                    <div>Profese: <span className="text-slate-300 font-semibold">{el.discipline}</span></div>
                    <div>Tvar: <span className="text-slate-300">{el.shape}</span></div>
                    <div>Dimenze: <span className="text-slate-200 font-bold">{el.widthMm || el.diameterMm}×{el.heightMm || el.diameterMm} mm</span></div>
                    <div>Délka: <span className="text-slate-200 font-bold">{el.lengthMm || 1500} mm</span></div>
                    <div>Plocha: <span className="text-emerald-400 font-bold">{el.surfaceAreaM2 || 'auto'} m²</span></div>
                    <div>Hmotnost: <span className="text-amber-400 font-bold">{el.weightKg || 'auto'} kg</span></div>
                  </div>
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* Nápověda ovládání */}
      <div className="absolute bottom-3 right-3 z-10 bg-slate-900/75 backdrop-blur-sm px-2.5 py-1 rounded-lg border border-slate-800 text-[10px] text-slate-400 pointer-events-none">
        🖱️ Levé tl. rotace · Kolečko zoom · Klik na prvek/kolizi
      </div>
    </div>
  );
}
