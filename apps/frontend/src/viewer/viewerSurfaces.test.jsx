import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouteBuilder3D } from '../features/vzt/RouteBuilder3D.jsx';
import { Vzt3DViewer } from '../../../../src/components/Vzt3DViewer.tsx';
import { Collision3DViewer } from '../../../../src/components/Collision3DViewer.tsx';
import { Vector3 } from 'three';

const webgl = vi.hoisted(() => ({ fail: false, render: vi.fn(), disposed: vi.fn() }));
vi.mock('three', async importOriginal => {
  const actual = await importOriginal();
  return {
    ...actual,
    WebGLRenderer: class {
      constructor() {
        if (webgl.fail) throw new Error('WebGL unavailable');
        this.domElement = document.createElement('canvas');
        this.shadowMap = {};
        this.render = webgl.render;
        this.dispose = webgl.disposed;
      }
      setPixelRatio() {}
      setSize() {}
    },
  };
});

let frames;
beforeEach(() => {
  webgl.fail = false;
  webgl.render.mockClear();
  webgl.disposed.mockClear();
  frames = new Map();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', callback => { frames.set(++id, callback); return id; });
  vi.stubGlobal('cancelAnimationFrame', frame => frames.delete(frame));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function frame() {
  act(() => {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach(callback => callback(100));
  });
}

describe('viewer integrations (mocked WebGL renderer)', () => {
  it('keeps one route camera and wireframe setting when route geometry is rebuilt', () => {
    const { unmount } = render(<RouteBuilder3D storageKey="viewer-integration" />);
    fireEvent.click(screen.getByRole('button', { name: 'Přidat rovný úsek' }));
    screen.getByText('Výpis materiálu (BOM)');
    document.querySelector('.zp-viewer-controls details').open = true;
    fireEvent.change(screen.getByRole('combobox', { name: 'Projekce kamery' }), { target: { value: 'orthographic' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Drátový model' }));
    fireEvent.click(screen.getByRole('button', { name: 'Přidat rovný úsek' }));
    frame();
    const [scene, camera] = webgl.render.mock.lastCall;
    expect(camera.isOrthographicCamera).toBe(true);
    expect(scene.children.find(child => child.isGroup).children.map(mesh => mesh.material.wireframe)).toEqual([true, true]);
    unmount();
    expect(frames.size).toBe(0);
    expect(webgl.disposed).toHaveBeenCalledOnce();
  });

  it('keeps component settings across dimension changes', () => {
    const { rerender } = render(<Vzt3DViewer component={{ type: 'Rovné', width: 300 }} autoRotate={false} />);
    document.querySelector('.zp-viewer-controls details').open = true;
    fireEvent.click(screen.getByRole('checkbox', { name: 'Drátový model' }));
    rerender(<Vzt3DViewer component={{ type: 'Rovné', width: 900 }} autoRotate={false} />);
    frame();
    const [scene] = webgl.render.mock.lastCall;
    const [body, ...details] = scene.children.find(child => child.isGroup).children;
    expect(body.geometry.parameters.width).toBe(0.9);
    expect([body, ...details].every(mesh => mesh.material.wireframe)).toBe(true);
  });

  it('keeps collision layers and coordinate tools available alongside the shared camera', () => {
    const onChange = vi.fn();
    render(<Collision3DViewer onCoordinatesChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'VZT Potrubí' }));
    expect(screen.getByRole('button', { name: 'VZT Potrubí' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.change(screen.getByRole('combobox', { name: 'Přednastavený pohled' }), { target: { value: 'top' } });
    fireEvent.change(screen.getByRole('slider', { name: 'Osa X (délka)' }), { target: { value: '12' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ x: 12, y: 8.2, z: 3.2 }));
    frame();
    const [scene, camera] = webgl.render.mock.lastCall;
    expect(scene.children.find(child => child.isGroup).children[1].visible).toBe(false);
    expect(camera.getWorldDirection(camera.position.clone()).y).toBeCloseTo(-1);
  });

  it('centres the compact collision camera on a marker outside the illustrative room', () => {
    render(<Collision3DViewer coordinates={{ x: 700, y: 800, z: 10 }} compact editable={false} />);
    frame();
    const [, camera] = webgl.render.mock.lastCall;
    const marker = new Vector3(700, 10, 800).project(camera);
    expect(marker.x).toBeCloseTo(0);
    expect(marker.y).toBeCloseTo(0);
    expect(Math.abs(marker.z)).toBeLessThan(1);
  });

  it('keeps the route BOM and collision coordinate controls usable without WebGL', () => {
    webgl.fail = true;
    render(<><RouteBuilder3D storageKey="viewer-no-webgl" /><Collision3DViewer onCoordinatesChange={vi.fn()} /><Vzt3DViewer component={{ type: 'Rovné' }} /></>);
    expect(screen.getAllByText(/WebGL není/)).toHaveLength(3);
    expect(screen.queryByRole('combobox', { name: 'Přednastavený pohled' })).toBeNull();
    expect(screen.getByRole('slider', { name: 'Osa X (délka)' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Přidat rovný úsek' }));
    expect(screen.getByRole('row', { name: /Spiro Ø200/ })).toBeTruthy();
  });
});
