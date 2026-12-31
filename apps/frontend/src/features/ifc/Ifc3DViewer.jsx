import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import * as THREE from 'three';
import { buildVztElementGroup, inferDuctType } from './vzt3dGeometry.js';
import { computeHangerGeometry, findNearestSnapTarget, getElementPorts } from './vztPorts.js';
import { clampCameraRadius, computePinchPanDelta, computeTwoPointerMetrics, getTapThreshold } from './vztTouchControls.js';
import {
  Box,
  Layers,
  Eye,
  EyeOff,
  RotateCw,
  AlertTriangle,
  Trash2,
  Plus,
  Flame,
  Droplet,
  Zap,
  Wind,
  Move,
  Crosshair,
  Copy,
  Save,
  ArrowUpDown
} from 'lucide-react';

function findElementUserData(obj) {
  let cur = obj;
  while (cur) {
    if (cur.userData?.guid) return cur.userData;
    cur = cur.parent;
  }
  return null;
}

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

export const DISCIPLINE_COLORS = {
  STRUKTURA: 0x64748b,
  VZT_SUPPLY: 0x38bdf8,
  VZT_EXHAUST: 0xf97316,
  VZT_DEFAULT: 0x0ea5e9,
  VZT_FITTING: 0xf59e0b,
  VODA_COLD: 0x2563eb,
  VODA_HOT: 0xef4444,
  VODA_WASTE: 0x78350f,
  TOPENI_FLOW: 0xd97706,
  TOPENI_RETURN: 0x8b5cf6,
  ELEKTRO_TRAY: 0xeab308,
  DEFAULT: 0x94a3b8
};

const DUCT_TYPE_OPTIONS = [
  { id: 'STRAIGHT', label: 'Rovné potrubí' },
  { id: 'RISER', label: 'Stoupačka / Svod (svislé)' },
  { id: 'ELBOW_90_UP', label: 'Koleno 90° nahoru ↑' },
  { id: 'ELBOW_90_DOWN', label: 'Koleno 90° dolů ↓' },
  { id: 'ELBOW_45_UP', label: 'Koleno 45° nahoru ↗' },
  { id: 'ELBOW_45_DOWN', label: 'Koleno 45° dolů ↘' },
  { id: 'ELBOW_90', label: 'Koleno 90°' },
  { id: 'ELBOW_45', label: 'Koleno 45°' },
  { id: 'TEE', label: 'T-kus / Odbočka' },
  { id: 'REDUCER', label: 'Redukce / Přechod' },
  { id: 'OFFSET', label: 'Etážka' },
  { id: 'DAMPER', label: 'Klapka (BSK/RKL)' },
  { id: 'SILENCER', label: 'Tlumič (SD)' },
  { id: 'DIFFUSER', label: 'Výustka / Anemostat' },
  { id: 'END_CAP', label: 'Koncové víko' }
];

function buildElementGeometry(el) {
  const dt = inferDuctType(el);
  const w = el.dimW;
  const h = el.dimH;
  const l = el.dimL;

  if (dt === 'REDUCER') {
    if (el.isRound) {
      const geo = new THREE.CylinderGeometry((w / 2) * 0.72, w / 2, l, 16);
      geo.rotateZ(Math.PI / 2);
      return geo;
    }
    const geo = new THREE.CylinderGeometry(Math.max(w, h) * 0.48, Math.max(w, h) * 0.7, l, 4);
    geo.rotateY(Math.PI / 4);
    geo.rotateZ(Math.PI / 2);
    return geo;
  }

  if (el.isRound) {
    const geo = new THREE.CylinderGeometry(w / 2, w / 2, l, 18);
    geo.rotateZ(Math.PI / 2);
    return geo;
  }

  return new THREE.BoxGeometry(l, h, w);
}

