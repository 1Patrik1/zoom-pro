import { Box3, MathUtils, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const viewPresets = {
  iso: [1, 0.8, 1.25], top: [0, 1, 1e-6], front: [0, 0, 1], back: [0, 0, -1],
  right: [1, 0, 0], left: [-1, 0, 0],
};

export function viewerKey({ key, shiftKey, ctrlKey, metaKey, altKey }) {
  if (ctrlKey || metaKey || altKey) return null;
  const directions = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  if (Object.hasOwn(directions, key)) return `${shiftKey ? 'pan' : 'orbit'}-${directions[key]}`;
  return ({ '+': 'closer', '=': 'closer', '-': 'farther', f: 'fit', r: 'reset' })[key.toLowerCase()] || null;
}

// OrbitControls emits start even on a tap. Track movement separately for scene picking.
export function bindViewerTap(canvas, onTap) {
  const pointers = new Set();
  let candidate;
  const down = event => {
    pointers.add(event.pointerId);
    candidate = pointers.size === 1 && event.button === 0
      ? { id: event.pointerId, x: event.clientX, y: event.clientY }
      : undefined;
  };
  const move = event => {
    if (candidate?.id === event.pointerId && Math.hypot(event.clientX - candidate.x, event.clientY - candidate.y) > 5) candidate = undefined;
  };
  const cancel = event => {
    pointers.delete(event.pointerId);
    if (candidate?.id === event.pointerId) candidate = undefined;
  };
  const up = event => {
    move(event);
    const tap = candidate?.id === event.pointerId;
    cancel(event);
    if (tap) onTap(event);
  };
  const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: cancel, lostpointercapture: cancel };
  for (const [name, listener] of Object.entries(events)) canvas.addEventListener(name, listener);
  return () => {
    for (const [name, listener] of Object.entries(events)) canvas.removeEventListener(name, listener);
  };
}

// Fit the corners against both frustum dimensions, accounting for depth in perspective.
export function frameBounds(box, direction, aspect, fov, padding = 1.16, near = 0) {
  if (box.isEmpty() || ![...box.min, ...box.max].every(Number.isFinite)) return null;
  const center = box.getCenter(new Vector3());
  const backward = direction.clone().normalize();
  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), backward);
  if (right.lengthSq() === 0) right.set(1, 0, 0);
  right.normalize();
  const up = new Vector3().crossVectors(backward, right);
  const tan = Math.tan(MathUtils.degToRad(fov / 2));
  const span = Math.max(box.getSize(new Vector3()).length(), 0.001);
  let distance = span * 0.05;
  let halfHeight = span * 0.025;
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const offset = new Vector3(x, y, z).sub(center);
    const extent = padding * Math.max(Math.abs(offset.dot(right)) / aspect, Math.abs(offset.dot(up)));
    halfHeight = Math.max(halfHeight, extent);
    distance = Math.max(distance, offset.dot(backward) + Math.max(extent / tan, span * 0.05, near * 2));
  }
  return { center, distance, halfHeight, span };
}

