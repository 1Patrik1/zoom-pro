import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../vzt/RouteBuilder3D.jsx', () => ({
  RouteBuilder3D: ({ storageKey }) => <div data-testid="scene-vzt" data-storage-key={storageKey}>Mock VZT 3D</div>,
}));
vi.mock('../ifc/IfcPage.jsx', () => ({
  IfcPage: () => <div data-testid="scene-bim">Mock BIM IFC</div>,
}));
vi.mock('../collisions/CollisionsPage.jsx', () => ({
  CollisionsPage: () => <div data-testid="scene-kolize">Mock Kolize</div>,
}));
vi.mock('../vzt/SystemVisualizer.jsx', () => ({
  SystemVisualizer: () => <div data-testid="mock-system-visualizer" />,
}));

import { SCENE_STORAGE_KEY, Scenes3DPage } from './Scenes3DPage.jsx';
import { VztCalculatorPage } from '../vzt/VztCalculatorPage.jsx';

function setSelectValue(select, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
  setter.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Scenes3DPage & VztCalculatorPage 3D přesměrování (P3.14)', () => {
  let container;
  let root;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    sessionStorage.clear();
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('vykreslí 3 volby scén, předá kompatibilní storageKey a líně přepíná VZT → BIM → Kolize s uložením do sessionStorage', async () => {
    await act(async () => {
      root.render(<Scenes3DPage db={{ company: { id: 'firma-42' } }} token="tok" user={{ role: 'REDITEL' }} />);
    });

    const select = container.querySelector('#scene-select');
    expect(select).not.toBeNull();
    const options = [...select.querySelectorAll('option')].map((o) => o.value);
    expect(options).toEqual(['vzt', 'bim', 'kolize']);

    const vztNode = container.querySelector('[data-testid="scene-vzt"]');
    expect(vztNode).not.toBeNull();
    expect(vztNode.getAttribute('data-storage-key')).toBe('zoompro:engineering-plan:firma-42');

    await act(async () => {
      setSelectValue(select, 'bim');
    });
    expect(sessionStorage.getItem(SCENE_STORAGE_KEY)).toBe('bim');
    expect(container.querySelector('[data-testid="scene-bim"]')).not.toBeNull();

    await act(async () => {
      setSelectValue(select, 'kolize');
    });
    expect(sessionStorage.getItem(SCENE_STORAGE_KEY)).toBe('kolize');
    expect(container.querySelector('[data-testid="scene-kolize"]')).not.toBeNull();
  });

  it('obnoví naposledy vybranou scénu ze sessionStorage při návratu do modulu', async () => {
    sessionStorage.setItem(SCENE_STORAGE_KEY, 'bim');
    await act(async () => {
      root.render(<Scenes3DPage db={{ company: { id: 'local' } }} />);
    });

    const select = container.querySelector('#scene-select');
    expect(select.value).toBe('bim');
    expect(container.querySelector('[data-testid="scene-bim"]')).not.toBeNull();
  });

  it('banner v 3D záložce Kalkulačky zavolá onNavigateTab("scenes-3d")', async () => {
    const onNavigateTab = vi.fn();
    await act(async () => {
      root.render(
        <VztCalculatorPage
          db={{ company: { id: 'c1' }, projects: [], components: [] }}
          onCreate={vi.fn()}
          onNavigateTab={onNavigateTab}
        />
      );
    });

    const tab3d = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('3D Editor tras'));
    expect(tab3d).toBeDefined();

    await act(async () => {
      tab3d.click();
    });

    const openBtn = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Otevřít 3D scény'));
    expect(openBtn).toBeDefined();

    await act(async () => {
      openBtn.click();
    });
    expect(onNavigateTab).toHaveBeenCalledWith('scenes-3d');
  });
});
