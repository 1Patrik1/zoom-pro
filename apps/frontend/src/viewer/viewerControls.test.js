import { afterEach, describe, expect, it, vi } from 'vitest';
import { Box3, Vector3 } from 'three';
import { fireEvent, within } from '@testing-library/react';
import { bindViewerTap, createViewerCamera, frameBounds, viewerKey, viewPresets } from './viewerCamera.js';
import { mountViewerControls } from './viewerControls.js';

const box = new Box3(new Vector3(-8, -1, -3), new Vector3(10, 2, 5));
let cleanup = () => {};
afterEach(() => { cleanup(); document.body.replaceChildren(); vi.unstubAllGlobals(); });

function makeViewer(options = {}) {
  const canvas = document.createElement('canvas');
  const host = document.createElement('div');
  canvas.setPointerCapture = canvas.releasePointerCapture = () => {};
  Object.defineProperty(canvas, 'clientHeight', { value: 320 });
  document.body.append(canvas, host);
  const applyVisual = vi.fn();
  const rig = createViewerCamera(canvas, {
    position: [3, 3, 5], bounds: () => box,
    visual: { grid: true, axes: false, wireframe: false }, applyVisual, ...options,
  });
  const unmount = mountViewerControls(host, canvas, rig, 'Testovací model');
  cleanup = () => { unmount(); rig.dispose(); };
  rig.resize(640, 320);
  return { canvas, host, rig, applyVisual };
}

function expectInFrame(camera, bounds = box) {
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
    const projected = new Vector3(x, y, z).project(camera);
    expect(Math.abs(projected.x)).toBeLessThan(1);
    expect(Math.abs(projected.y)).toBeLessThan(1);
    expect(Math.abs(projected.z)).toBeLessThanOrEqual(1);
  }
}

describe('viewer framing', () => {
  it('frames off-centre geometry in both projections and all presets, even when narrow', () => {
    const { rig } = makeViewer();
    rig.resize(220, 450);
    for (const projection of ['perspective', 'orthographic']) {
      rig.setProjection(projection);
      for (const name of Object.keys(viewPresets)) {
        rig.preset(name);
        expect(rig.state.view).toBe(name);
        expectInFrame(rig.camera);
      }
    }
  });

  it('maintains target-plane magnification and orientation when switching projection', () => {
    const { rig } = makeViewer();
    rig.preset('front');
    const center = box.getCenter(new Vector3());
    const point = center.clone().add(new Vector3(3, 0, 0));
    const x = point.clone().project(rig.camera).x;
    rig.setProjection('orthographic');
    expect(point.clone().project(rig.camera).x).toBeCloseTo(x);
    rig.command('closer');
    const zoomedX = point.clone().project(rig.camera).x;
    expect(zoomedX).toBeGreaterThan(x);
    rig.setProjection('perspective');
    expect(point.clone().project(rig.camera).x).toBeCloseTo(zoomedX);
  });

  it('keeps manual navigation across geometry changes until fit or reset', () => {
    let bounds = box;
    const { rig } = makeViewer({ bounds: () => bounds });
    rig.reframe(true);
    rig.command('orbit-right');
    rig.command('pan-up');
    const manualPosition = rig.camera.position.clone();
    bounds = box.clone().translate(new Vector3(100, 0, 0));
    rig.reframe();
    expect(rig.camera.position.distanceTo(manualPosition)).toBeLessThan(1e-9);
    rig.command('fit');
    rig.resize(220, 450);
    expectInFrame(rig.camera, bounds);
    rig.setProjection('orthographic');
    rig.setRotation(true);
    rig.command('reset');
    expect(rig.state).toMatchObject({ view: 'iso', rotation: false, projection: 'perspective' });
    expectInFrame(rig.camera, bounds);
  });

  it('tolerates an empty scene and rejects invalid bounds', () => {
    const { rig } = makeViewer({ bounds: () => new Box3() });
    expect(frameBounds(new Box3(), new Vector3(1, 1, 1), 1, 45)).toBeNull();
    expect(frameBounds(new Box3(new Vector3(), new Vector3(NaN, 0, 0)), new Vector3(1, 1, 1), 1, 45)).toBeNull();
    rig.reframe(true);
    rig.preset('top');
    rig.command('fit');
    expect([...rig.camera.position].every(Number.isFinite)).toBe(true);
  });
});

