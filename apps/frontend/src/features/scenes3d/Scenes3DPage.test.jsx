import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Scenes3DPage } from './Scenes3DPage.jsx';

// Lazy scény mockujeme — testuje se hub (výběr, přepnutí, persistence), ne samotné 3D scény.
vi.mock('../collisions/CollisionsPage.jsx', () => ({
  CollisionsPage: () => <div data-testid="scene-collisions">Kolize</div>,
}));
vi.mock('../ifc/IfcPage.jsx', () => ({
  IfcPage: () => <div data-testid="scene-bim">BIM</div>,
}));
vi.mock('../vzt/RouteBuilder3D.jsx', () => ({
  RouteBuilder3D: () => <div data-testid="scene-vzt">VZT</div>,
}));

afterEach(() => {
  cleanup();
  try { sessionStorage.clear(); } catch { /* ignore */ }
});

describe('Scenes3DPage', () => {
  it('nabízí přesně 3 scény ve výběrovém menu', () => {
    render(<Scenes3DPage />);
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(3);
    expect(options.map((o) => o.value)).toEqual(['vzt', 'bim', 'kolize']);
  });

  it('výchozí scénou je VZT trasa (lazy RouteBuilder3D)', async () => {
    render(<Scenes3DPage />);
    await waitFor(() => expect(screen.getByTestId('scene-vzt')).toBeTruthy());
  });

  it('přepnutí scény vykreslí lazy scénu a uloží volbu do sessionStorage', async () => {
    render(<Scenes3DPage />);
    fireEvent.change(screen.getByLabelText('Výběr 3D scény'), { target: { value: 'bim' } });
    await waitFor(() => expect(screen.getByTestId('scene-bim')).toBeTruthy());
    expect(sessionStorage.getItem('zoompro:scenes3d:selected')).toBe('bim');
  });

  it('návrat do modulu otevře poslední zvolenou scénu (sessionStorage)', async () => {
    sessionStorage.setItem('zoompro:scenes3d:selected', 'kolize');
    render(<Scenes3DPage />);
    await waitFor(() => expect(screen.getByTestId('scene-collisions')).toBeTruthy());
  });

  it('neznámá uložená scéna se degeneruje na výchozí VZT', async () => {
    sessionStorage.setItem('zoompro:scenes3d:selected', 'neexistuje');
    render(<Scenes3DPage />);
    await waitFor(() => expect(screen.getByTestId('scene-vzt')).toBeTruthy());
  });

  it('select má label i aria a Suspense fallback má role=status', () => {
    render(<Scenes3DPage />);
    expect(screen.getByLabelText('Výběr 3D scény')).toBeTruthy();
    expect(screen.getByRole('status')).toBeTruthy();
  });
});
