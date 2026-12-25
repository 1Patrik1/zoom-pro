import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiGetMock = vi.fn();
vi.mock('../../api/client.js', () => ({
  api: {
    get: (...args) => apiGetMock(...args),
    post: vi.fn(),
    del: vi.fn(),
  },
}));
vi.mock('../plans/PlanCanvas.jsx', () => ({
  PlanCanvas: () => <div data-testid="mock-plan-canvas" />,
}));
vi.mock('../plans/PlanUploadForm.jsx', () => ({
  PlanUploadForm: () => <div data-testid="mock-plan-upload" />,
}));

import { PlanViewerPage } from '../plans/PlanViewerPage.jsx';
import { DashboardPage } from '../../pages/DashboardPage.jsx';
import { NAV_ITEMS } from '../../config/nav.config.js';
import { getVisibleNav } from '../../utils/permissions.js';
import { SCENE_STORAGE_KEY } from './Scenes3DPage.jsx';

describe('P0 navigace na scenes-3d a RBAC viditelnost (P3.15 / P3.18)', () => {
  let container;
  let root;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    sessionStorage.clear();
    localStorage.clear();
    apiGetMock.mockReset();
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

  it('PlanViewerPage naviguje na scenes-3d (ne ifc-bim) a předvolí scénu bim', async () => {
    apiGetMock.mockImplementation((endpoint) => {
      if (String(endpoint).includes('/markers')) return Promise.resolve([]);
      return Promise.resolve([
        {
          id: 'plan-1',
          projectId: 'proj-1',
          title: 'Půdorys VZT 1.NP',
          discipline: 'VZT',
          format: 'PDF',
          version: 1,
          fileName: 'vzt-1np.pdf',
        },
      ]);
    });

    const onNavigateTab = vi.fn();
    await act(async () => {
      root.render(
        <PlanViewerPage
          db={{ projects: [{ id: 'proj-1', name: 'Stavba A' }] }}
          token="tok-test"
          onNavigateTab={onNavigateTab}
        />
      );
    });

    const convertBtn = [...container.querySelectorAll('button')].find((b) =>
      b.textContent.includes('Převést 2D → 3D')
    );
    expect(convertBtn).toBeDefined();

    await act(async () => {
      convertBtn.click();
    });

    expect(onNavigateTab).toHaveBeenCalledWith('scenes-3d');
    expect(onNavigateTab).not.toHaveBeenCalledWith('ifc-bim');
    expect(sessionStorage.getItem(SCENE_STORAGE_KEY)).toBe('bim');
    const pending = JSON.parse(sessionStorage.getItem('zoompro:pending-plan-3d') || 'null');
    expect(pending).toMatchObject({ planId: 'plan-1', projectId: 'proj-1', autoConvert: true });
  });

  it('DashboardPage naviguje z panelu kolizí na scenes-3d (ne kolize) a předvolí scénu kolize', async () => {
    const onNavigateTab = vi.fn();
    await act(async () => {
      root.render(
        <DashboardPage
          db={{
            projects: [{ id: 'proj-1', name: 'Stavba A', budget: 100000 }],
            users: [],
            attendance: [],
            dailyLogs: [],
            invoices: [],
            inventoryItems: [],
            collisions: [
              {
                id: 'col-1',
                projectId: 'proj-1',
                kind: 'Křížení VZT/Elektro',
                description: 'Kolize v ose B-2',
                severity: 'CRITICAL',
                status: 'OPEN',
              },
            ],
          }}
          onNavigateTab={onNavigateTab}
        />
      );
    });

    const heading = [...container.querySelectorAll('h2')].find((h) =>
      h.textContent.includes('Prostorové kolize')
    );
    expect(heading).toBeDefined();
    const viewAllBtn = [...heading.parentElement.querySelectorAll('button')].find((b) =>
      b.textContent.includes('Zobrazit vše')
    );
    expect(viewAllBtn).toBeDefined();

    await act(async () => {
      viewAllBtn.click();
    });

    expect(onNavigateTab).toHaveBeenCalledWith('scenes-3d');
    expect(onNavigateTab).not.toHaveBeenCalledWith('kolize');
    expect(sessionStorage.getItem(SCENE_STORAGE_KEY)).toBe('kolize');
  });

  it('všech 5 rolí vidí v navigaci scenes-3d a žádné smazané taby ifc-bim/kolize', () => {
    const roles = ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER'];
    for (const role of roles) {
      const ids = getVisibleNav({ role }, NAV_ITEMS).map((item) => item.id);
      expect(ids).toContain('scenes-3d');
      expect(ids).not.toContain('ifc-bim');
      expect(ids).not.toContain('kolize');
    }
    expect(getVisibleNav({ role: 'UNKNOWN' }, NAV_ITEMS).map((i) => i.id)).not.toContain('scenes-3d');
  });
});