export function Ifc3DViewer({
  elements = [],
  collisions = [],
  selectedGuid = null,
  selectedCollisionId = null,
  onSelectElement = () => {},
  onSelectCollision = () => {},
  onDeleteElement = null,
  onUpdateElement = null,
  onAddConnectedElement = null,
  onDuplicateElement = null,
  onSaveElementToZone = null,
  onInsertTransition = null,
  onBuildVerticalStep = null,
  onFlipSection = null,
  onConnectElements = null,
  savingZoneGuid = '',
  showCollisions = true,
  underlayPlan = null,
  height = '560px'
}) {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const rendererRef = useRef(null);
  const cameraRef = useRef(null);
  const groupRef = useRef(null);
  const gizmoGroupRef = useRef(null);
  const collisionGroupRef = useRef(null);
  const underlayGroupRef = useRef(null);
  const meshMapRef = useRef(new Map());
  const cameraCtrlRef = useRef({
    spherical: { radius: 14, theta: 0.75, phi: 1.05 },
    target: new THREE.Vector3(0, 1.5, 0),
    update: () => {}
  });

  const [wireframe, setWireframe] = useState(false);
  const [showUnderlay, setShowUnderlay] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [disciplineFilter, setDisciplineFilter] = useState('ALL');
  const [interactionMode, setInteractionMode] = useState('orbit'); // 'orbit' | 'moveXZ' | 'moveY'
  const [stepMm, setStepMm] = useState(250);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [showHangers, setShowHangers] = useState(true);
  const [lastSnapInfo, setLastSnapInfo] = useState(null);
  const [riseStepMm, setRiseStepMm] = useState(1200);
  const [connectFromGuid, setConnectFromGuid] = useState(null);
  const [hoveredElement, setHoveredElement] = useState(null);
  const [hoveredCollision, setHoveredCollision] = useState(null);

  // Stabilní refy pro event listenery (aby se WebGL scéna neničila při každé změně stavu)
  const autoRotateRef = useRef(autoRotate);
  const modeRef = useRef(interactionMode);
  const selectedGuidRef = useRef(selectedGuid);
  const onSelectElementRef = useRef(onSelectElement);
  const onSelectCollisionRef = useRef(onSelectCollision);
  const onUpdateElementRef = useRef(onUpdateElement);
  const elementsRef = useRef(elements);
  const snapEnabledRef = useRef(snapEnabled);
  snapEnabledRef.current = snapEnabled;
  const connectFromRef = useRef(connectFromGuid);
  connectFromRef.current = connectFromGuid;
  const onConnectRef = useRef(onConnectElements);
  onConnectRef.current = onConnectElements;

  autoRotateRef.current = autoRotate;
  modeRef.current = interactionMode;
  selectedGuidRef.current = selectedGuid;
  onSelectElementRef.current = onSelectElement;
  onSelectCollisionRef.current = onSelectCollision;
  onUpdateElementRef.current = onUpdateElement;
  elementsRef.current = elements;

  const processedElements = useMemo(() => {
    return (Array.isArray(elements) ? elements : []).map((el, idx) => {
      const discipline = (el.discipline || 'VZT').toUpperCase();
      const name = (el.name || '').toUpperCase();
      const sys = String(el.systemType || '').toUpperCase();
      const dt = String(el.ductType || 'STRAIGHT').toUpperCase();
      let colorKey = 'DEFAULT';

      if (discipline === 'VZT') {
        if (dt === 'DAMPER' || dt === 'SILENCER') colorKey = 'VZT_FITTING';
        else if (sys === 'ODVOD' || sys === 'VYFUK' || name.includes('ODTAH') || name.includes('ODVOD') || name.includes('ABL') || name.includes('V2')) colorKey = 'VZT_EXHAUST';
        else if (sys === 'PRIVOD' || sys === 'CERSTVY' || name.includes('PŘÍVOD') || name.includes('SUPPLY') || name.includes('ZUL') || name.includes('V1')) colorKey = 'VZT_SUPPLY';
        else colorKey = 'VZT_DEFAULT';
      } else if (discipline === 'VODA') {
        if (name.includes('TEPLÁ') || name.includes('TUV') || name.includes('HOT')) colorKey = 'VODA_HOT';
        else if (name.includes('KANAL') || name.includes('ODPAD') || name.includes('WASTE')) colorKey = 'VODA_WASTE';
        else colorKey = 'VODA_COLD';
      } else if (discipline === 'TOPENI') {
        colorKey = (name.includes('ZPÁTEČKA') || name.includes('RETURN')) ? 'TOPENI_RETURN' : 'TOPENI_FLOW';
      } else if (discipline === 'ELEKTRO') {
        colorKey = 'ELEKTRO_TRAY';
      } else if (discipline === 'STRUKTURA') {
        colorKey = 'STRUKTURA';
      }

      const w = Math.max(0.05, (el.widthMm || el.diameterMm || 300) / 1000);
      const h = Math.max(0.05, (el.heightMm || el.diameterMm || 300) / 1000);
      const l = Math.max(0.1, (el.lengthMm || 1500) / 1000);
      const isRound = el.shape === 'ROUND' || (!el.heightMm && Boolean(el.diameterMm));

      const col = idx % 6;
      const row = Math.floor(idx / 6);
      const x = el.x != null ? Number(el.x) : (col - 2.5) * 1.8;
      const y = el.y != null ? Number(el.y) : 1.2 + (row % 3) * 0.8;
      const z = el.z != null ? Number(el.z) : -(Math.floor(row / 3)) * 2.0;

      return {
        ...el,
        discipline,
        ductType: dt,
        colorKey,
        dimW: w,
        dimH: h,
        dimL: l,
        isRound,
        pos: [x, y, z]
      };
    });
  }, [elements]);

  const selectedElement = useMemo(
    () => processedElements.find((e) => e.guid === selectedGuid) || null,
    [processedElements, selectedGuid]
  );

  // Vycentrovat kameru na prvky nebo podklad
  const fitCameraToScene = useCallback(() => {
    const ctrl = cameraCtrlRef.current;
    const pts = processedElements.filter((e) => e.discipline !== 'STRUKTURA');
    const source = pts.length ? pts : processedElements;

    if (source.length > 0) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const el of source) {
        const [x, y, z] = el.pos;
        const pad = Math.max(el.dimL, el.dimW) / 2;
        minX = Math.min(minX, x - pad); maxX = Math.max(maxX, x + pad);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y + el.dimH);
        minZ = Math.min(minZ, z - pad); maxZ = Math.max(maxZ, z + pad);
      }
      ctrl.target.set((minX + maxX) / 2, Math.max(1.0, (minY + maxY) / 2), (minZ + maxZ) / 2);
      const span = Math.max(maxX - minX, maxZ - minZ, 6);
      ctrl.spherical.radius = Math.max(6, Math.min(65, span * 1.15));
      ctrl.update();
      return;
    }

    if (underlayPlan?.widthM) {
      ctrl.target.set(0, 1.2, 0);
      ctrl.spherical.radius = Math.max(10, Math.min(65, Math.max(underlayPlan.widthM, underlayPlan.depthM || 10) * 0.95));
      ctrl.update();
    }
  }, [processedElements, underlayPlan]);

  // Inicializace WebGL scény (pouze při mountu nebo změně height)
  useEffect(() => {
    if (!mountRef.current) return;
    const container = mountRef.current;
    const width = container.clientWidth || 800;
    const heightPx = parseInt(height, 10) || 560;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0f1d);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(45, width / heightPx, 0.1, 1000);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, heightPx);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.replaceChildren(renderer.domElement);
    rendererRef.current = renderer;

    scene.add(new THREE.AmbientLight(0xffffff, 1.0));
    const dirLight1 = new THREE.DirectionalLight(0x38bdf8, 2.0);
    dirLight1.position.set(15, 25, 18);
    scene.add(dirLight1);
    const dirLight2 = new THREE.DirectionalLight(0xf59e0b, 1.2);
    dirLight2.position.set(-15, 10, -15);
    scene.add(dirLight2);

    const grid = new THREE.GridHelper(60, 60, 0x334155, 0x1e293b);
    grid.position.y = 0;
    scene.add(grid);

    // DŮLEŽITÉ: všechny 4 skupiny přidány do scény včetně underlayGroup + gizmoGroup
    const underlayGroup = new THREE.Group();
    scene.add(underlayGroup);
    underlayGroupRef.current = underlayGroup;

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);
    groupRef.current = modelGroup;

    const gizmoGroup = new THREE.Group();
    scene.add(gizmoGroup);
    gizmoGroupRef.current = gizmoGroup;

    const colGroup = new THREE.Group();
    scene.add(colGroup);
    collisionGroupRef.current = colGroup;

    const ctrl = cameraCtrlRef.current;
    const updateCameraPos = () => {
      const { spherical, target } = ctrl;
      camera.position.x = target.x + spherical.radius * Math.sin(spherical.phi) * Math.sin(spherical.theta);
      camera.position.y = target.y + spherical.radius * Math.cos(spherical.phi);
      camera.position.z = target.z + spherical.radius * Math.sin(spherical.phi) * Math.cos(spherical.theta);
      camera.lookAt(target);
    };
    ctrl.update = updateCameraPos;
    updateCameraPos();

    let dragKind = null; // 'orbit' | 'pan' | 'moveXZ' | 'moveY' | 'pinchPan'
    let dragStartMouse = { x: 0, y: 0 };
    let prevMousePos = { x: 0, y: 0 };
    let movedPx = 0;
    let draggedGuid = null;
    let dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    let dragOffset = new THREE.Vector3();
    let dragStartElY = 0;
    let activePointerId = null;
    let activePointerType = 'mouse';
    let hadMultiTouch = false;
    let prevPinchMetrics = null;
    const activePointers = new Map();

    const getMouseNdc = (e) => {
      const rect = container.getBoundingClientRect();
      return new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
    };

    const panCameraBy = (dx, dy) => {
      const panSpeed = ctrl.spherical.radius * 0.0018;
      const forward = new THREE.Vector3();
      camera.getWorldDirection(forward);
      forward.y = 0;
      if (forward.lengthSq() < 1e-6) {
        forward.set(-Math.sin(ctrl.spherical.theta), 0, -Math.cos(ctrl.spherical.theta));
      }
      forward.normalize();
      const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
      ctrl.target.addScaledVector(right, -dx * panSpeed);
      ctrl.target.addScaledVector(forward, dy * panSpeed);
    };

    const performSelectAt = (e) => {
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(getMouseNdc(e), camera);

      const colHits = raycaster.intersectObjects(colGroup.children);
      if (colHits.length > 0 && colHits[0].object.userData?.collisionId) {
        onSelectCollisionRef.current?.(colHits[0].object.userData.collision);
        return;
      }

      const elemHits = raycaster.intersectObjects(modelGroup.children, true);
      const hitObj = elemHits.find((h) => findElementUserData(h.object));
      if (hitObj) {
        const data = findElementUserData(hitObj.object);
        if (connectFromRef.current && connectFromRef.current !== data.guid && onConnectRef.current) {
          onConnectRef.current(connectFromRef.current, data.guid);
          setConnectFromGuid(null);
          return;
        }
        onSelectElementRef.current?.(data.guid);
      }
    };

    const isCanvasTarget = (target) => target === container || target === renderer.domElement;

    const onContextMenu = (e) => e.preventDefault();

    // iPadOS Safari / Android Chrome: zabrání systémovému scrollu a zoomu stránky při dotyku nad 3D plátnem
    const onTouchPrevent = (e) => {
      if (isCanvasTarget(e.target)) {
        e.preventDefault();
      }
    };

    const onPointerDown = (e) => {
      if (!isCanvasTarget(e.target)) return;
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;

      try { container.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pointerType: e.pointerType || 'mouse' });

      // 2 prsty -> Pinch-Zoom + 2-prstový Pan (zruší případný drag prvku)
      if (activePointers.size >= 2) {
        const pts = [...activePointers.values()];
        prevPinchMetrics = computeTwoPointerMetrics(pts[0], pts[1]);
        dragKind = 'pinchPan';
        draggedGuid = null;
        hadMultiTouch = true;
        movedPx = 999;
        return;
      }

      activePointerId = e.pointerId;
      activePointerType = e.pointerType || 'mouse';
      hadMultiTouch = false;
      prevPinchMetrics = null;
      dragStartMouse = { x: e.clientX, y: e.clientY };
      prevMousePos = { x: e.clientX, y: e.clientY };
      movedPx = 0;

      // Pravé tlačítko, Shift+levé nebo režim Posun kamery ('pan') = PAN
      if (
        (e.pointerType === 'mouse' && (e.button === 2 || (e.button === 0 && e.shiftKey))) ||
        modeRef.current === 'pan'
      ) {
        dragKind = 'pan';
        return;
      }

      // Tažení vybraného prvku v režimu moveXZ / moveY (funguje myší i prstem na tabletu)
      if ((modeRef.current === 'moveXZ' || modeRef.current === 'moveY') && onUpdateElementRef.current) {
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(getMouseNdc(e), camera);
        const hits = raycaster.intersectObjects(modelGroup.children, true);
        const hitMesh = hits.find((h) => findElementUserData(h.object));
        const hitData = hitMesh ? findElementUserData(hitMesh.object) : null;
        if (hitData?.guid) {
          onSelectElementRef.current?.(hitData.guid);
          draggedGuid = hitData.guid;
          const mesh = meshMapRef.current.get(hitData.guid);
          if (modeRef.current === 'moveXZ' && mesh) {
            dragKind = 'moveXZ';
            dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -mesh.position.y);
            const intersectPt = new THREE.Vector3();
            raycaster.ray.intersectPlane(dragPlane, intersectPt);
            dragOffset.copy(mesh.position).sub(intersectPt);
            return;
          }
          if (modeRef.current === 'moveY' && mesh) {
            dragKind = 'moveY';
            dragStartElY = mesh.position.y;
            return;
          }
        }
      }

      dragKind = 'orbit';
    };

    const onPointerMove = (e) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pointerType: e.pointerType || 'mouse' });
      }

      // Multi-touch Pinch-Zoom + 2-finger Pan
      if (dragKind === 'pinchPan' && activePointers.size >= 2) {
        const pts = [...activePointers.values()];
        const nextMetrics = computeTwoPointerMetrics(pts[0], pts[1]);
        if (prevPinchMetrics && nextMetrics) {
          const { radius, panDx, panDy } = computePinchPanDelta(prevPinchMetrics, nextMetrics, ctrl.spherical.radius);
          ctrl.spherical.radius = radius;
          panCameraBy(panDx, panDy);
          updateCameraPos();
        }
        prevPinchMetrics = nextMetrics;
        return;
      }

      if (dragKind && e.pointerId !== activePointerId) return;

      const dx = e.clientX - prevMousePos.x;
      const dy = e.clientY - prevMousePos.y;
      if (dragKind) {
        movedPx += Math.hypot(dx, dy);
      }

      if (dragKind === 'orbit') {
        ctrl.spherical.theta -= dx * 0.007;
        ctrl.spherical.phi = Math.max(0.08, Math.min(Math.PI / 2 - 0.04, ctrl.spherical.phi - dy * 0.007));
        prevMousePos = { x: e.clientX, y: e.clientY };
        updateCameraPos();
        return;
      }

      if (dragKind === 'pan') {
        panCameraBy(dx, dy);
        prevMousePos = { x: e.clientX, y: e.clientY };
        updateCameraPos();
        return;
      }

      if (dragKind === 'moveXZ' && draggedGuid && onUpdateElementRef.current) {
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(getMouseNdc(e), camera);
        const pt = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(dragPlane, pt)) {
          pt.add(dragOffset);
          const sx = Math.round(pt.x * 20) / 20;
          const sz = Math.round(pt.z * 20) / 20;
          let patch = { x: sx, z: sz };
          if (snapEnabledRef.current) {
            const curEl = elementsRef.current.find((item) => item.guid === draggedGuid);
            if (curEl) {
              const candidate = { ...curEl, x: sx, z: sz };
              const snap = findNearestSnapTarget(candidate, elementsRef.current, { maxDistanceM: 0.75 });
              if (snap) {
                patch = snap.snappedPatch;
                setLastSnapInfo({ ...snap, movingGuid: draggedGuid });
              } else {
                setLastSnapInfo((prev) => (prev?.movingGuid === draggedGuid ? null : prev));
              }
            }
          }
          onUpdateElementRef.current(draggedGuid, patch);
        }
        prevMousePos = { x: e.clientX, y: e.clientY };
        return;
      }

      if (dragKind === 'moveY' && draggedGuid && onUpdateElementRef.current) {
        const totalDy = dragStartMouse.y - e.clientY;
        const nextY = Math.max(0.2, Math.round((dragStartElY + totalDy * 0.015) * 20) / 20);
        let patch = { y: nextY };
        if (snapEnabledRef.current) {
          const curEl = elementsRef.current.find((item) => item.guid === draggedGuid);
          if (curEl) {
            const snap = findNearestSnapTarget({ ...curEl, y: nextY }, elementsRef.current, { maxDistanceM: 0.6 });
            if (snap && snap.verticalSnap) {
              patch = snap.snappedPatch;
              setLastSnapInfo({ ...snap, movingGuid: draggedGuid });
            }
          }
        }
        onUpdateElementRef.current(draggedGuid, patch);
        prevMousePos = { x: e.clientX, y: e.clientY };
        return;
      }

      // Hover raycasting pouze pro myš (na tabletu nezpomaluje FPS)
      if (e.pointerType !== 'mouse' || !isCanvasTarget(e.target)) return;
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(getMouseNdc(e), camera);

      const colHits = raycaster.intersectObjects(colGroup.children);
      if (colHits.length > 0 && colHits[0].object.userData?.collisionId) {
        setHoveredCollision(colHits[0].object.userData.collision);
        setHoveredElement(null);
        return;
      }
      setHoveredCollision(null);

      const elemHits = raycaster.intersectObjects(modelGroup.children, true);
      const hitObj = elemHits.find((h) => findElementUserData(h.object));
      if (hitObj) {
        setHoveredElement(findElementUserData(hitObj.object));
      } else {
        setHoveredElement(null);
      }
    };

    const onPointerUpOrCancel = (e) => {
      try { container.releasePointerCapture?.(e.pointerId); } catch { /* ignore */ }
      const wasActive = activePointers.has(e.pointerId);
      activePointers.delete(e.pointerId);

      // Pokud zůstal 1 prst po 2-prstovém pinchi, resetuj bez skoku kamery
      if (activePointers.size === 1) {
        const [[remId, remPos]] = activePointers.entries();
        activePointerId = remId;
        prevMousePos = { x: remPos.x, y: remPos.y };
        prevPinchMetrics = null;
        dragKind = null;
        draggedGuid = null;
        return;
      }

      // Krátký ťuk (Tap / Click) — výběr prvku, kolize nebo cíle pro Spojit
      if (
        e.type === 'pointerup' &&
        wasActive &&
        !hadMultiTouch &&
        movedPx <= getTapThreshold(e.pointerType || activePointerType) &&
        (e.pointerType !== 'mouse' || e.button === 0)
      ) {
        performSelectAt(e);
      }

      if (activePointers.size === 0) {
        dragKind = null;
        draggedGuid = null;
        activePointerId = null;
        prevPinchMetrics = null;
        hadMultiTouch = false;
      }
    };

    const onWheel = (e) => {
      e.preventDefault();
      ctrl.spherical.radius = clampCameraRadius(ctrl.spherical.radius * (e.deltaY > 0 ? 1.12 : 0.89));
      updateCameraPos();
    };

    container.addEventListener('contextmenu', onContextMenu);
    container.addEventListener('touchstart', onTouchPrevent, { passive: false });
    container.addEventListener('touchmove', onTouchPrevent, { passive: false });
    container.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUpOrCancel);
    window.addEventListener('pointercancel', onPointerUpOrCancel);
    container.addEventListener('wheel', onWheel, { passive: false });

    let animId;
    const clock = new THREE.Clock();
    const animate = () => {
      animId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      if (autoRotateRef.current && !dragKind) {
        ctrl.spherical.theta += 0.004;
        updateCameraPos();
      }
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
      if (!container) return;
      const newW = container.clientWidth || 800;
      camera.aspect = newW / heightPx;
      camera.updateProjectionMatrix();
      renderer.setSize(newW, heightPx);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      container.removeEventListener('contextmenu', onContextMenu);
      container.removeEventListener('touchstart', onTouchPrevent);
      container.removeEventListener('touchmove', onTouchPrevent);
      container.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUpOrCancel);
      window.removeEventListener('pointercancel', onPointerUpOrCancel);
      container.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', handleResize);
      disposeObject3D(scene);
      renderer.dispose();
      try { renderer.forceContextLoss?.(); } catch { /* ignore */ }
      renderer.domElement?.remove?.();
    };
  }, [height]);

  // Auto-fit při načtení nového podkladu nebo výrazné změně počtu prvků
  const prevCountRef = useRef(0);
  const prevUnderlayRef = useRef(null);
  useEffect(() => {
    const countChanged = Math.abs(processedElements.length - prevCountRef.current) > 1 || (prevCountRef.current === 0 && processedElements.length > 0);
    const underlayChanged = underlayPlan?.planId !== prevUnderlayRef.current;
    if (countChanged || underlayChanged) {
      prevCountRef.current = processedElements.length;
      prevUnderlayRef.current = underlayPlan?.planId || null;
      fitCameraToScene();
    }
  }, [processedElements.length, underlayPlan?.planId, fitCameraToScene]);

  // Vykreslení 3D prvků + osového gizma na vybraném prvku
  useEffect(() => {
    if (!groupRef.current || !gizmoGroupRef.current) return;
    const group = groupRef.current;
    const gizmoGroup = gizmoGroupRef.current;

    while (group.children.length > 0) {
      const obj = group.children[0];
      disposeObject3D(obj);
      group.remove(obj);
    }
    while (gizmoGroup.children.length > 0) {
      const obj = gizmoGroup.children[0];
      disposeObject3D(obj);
      gizmoGroup.remove(obj);
    }
    meshMapRef.current.clear();

    processedElements.forEach((el) => {
      if (disciplineFilter !== 'ALL' && el.discipline !== disciplineFilter && el.discipline !== 'STRUKTURA') return;

      const isSelected = el.guid === selectedGuid;
      const baseColor = isSelected ? 0xe11d48 : (DISCIPLINE_COLORS[el.colorKey] || DISCIPLINE_COLORS.DEFAULT);
      const meshGroup = buildVztElementGroup(el, { baseColor, isSelected, wireframe });
      meshGroup.position.set(el.pos[0], el.pos[1], el.pos[2]);
      if (Number.isFinite(el.rotationY)) meshGroup.rotation.y = el.rotationY;

      group.add(meshGroup);
      meshMapRef.current.set(el.guid, meshGroup);

      // 3D osové gizmo + připojovací porty + závěsy ke stropu kolem vybraného prvku
      if (isSelected) {
        const axes = new THREE.AxesHelper(Math.max(1.2, el.dimL * 0.65));
        axes.position.set(el.pos[0], el.pos[1], el.pos[2]);
        gizmoGroup.add(axes);

        // Připojovací porty (azurové koule na přírubách)
        const ports = getElementPorts(el);
        for (const port of ports) {
          const pMesh = new THREE.Mesh(
            new THREE.SphereGeometry(0.06, 12, 12),
            new THREE.MeshBasicMaterial({ color: port.id === 'branch' ? 0xf59e0b : 0x22d3ee })
          );
          pMesh.position.set(port.position.x, port.position.y, port.position.z);
          gizmoGroup.add(pMesh);
        }

        // 3D závěsy ke stropu (červené při kolizi OK > strop) + svislá kóta UK od podlahy
        if (showHangers) {
          const hg = computeHangerGeometry(el);
          if (hg) {
            const hangerGroup = new THREE.Group();
            hangerGroup.position.set(el.pos[0], 0, el.pos[2]);
            if (Number.isFinite(el.rotationY)) hangerGroup.rotation.y = el.rotationY;

            const rodColor = hg.collisionCeiling ? 0xf43f5e : 0x94a3b8;
            const rodMat = new THREE.MeshBasicMaterial({ color: rodColor });
            const rodH = Math.max(0.15, hg.rodLengthM);

            for (const ox of hg.xOffsets) {
              for (const oz of hg.zSide) {
                const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, rodH, 8), rodMat);
                rod.position.set(ox, hg.okM + rodH / 2, oz);
                hangerGroup.add(rod);

                const anchor = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.08), rodMat);
                anchor.position.set(ox, hg.ceilingM, oz);
                hangerGroup.add(anchor);
              }
              if (hg.zSide.length === 2) {
                const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, hg.trapezeWidthM), rodMat);
                bar.position.set(ox, hg.ukM - 0.02, 0);
                hangerGroup.add(bar);
              }
            }

            // Referenční svislice UK (od podlahy ke spodní hraně potrubí)
            if (hg.ukM > 0.05) {
              const ukLine = new THREE.Mesh(
                new THREE.CylinderGeometry(0.008, 0.008, hg.ukM, 6),
                new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75 })
              );
              ukLine.position.set(0, hg.ukM / 2, 0);
              hangerGroup.add(ukLine);
            }
            gizmoGroup.add(hangerGroup);
          }
        }
      }
    });
  }, [processedElements, selectedGuid, wireframe, disciplineFilter, showHangers]);

  // Vykreslení 2D podkladového plánu ve 3D
  useEffect(() => {
    if (!underlayGroupRef.current) return;
    const uGroup = underlayGroupRef.current;
    while (uGroup.children.length > 0) {
      const obj = uGroup.children[0];
      disposeObject3D(obj);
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
      texture.anisotropy = rendererRef.current?.capabilities?.getMaxAnisotropy?.() || 4;
      const geo = new THREE.PlaneGeometry(underlayPlan.widthM || 16, underlayPlan.depthM || 11);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: underlayPlan.opacity ?? 0.94,
        side: THREE.DoubleSide
      });
      const plane = new THREE.Mesh(geo, mat);
      plane.position.y = 0.02;
      uGroup.add(plane);
    });
    return () => { disposed = true; };
  }, [underlayPlan, showUnderlay]);

  // Kolizní majáky
  useEffect(() => {
    if (!collisionGroupRef.current) return;
    const colGroup = collisionGroupRef.current;
    while (colGroup.children.length > 0) {
      const obj = colGroup.children[0];
      disposeObject3D(obj);
      colGroup.remove(obj);
    }
    if (!showCollisions) return;

    (collisions || []).forEach((c, idx) => {
      const coords = c.coordinates3d || {};
      const cx = coords.x != null ? Number(coords.x) : (idx % 4 - 1.5) * 2.2;
      const cy = coords.y != null ? Number(coords.y) : 1.8 + (idx % 2) * 0.6;
      const cz = coords.z != null ? Number(coords.z) : -(Math.floor(idx / 4)) * 2.5;

      const isCritical = (c.severity || 'WARNING').toUpperCase() === 'CRITICAL';
      const colColor = isCritical ? 0xf43f5e : 0xf59e0b;
      const isSelected = c.id === selectedCollisionId;

      const beaconMesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.35, 0),
        new THREE.MeshStandardMaterial({ color: colColor, emissive: colColor, emissiveIntensity: isSelected ? 0.9 : 0.5 })
      );
      beaconMesh.position.set(cx, cy, cz);
      beaconMesh.userData = { isBeacon: true, collisionId: c.id, collision: c };

      const beamMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.015, 0.015, cy, 8),
        new THREE.MeshBasicMaterial({ color: colColor, transparent: true, opacity: 0.5 })
      );
      beamMesh.position.set(cx, cy / 2, cz);

      const ringGeo = new THREE.RingGeometry(0.15, 0.35, 16);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMesh = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: colColor, side: THREE.DoubleSide }));
      ringMesh.position.set(cx, 0.03, cz);

      colGroup.add(beaconMesh, beamMesh, ringMesh);
    });
  }, [collisions, showCollisions, selectedCollisionId]);

  const zoomCamera = (factor) => {
    const ctrl = cameraCtrlRef.current;
    ctrl.spherical.radius = clampCameraRadius(ctrl.spherical.radius * factor);
    ctrl.update();
  };

  const setCameraPreset = (preset) => {
    const ctrl = cameraCtrlRef.current;
    if (preset === 'top') {
      ctrl.spherical.phi = 0.08;
      ctrl.spherical.theta = 0;
    } else if (preset === 'side') {
      ctrl.spherical.phi = Math.PI / 2 - 0.05;
      ctrl.spherical.theta = 0;
    } else {
      ctrl.spherical.phi = 1.05;
      ctrl.spherical.theta = 0.75;
    }
    ctrl.update();
  };

  const nudge = (axis, deltaMm) => {
    if (!selectedElement || !onUpdateElement) return;
    const dM = deltaMm / 1000;
    const cur = selectedElement.pos;
    if (axis === 'x') onUpdateElement(selectedElement.guid, { x: Number((cur[0] + dM).toFixed(3)) });
    if (axis === 'y') onUpdateElement(selectedElement.guid, { y: Math.max(0.2, Number((cur[1] + dM).toFixed(3))) });
    if (axis === 'z') onUpdateElement(selectedElement.guid, { z: Number((cur[2] + dM).toFixed(3)) });
  };

  const rotateByDeg = (deg) => {
    if (!selectedElement || !onUpdateElement) return;
    const next = (Number(selectedElement.rotationY) || 0) + (deg * Math.PI) / 180;
    onUpdateElement(selectedElement.guid, { rotationY: Number(next.toFixed(4)) });
  };

  return (
    <div className="relative w-full rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 shadow-2xl">
      <div
        ref={mountRef}
        style={{ height, touchAction: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
        className={`w-full ${interactionMode === 'orbit' ? 'cursor-grab active:cursor-grabbing' : 'cursor-move'}`}
      />

      {/* Horní levá lišta: režim manipulace & pohled */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1.5 bg-slate-900/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-700/60 shadow-lg text-xs">
        <span className="font-bold text-slate-200 flex items-center gap-1.5">
          <Box className="w-4 h-4 text-sky-400" />
          3D ({processedElements.length})
        </span>

        <div className="h-4 w-px bg-slate-700 mx-0.5" />

        {/* Režimy ovládání myší */}
        <button
          type="button"
          onClick={() => setInteractionMode('orbit')}
          className={`flex items-center gap-1 px-2 py-1 rounded-lg font-bold ${interactionMode === 'orbit' ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
          title="Otáčet a posouvat kameru, klik vybírá prvek"
        >
          <RotateCw className="w-3.5 h-3.5" />
          Kamera
        </button>
          <button
            type="button"
            onClick={() => setInteractionMode('pan')}
            className={'px-2 py-1 rounded-lg font-medium ' + (interactionMode === 'pan' ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700')}
            title="Posun kamery 1 prstem (na tabletu bez myši)"
          >
            Posun
          </button>
        {onUpdateElement && (
          <>
            <button
              type="button"
              onClick={() => setInteractionMode('moveXZ')}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg font-bold ${interactionMode === 'moveXZ' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
              title="Chyťte prvek myší a posouvejte ho v půdorysu (X/Z)"
            >
              <Move className="w-3.5 h-3.5" />
              Posun X/Z
            </button>
            <button
              type="button"
              onClick={() => setInteractionMode('moveY')}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg font-bold ${interactionMode === 'moveY' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
              title="Chyťte prvek myší a táhněte nahoru/dolů pro změnu výšky Y"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              Výška Y
            </button>
          </>
        )}

        <div className="h-4 w-px bg-slate-700 mx-0.5" />

        <button
          type="button"
          onClick={fitCameraToScene}
          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 font-medium"
          title="Vycentrovat kameru na trasy"
        >
          <Crosshair className="w-3.5 h-3.5 text-sky-400" />
          Vycentrovat
        </button>

        <button type="button" onClick={() => zoomCamera(0.8)} className="px-2 py-1 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 font-black" title="Přiblížit (+)">+</button>
        <button type="button" onClick={() => zoomCamera(1.25)} className="px-2 py-1 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 font-black" title="Oddálit (−)">−</button>

        <button type="button" onClick={() => setCameraPreset('top')} className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 font-medium" title="Pohled shora (Půdorys)">Půdorys</button>
        <button type="button" onClick={() => setCameraPreset('side')} className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 font-medium" title="Boční pohled (Výšky UK/strop)">Bokorys</button>
        <button type="button" onClick={() => setCameraPreset('iso')} className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 font-medium" title="Izometrický pohled">Izo</button>

        <button
          type="button"
          onClick={() => setSnapEnabled((v) => !v)}
          className={'px-2 py-1 rounded-lg font-bold ' + (snapEnabled ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40' : 'bg-slate-800 text-slate-400')}
          title="Magnetické přichycení přírub (Port-to-Port)"
        >
          Snap {snapEnabled ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          onClick={() => setShowHangers((v) => !v)}
          className={'px-2 py-1 rounded-lg font-medium ' + (showHangers ? 'bg-slate-700 text-white border border-slate-500' : 'bg-slate-800 text-slate-400')}
          title="Zobrazit 3D závěsy ke stropu a kótu UK"
        >
          Závěsy
        </button>

        <button
          type="button"
          onClick={() => setAutoRotate(!autoRotate)}
          className={`px-2 py-1 rounded-lg font-medium ${autoRotate ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
        >
          Auto-rotace
        </button>

        <button
          type="button"
          onClick={() => setWireframe(!wireframe)}
          className={`flex items-center gap-1 px-2 py-1 rounded-lg font-medium ${wireframe ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
        >
          <Layers className="w-3.5 h-3.5" />
          Drátový
        </button>

        {underlayPlan?.dataUrl && (
          <button
            type="button"
            onClick={() => setShowUnderlay(!showUnderlay)}
            className={`flex items-center gap-1 px-2 py-1 rounded-lg font-medium ${showUnderlay ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
          >
            {showUnderlay ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            2D Podklad
          </button>
        )}
      </div>

      {/* Filtry profesí vpravo nahoře */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1 bg-slate-900/90 backdrop-blur-md px-2 py-1.5 rounded-xl border border-slate-700/60 shadow-lg text-xs">
        {[
          { id: 'ALL', label: 'Vše' },
          { id: 'VZT', label: 'VZT', icon: Wind, color: 'text-sky-400' },
          { id: 'VODA', label: 'Voda', icon: Droplet, color: 'text-blue-400' },
          { id: 'TOPENI', label: 'Topení', icon: Flame, color: 'text-orange-400' },
          { id: 'ELEKTRO', label: 'Elektro', icon: Zap, color: 'text-yellow-400' }
        ].map((prof) => {
          const Icon = prof.icon;
          return (
            <button
              key={prof.id}
              type="button"
              onClick={() => setDisciplineFilter(prof.id)}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg font-medium transition-all ${
                disciplineFilter === prof.id ? 'bg-slate-800 text-white font-bold border border-slate-600' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {Icon && <Icon className={`w-3.5 h-3.5 ${prof.color}`} />}
              {prof.label}
            </button>
          );
        })}
      </div>

      {/* Interaktivní AKČNÍ PANEL vybraného prvku / trasy (vpravo pod filtry) */}
      {selectedElement && onUpdateElement && (
        <div className="absolute top-16 right-3 z-20 w-72 max-h-[calc(100%-5.5rem)] overflow-y-auto rounded-2xl border border-sky-500/50 bg-slate-900/95 backdrop-blur-md p-3 shadow-2xl text-xs text-slate-200 space-y-2.5">
          <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2">
            <div className="min-w-0">
              <p className="font-black text-sky-400 truncate">{selectedElement.name || selectedElement.guid}</p>
              <p className="text-[10px] font-mono text-slate-400">
                X:{selectedElement.pos[0].toFixed(2)}m • Y:{selectedElement.pos[1].toFixed(2)}m • Z:{selectedElement.pos[2].toFixed(2)}m • {Math.round(((Number(selectedElement.rotationY) || 0) * 180) / Math.PI)}°
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectElement(null)}
              className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              ✕
            </button>
          </div>

          {/* Posun X / Y / Z + volba kroku */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase text-slate-400">Posun pozice</span>
              <select
                value={stepMm}
                onChange={(e) => setStepMm(Number(e.target.value))}
                className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] font-mono text-sky-300"
              >
                <option value={50}>krok 50 mm</option>
                <option value={100}>krok 100 mm</option>
                <option value={250}>krok 250 mm</option>
                <option value={500}>krok 500 mm</option>
                <option value={1000}>krok 1000 mm</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-1">
              <button type="button" onClick={() => nudge('x', -stepMm)} className="rounded-lg bg-slate-800 hover:bg-slate-700 py-1 font-bold text-rose-300">← −X</button>
              <button type="button" onClick={() => nudge('z', -stepMm)} className="rounded-lg bg-slate-800 hover:bg-slate-700 py-1 font-bold text-sky-300">↑ −Z</button>
              <button type="button" onClick={() => nudge('x', stepMm)} className="rounded-lg bg-slate-800 hover:bg-slate-700 py-1 font-bold text-rose-300">+X →</button>
              <button type="button" onClick={() => nudge('y', -stepMm)} className="rounded-lg bg-slate-800 hover:bg-slate-700 py-1 font-bold text-emerald-300">↓ −Y</button>
              <button type="button" onClick={() => nudge('z', stepMm)} className="rounded-lg bg-slate-800 hover:bg-slate-700 py-1 font-bold text-sky-300">↓ +Z</button>
              <button type="button" onClick={() => nudge('y', stepMm)} className="rounded-lg bg-slate-800 hover:bg-slate-700 py-1 font-bold text-emerald-300">↑ +Y</button>
            </div>
          </div>

          {/* Rotace */}
          <div className="space-y-1">
            <span className="text-[10px] font-black uppercase text-slate-400">Otočení trasy</span>
            <div className="grid grid-cols-4 gap-1">
              {[-90, -45, 45, 90].map((deg) => (
                <button
                  key={deg}
                  type="button"
                  onClick={() => rotateByDeg(deg)}
                  className="rounded-lg border border-slate-700 bg-slate-950 hover:bg-slate-800 py-1 font-mono font-bold text-amber-300"
                >
                  {deg > 0 ? `+${deg}°` : `${deg}°`}
                </button>
              ))}
            </div>
          </div>

          {/* Rychlé parametry */}
          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-0.5 col-span-2">
              <span className="text-[10px] text-slate-400">Typ prvku</span>
              <select
                value={selectedElement.ductType || 'STRAIGHT'}
                onChange={(e) => onUpdateElement(selectedElement.guid, { ductType: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white"
              >
                {DUCT_TYPE_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </label>
            {selectedElement.isRound ? (
              <label className="space-y-0.5">
                <span className="text-[10px] text-slate-400">Průměr Ø (mm)</span>
                <input
                  type="number"
                  step="10"
                  min="50"
                  value={selectedElement.diameterMm || 250}
                  onChange={(e) => onUpdateElement(selectedElement.guid, { shape: 'ROUND', diameterMm: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
                />
              </label>
            ) : (
              <>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">Šířka A (mm)</span>
                  <input
                    type="number"
                    step="50"
                    min="50"
                    value={selectedElement.widthMm || 500}
                    onChange={(e) => onUpdateElement(selectedElement.guid, { widthMm: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">Výška B (mm)</span>
                  <input
                    type="number"
                    step="50"
                    min="50"
                    value={selectedElement.heightMm || 300}
                    onChange={(e) => onUpdateElement(selectedElement.guid, { heightMm: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
                  />
                </label>
              </>
            )}
            <label className="space-y-0.5">
              <span className="text-[10px] text-slate-400">Délka L (mm)</span>
              <input
                type="number"
                step="100"
                min="100"
                value={selectedElement.lengthMm || 1500}
                onChange={(e) => onUpdateElement(selectedElement.guid, { lengthMm: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-slate-400">Výška UK (mm)</span>
              <input
                type="number"
                step="50"
                value={selectedElement.ukMm ?? Math.round((selectedElement.pos[1] - selectedElement.dimH / 2) * 1000)}
                onChange={(e) => onUpdateElement(selectedElement.guid, { ukMm: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-white"
              />
            </label>
          </div>

          {lastSnapInfo && lastSnapInfo.movingGuid === selectedElement.guid && (
            <div className={'rounded-xl border px-2.5 py-2 text-[11px] space-y-1.5 ' + (lastSnapInfo.needsTransition ? 'border-amber-500/60 bg-amber-950/40 text-amber-200' : 'border-cyan-500/50 bg-cyan-950/30 text-cyan-200')}>
              <div className="font-bold">
                Přicvaknuto k: {lastSnapInfo.targetName}
              </div>
              {lastSnapInfo.needsTransition && onInsertTransition && (
                <button
                  type="button"
                  onClick={() => {
                    onInsertTransition(selectedElement.guid, lastSnapInfo);
                    setLastSnapInfo(null);
                  }}
                  className="w-full rounded-lg bg-amber-500 hover:bg-amber-400 py-1 text-[11px] font-black text-slate-950"
                >
                  Vložit přechod / redukci mezi porty
                </button>
              )}
            </div>
          )}

          {/* Svislé trasování (Nahoru / Dolů) */}
          {onBuildVerticalStep && (
            <div className="space-y-1.5 border-t border-slate-800 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase text-emerald-400">Svislé trasování (Nahoru / Dolů)</span>
                <select
                  value={riseStepMm}
                  onChange={(e) => setRiseStepMm(Number(e.target.value))}
                  className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] font-mono text-emerald-300"
                >
                  <option value={600}>+600 mm</option>
                  <option value={1000}>+1000 mm</option>
                  <option value={1200}>+1200 mm</option>
                  <option value={1500}>+1500 mm</option>
                  <option value={2500}>+2500 mm</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => onBuildVerticalStep(selectedElement.guid, 'UP', { riseMm: riseStepMm, continueHorizontal: true })}
                  className="rounded-lg bg-emerald-700/85 hover:bg-emerald-600 py-1.5 px-1.5 text-[11px] font-black text-white"
                  title="Vytvoří koleno nahoru + svislou stoupačku + výstupní koleno"
                >
                  ↑ Stoupačka nahoru
                </button>
                <button
                  type="button"
                  onClick={() => onBuildVerticalStep(selectedElement.guid, 'DOWN', { riseMm: riseStepMm, continueHorizontal: true })}
                  className="rounded-lg bg-teal-700/85 hover:bg-teal-600 py-1.5 px-1.5 text-[11px] font-black text-white"
                  title="Vytvoří koleno dolů + svislý svod + výstupní koleno"
                >
                  ↓ Svod dolů
                </button>
                {onAddConnectedElement && (
                  <>
                    <button
                      type="button"
                      onClick={() => onAddConnectedElement(selectedElement.guid, 'ELBOW_90_UP')}
                      className="rounded-lg border border-emerald-600/50 bg-emerald-950/40 hover:bg-emerald-900/50 py-1 text-[10px] font-bold text-emerald-300"
                    >
                      + Koleno 90° ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddConnectedElement(selectedElement.guid, 'ELBOW_90_DOWN')}
                      className="rounded-lg border border-teal-600/50 bg-teal-950/40 hover:bg-teal-900/50 py-1 text-[10px] font-bold text-teal-300"
                    >
                      + Koleno 90° ↓
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Akce nad trasou */}
          <div className="space-y-1.5 border-t border-slate-800 pt-2">
            <span className="text-[10px] font-black uppercase text-slate-400">Akce nad trasou</span>
            {onAddConnectedElement && (
              <div className="grid grid-cols-3 gap-1">
                <button type="button" onClick={() => onAddConnectedElement(selectedElement.guid, 'STRAIGHT')} className="rounded-lg bg-sky-700/80 hover:bg-sky-600 py-1 px-1 text-[10px] font-bold text-white">+ Trasa</button>
                <button type="button" onClick={() => onAddConnectedElement(selectedElement.guid, 'ELBOW_90')} className="rounded-lg bg-amber-700/80 hover:bg-amber-600 py-1 px-1 text-[10px] font-bold text-white">+ Koleno</button>
                <button type="button" onClick={() => onAddConnectedElement(selectedElement.guid, 'REDUCER')} className="rounded-lg bg-indigo-700/80 hover:bg-indigo-600 py-1 px-1 text-[10px] font-bold text-white">+ Redukce</button>
              </div>
            )}
            <div className="flex flex-wrap gap-1.5">
              {!selectedElement.isRound && onFlipSection && (
                <button
                  type="button"
                  onClick={() => onFlipSection(selectedElement.guid)}
                  className="rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-2 py-1.5 text-[11px] font-bold text-amber-300"
                  title="Otočit šířku a výšku průřezu (A ↔ B)"
                >
                  A↔B
                </button>
              )}
              {onConnectElements && (
                <button
                  type="button"
                  onClick={() => setConnectFromGuid((cur) => (cur === selectedElement.guid ? null : selectedElement.guid))}
                  className={'rounded-lg border px-2 py-1.5 text-[11px] font-bold ' + (connectFromGuid === selectedElement.guid ? 'border-cyan-400 bg-cyan-500 text-slate-950 animate-pulse' : 'border-cyan-700/60 bg-cyan-950/40 text-cyan-300 hover:bg-cyan-900/50')}
                  title="Klikněte a poté vyberte druhý prvek ve 3D pro automatické propojení (i mezi různými výškami)"
                >
                  {connectFromGuid === selectedElement.guid ? 'Klikni cíl…' : 'Spojit'}
                </button>
              )}
              {onDuplicateElement && (
                <button
                  type="button"
                  onClick={() => onDuplicateElement(selectedElement.guid)}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 py-1.5 text-[11px] font-bold text-slate-200"
                >
                  <Copy className="w-3 h-3" /> Kopie
                </button>
              )}
              {selectedElement.zoneId && onSaveElementToZone && (
                <button
                  type="button"
                  disabled={savingZoneGuid === selectedElement.guid}
                  onClick={() => onSaveElementToZone(selectedElement)}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 py-1.5 text-[11px] font-black text-white disabled:opacity-50"
                >
                  <Save className="w-3 h-3" /> {savingZoneGuid === selectedElement.guid ? 'Ukládám…' : 'Uložit DB'}
                </button>
              )}
              {onDeleteElement && (
                <button
                  type="button"
                  onClick={() => onDeleteElement(selectedElement.guid)}
                  className="flex items-center justify-center gap-1 rounded-lg border border-rose-700/60 bg-rose-950/60 hover:bg-rose-900/70 px-2.5 py-1.5 text-[11px] font-bold text-rose-300"
                  title="Smazat prvek"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* HUD vlevo dole */}
      {(hoveredCollision || hoveredElement) && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-10 max-w-xs bg-slate-900/95 backdrop-blur-md p-3 rounded-xl border border-slate-700 shadow-2xl text-xs text-slate-200">
          {hoveredCollision ? (
            <div>
              <div className="flex items-center gap-1.5 text-rose-400 font-bold mb-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>3D Kolize: {hoveredCollision.kind || 'Konflikt'}</span>
              </div>
              <p className="text-[11px] text-slate-300">{hoveredCollision.description || hoveredCollision.message}</p>
            </div>
          ) : (
            <div>
              <p className="font-bold text-sky-400 truncate">{hoveredElement.name || hoveredElement.ifcType}</p>
              <p className="text-[11px] font-mono text-slate-300">
                {hoveredElement.isRound ? `Ø${hoveredElement.diameterMm}` : `${hoveredElement.widthMm}×${hoveredElement.heightMm}`} mm • L={hoveredElement.lengthMm} mm • UK +{hoveredElement.ukMm ?? Math.round((hoveredElement.pos[1] - hoveredElement.dimH / 2) * 1000)} mm
              </p>
            </div>
          )}
        </div>
      )}

      <div className="absolute bottom-3 right-3 z-10 bg-slate-900/80 backdrop-blur-sm px-2.5 py-1 rounded-lg border border-slate-800 text-[10px] text-slate-400 pointer-events-none">
        Levé: rotace / pohyb prvku • Pravé nebo Shift: posun kamery • Kolečko: zoom • Klik: úpravy
      </div>
    </div>
  );
}
