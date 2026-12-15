import { fireEvent, screen } from '@testing-library/dom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HvacFittingCatalog } from '../HvacFittingCatalog.jsx';

let host;
let root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const change = (element, value) => act(() => { fireEvent.change(element, { target: { value } }); });
const click = (element) => act(() => { fireEvent.click(element); });
const addButton = () => screen.getByRole('button', { name: 'Přidat do trasy' });
function selectPart(family, variant) {
  change(screen.getByLabelText('Typ dílu'), family);
  change(screen.getByLabelText('Orientační rozměr'), variant);
}
function renderPicker(props) {
  act(() => root.render(<HvacFittingCatalog {...props} />));
  host.querySelector('details').open = true;
}

describe('standalone HVAC fitting picker', () => {
  it('edits the elbow radius, revalidates on direction change, and resets to the next size default', () => {
    const onAddSegment = vi.fn();
    renderPicker({ onAddSegment, onPreview: vi.fn() });
    selectPart('rect-elbow-60', 'rect-elbow-60:500x300');
    const radius = screen.getByLabelText('Poloměr po ose (mm)');
    expect(radius.value).toBe('400');
    expect(screen.getByText(/větší než 250 mm a nejvýše 100 000 mm/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Použít v 3D náhledu' })).toBeTruthy();

    for (const value of ['', '250', '100001']) {
      change(radius, value);
      expect(radius.getAttribute('aria-invalid')).toBe('true');
      expect(addButton().disabled).toBe(true);
      click(addButton());
    }
    expect(onAddSegment).not.toHaveBeenCalled();

    change(radius, '175.5');
    expect(addButton().disabled).toBe(true);
    change(screen.getByLabelText('Směr změny'), 'down');
    expect(screen.getByText(/větší než 150 mm a nejvýše 100 000 mm/)).toBeTruthy();
    expect(radius.getAttribute('aria-invalid')).toBe('false');
    click(addButton());
    expect(onAddSegment).toHaveBeenCalledExactlyOnceWith({
      type: 'elbow', shape: 'rect', a: 500, b: 300, dir: 'down', angle: 60, radius: 175.5,
    });
    change(screen.getByLabelText('Orientační rozměr'), 'rect-elbow-60:600x400');
    expect(radius.value).toBe('480');
  });

  it('labels main and branch profiles and sends the selected branch orientation', () => {
    const onAddSegment = vi.fn();
    renderPicker({ onAddSegment, onPreview: vi.fn() });
    selectPart('rect-reduced-tee', 'rect-reduced-tee:500x300-400x250');
    expect(screen.getByRole('option', { name: 'Hlavní 500 × 300 mm / větev 400 × 250 mm' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Použít v 3D náhledu' })).toBeTruthy();
    expect(screen.queryByLabelText('Poloměr po ose (mm)')).toBeNull();
    change(screen.getByLabelText('Směr větve'), 'up');
    click(addButton());
    expect(onAddSegment).toHaveBeenCalledExactlyOnceWith({
      type: 'branch', kind: 'tee', shape: 'rect', a: 500, b: 300, dir: 'up', angle: 90, branchA: 400, branchB: 250, length: 1000, branchLength: 500,
    });
    selectPart('cross', 'cross:200');
    expect(screen.getByRole('option', { name: 'Hlavní Ø200 mm / větve Ø200 mm' })).toBeTruthy();
    change(screen.getByLabelText('Osa větví'), 'right');
    click(addButton());
    expect(onAddSegment).toHaveBeenLastCalledWith({
      type: 'branch', kind: 'cross', shape: 'round', dia: 200, dir: 'right', angle: 90, branchDia: 200, length: 400, branchLength: 200,
    });
  });

  it('explains route-only fittings in a preview-only host without offering insertion', () => {
    renderPicker({ onPreview: vi.fn() });
    selectPart('y-branch', 'y-branch:200');
    expect(screen.getByText(/3D zobrazení pouze v editoru trasy/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /náhledu|Přidat do trasy/ })).toBeNull();
  });
});