describe('viewer input and controls', () => {
  it('maps only supported focus-scoped shortcuts and leaves form arrows alone', () => {
    const { canvas, host, rig } = makeViewer();
    const ui = within(host);
    const initial = rig.camera.position.clone();
    expect(fireEvent.keyDown(ui.getByRole('combobox', { name: 'Přednastavený pohled' }), { key: 'ArrowLeft' })).toBe(true);
    expect(rig.camera.position.distanceTo(initial)).toBe(0);
    canvas.focus();
    expect(document.activeElement).toBe(canvas);
    expect(fireEvent.keyDown(canvas, { key: 'ArrowLeft' })).toBe(false);
    expect(rig.camera.position.distanceTo(initial)).toBeGreaterThan(0);
    expect(fireEvent.keyDown(canvas, { key: 'r', ctrlKey: true })).toBe(true);
    expect(viewerKey({ key: 'ArrowUp', shiftKey: true })).toBe('pan-up');
    expect(viewerKey({ key: 'F' })).toBe('fit');
    expect(viewerKey({ key: 'Tab' })).toBeNull();
  });

  it('keeps named form controls and camera state in sync', () => {
    const { canvas, host, rig, applyVisual } = makeViewer();
    expect(document.getElementById(canvas.getAttribute('aria-describedby')).textContent).toContain('Dotyk');
    const ui = within(host);
    const preset = ui.getByRole('combobox', { name: 'Přednastavený pohled' });
    fireEvent.change(preset, { target: { value: 'right' } });
    expect(rig.state.view).toBe('right');
    host.querySelector('details').open = true;
    fireEvent.click(ui.getByRole('button', { name: 'Posunout doprava' }));
    expect(preset.value).toBe('');
    const projection = ui.getByRole('combobox', { name: 'Projekce kamery' });
    fireEvent.change(projection, { target: { value: 'orthographic' } });
    expect(rig.camera.isOrthographicCamera).toBe(true);
    fireEvent.click(ui.getByRole('checkbox', { name: 'Drátový model' }));
    expect(applyVisual).toHaveBeenLastCalledWith({ grid: true, axes: false, wireframe: true });
    fireEvent.click(ui.getByRole('button', { name: 'Obnovit kameru' }));
    expect(projection.value).toBe('perspective');
    expect(preset.value).toBe('iso');
    expect(ui.getByRole('checkbox', { name: 'Drátový model' }).checked).toBe(true);
  });

  it('supports reduced-motion defaults and stops spinning on manual commands', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { rig } = makeViewer({ autoRotate: true });
    expect(rig.state.rotation).toBe(false);
    rig.setRotation(true);
    const start = rig.camera.position.clone();
    rig.tick(100);
    rig.tick(150);
    expect(rig.camera.position.distanceTo(start)).toBeGreaterThan(0);
    rig.command('closer');
    expect(rig.state.rotation).toBe(false);
    const still = rig.camera.position.clone();
    rig.tick(200);
    expect(rig.camera.position.distanceTo(still)).toBeLessThan(1e-9);
  });

  it('accepts a mouse click or single touch, but not drag, multi-touch, right-click or cancellation', () => {
    const canvas = document.createElement('canvas');
    const pick = vi.fn();
    cleanup = bindViewerTap(canvas, pick);
    const send = (event, id = 1, x = 10, button = 0, pointerType = 'mouse') => {
      const pointer = new Event(event, { bubbles: true });
      Object.assign(pointer, { pointerId: id, clientX: x, clientY: 10, button, pointerType });
      canvas.dispatchEvent(pointer);
    };
    send('pointerdown'); send('pointerup');
    send('pointerdown', 1, 10, 0, 'touch'); send('pointerup', 1, 10, 0, 'touch');
    send('pointerdown'); send('pointermove', 1, 30); send('pointerup');
    send('pointerdown', 1); send('pointerdown', 2); send('pointerup', 2); send('pointerup', 1);
    send('pointerdown', 1, 10, 2); send('pointerup');
    send('pointerdown'); send('pointercancel'); send('pointerup');
    expect(pick).toHaveBeenCalledTimes(2);
    cleanup();
    send('pointerdown'); send('pointerup');
    expect(pick).toHaveBeenCalledTimes(2);
  });
});