export function createViewerCamera(canvas, {
  position, target = [0, 0, 0], fov = 45, near = 0.01, far = 1000,
  bounds, autoRotate = false, autoRotateSpeed = 2, visual = {}, applyVisual = () => {},
}) {
  const perspective = new PerspectiveCamera(fov, 1, near, far);
  const orthographic = new OrthographicCamera(-1, 1, 1, -1, near, far);
  const controls = new OrbitControls(perspective, canvas);
  controls.autoRotateSpeed = autoRotateSpeed;
  controls.target.fromArray(target);
  perspective.position.fromArray(position);
  let aspect = 1;
  let projection = 'perspective';
  let rotation = autoRotate && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let view = 'iso';
  let settings = { ...visual };
  let previousTime;
  let homeFrame = false;
  let modelSpan;
  const originalDirection = perspective.position.clone().sub(controls.target).normalize();
  const tan = Math.tan(MathUtils.degToRad(fov / 2));
  const listeners = new Set();
  const emit = () => listeners.forEach(listener => listener());
  const setOrthoHeight = halfHeight => {
    orthographic.zoom = 1;
    orthographic.top = halfHeight;
    orthographic.bottom = -halfHeight;
    orthographic.left = -halfHeight * aspect;
    orthographic.right = halfHeight * aspect;
    controls.minZoom = 0.05;
    controls.maxZoom = modelSpan ? Math.max(1, halfHeight / Math.max(near, modelSpan * 0.002)) : 100;
    orthographic.updateProjectionMatrix();
  };

  const sync = () => {
    controls.update(0);
    controls.object.updateMatrixWorld();
  };

  function markManual() {
    homeFrame = false;
    if (!rotation && view === '') return;
    rotation = false;
    controls.autoRotate = false;
    view = '';
    emit();
  }

  function fit(direction = controls.object.position.clone().sub(controls.target).normalize()) {
    const result = frameBounds(bounds() || new Box3(), direction, aspect, fov, 1.16, near);
    if (!result) return false;
    const { center, distance, halfHeight, span } = result;
    modelSpan = span;
    controls.minDistance = Math.max(near * 2, span * 0.002);
    controls.maxDistance = Math.max(distance * 20, span * 20);
    perspective.far = orthographic.far = Math.max(far, controls.maxDistance * 2);
    perspective.updateProjectionMatrix();
    controls.target.copy(center);
    controls.object.position.copy(center).addScaledVector(direction, Math.max(distance, controls.minDistance));
    setOrthoHeight(halfHeight);
    sync();
    return true;
  }

  function setProjection(next) {
    if (projection === next || (next !== 'perspective' && next !== 'orthographic')) return;
    const old = controls.object;
    const offset = old.position.clone().sub(controls.target);
    projection = next;
    if (next === 'orthographic') {
      setOrthoHeight(offset.length() * tan);
      orthographic.position.copy(old.position);
      controls.object = orthographic;
    } else {
      const distance = orthographic.top / orthographic.zoom / tan;
      perspective.position.copy(controls.target).addScaledVector(offset.normalize(), distance);
    controls.object = perspective;
    }
    sync();
    emit();
  }

  function setRotation(next) {
    rotation = next;
    controls.autoRotate = next;
    if (next) view = '';
    emit();
  }

  function frameHome() {
    homeFrame = true;
    if (!fit(originalDirection)) {
      controls.target.fromArray(target);
      controls.object.position.fromArray(position);
      setOrthoHeight(controls.object.position.distanceTo(controls.target) * tan);
      sync();
    }
  }

  function command(action) {
    if (action === 'reset') {
      setRotation(false);
      setProjection('perspective');
      view = 'iso';
      frameHome();
    } else if (action === 'fit') {
      setRotation(false);
      if (fit()) homeFrame = true;
    } else {
      markManual();
      const step = Math.PI / 18;
      const pan = Math.max(12, canvas.clientHeight * 0.08);
      switch (action) {
        case 'orbit-left': controls.rotateLeft(step); break;
        case 'orbit-right': controls.rotateLeft(-step); break;
        case 'orbit-up': controls.rotateUp(step); break;
        case 'orbit-down': controls.rotateUp(-step); break;
        case 'pan-left': controls.pan(pan, 0); break;
        case 'pan-right': controls.pan(-pan, 0); break;
        case 'pan-up': controls.pan(0, -pan); break;
        case 'pan-down': controls.pan(0, pan); break;
        case 'closer': controls.dollyIn(0.82); break;
        case 'farther': controls.dollyOut(0.82); break;
      }
      sync();
    }
    emit();
  }

  const onKey = event => {
    const action = viewerKey(event);
    if (!action || event.defaultPrevented) return;
    event.preventDefault();
    command(action);
  };
  controls.addEventListener('start', markManual);
  canvas.addEventListener('keydown', onKey);
  controls.autoRotate = rotation;
  if (rotation) view = '';
  sync();

  return {
    get camera() { return controls.object; },
    get state() { return { projection, rotation, view, ...settings }; },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    resize(width, height) {
      if (width <= 0 || height <= 0) return;
      aspect = width / height;
      perspective.aspect = aspect;
      perspective.updateProjectionMatrix();
      orthographic.left = -orthographic.top * aspect;
      orthographic.right = orthographic.top * aspect;
      orthographic.updateProjectionMatrix();
      if (homeFrame) fit();
    },
    // Geometry can opt in to keeping a fitted view; preserve manual camera work on rebuilds.
    reframe(force = false) {
      if (force) frameHome();
      else if (homeFrame) fit();
    },
    tick(time) {
      const delta = previousTime === undefined ? 0 : Math.min((time - previousTime) / 1000, 0.05);
      previousTime = time;
      controls.update(delta);
      controls.object.updateMatrixWorld();
    },
    command,
    preset(name) {
      if (!Object.hasOwn(viewPresets, name)) return;
      setRotation(false);
      view = name;
      const direction = new Vector3(...viewPresets[name]).normalize();
      homeFrame = true;
      if (!fit(direction)) {
        const distance = controls.object.position.distanceTo(controls.target);
        controls.object.position.copy(controls.target).addScaledVector(direction, distance);
        sync();
      }
      emit();
    },
    setProjection,
    setRotation,
    setVisual(key, value) {
      if (!Object.hasOwn(settings, key)) return;
      settings = { ...settings, [key]: value };
      applyVisual(settings);
      emit();
    },
    dispose() {
      canvas.removeEventListener('keydown', onKey);
      controls.removeEventListener('start', markManual);
      controls.dispose();
      listeners.clear();
    },
  };
}
