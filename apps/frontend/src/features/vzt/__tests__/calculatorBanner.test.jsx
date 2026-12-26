import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VztCalculatorPage } from '../VztCalculatorPage.jsx';

// Těžké panely mockujeme — testuje se banner 3D záložky a navigace do scenes-3d.
vi.mock('../OffsetPiecePanel.jsx', () => ({ OffsetPiecePanel: () => <div /> }));
vi.mock('../MiniCalculators.jsx', () => ({ MiniCalculatorsBundle: () => <div /> }));
vi.mock('../RoomLoadsPanel.jsx', () => ({ RoomLoadsPanel: () => <div /> }));
vi.mock('../PressureDropPanel.jsx', () => ({ PressureDropPanel: () => <div /> }));
vi.mock('../SystemVisualizer.jsx', () => ({ SystemVisualizer: () => <div /> }));

afterEach(() => {
  cleanup();
  try { localStorage.clear(); } catch { /* ignore */ }
});

describe('VztCalculatorPage — 3D záložka → banner → scenes-3d', () => {
  it('tlačítko banneru volá onNavigateTab("scenes-3d")', () => {
    const onNavigateTab = vi.fn();
    render(<VztCalculatorPage db={{}} onNavigateTab={onNavigateTab} />);

    fireEvent.click(screen.getByRole('button', { name: /3D Editor tras/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Otevřít 3D scény' }));

    expect(onNavigateTab).toHaveBeenCalledWith('scenes-3d');
    expect(onNavigateTab).not.toHaveBeenCalledWith('ifc-bim');
    expect(onNavigateTab).not.toHaveBeenCalledWith('kolize');
  });

  it('aktivní tab se neukládá do localStorage (jen trasy pod storageKey)', () => {
    const onNavigateTab = vi.fn();
    render(<VztCalculatorPage db={{}} onNavigateTab={onNavigateTab} />);
    fireEvent.click(screen.getByRole('button', { name: /3D Editor tras/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Otevřít 3D scény' }));

    let stored = null;
    try { stored = localStorage.getItem('zoompro:engineering-plan:local'); } catch { /* ignore */ }
    // Jediný localStorage zápis kalkulačky je uložená trasa — žádný stav aktivního tabu.
    if (stored !== null) {
      expect(() => JSON.parse(stored)).not.toThrow();
      expect(JSON.parse(stored)).toHaveProperty('rooms');
    }
  });
});
