import { fireEvent, screen, within } from '@testing-library/dom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouteBuilder3D } from '../RouteBuilder3D.jsx';
import { VztModuleView } from '../../../../../../src/components/calculator/VztModuleView.tsx';

vi.mock('../../../../../../src/components/Vzt3DViewer.tsx', () => ({
  Vzt3DViewer: ({ component }) => <div data-testid="viewer-preset">{JSON.stringify(component)}</div>,
}));

// Icons are unrelated to selection and may resolve through the root React 18 tree in Vitest SSR.
vi.mock('lucide-react', () => Object.fromEntries([
  'Wind', 'Settings2', 'TrendingUp', 'Gauge', 'Box', 'RotateCw', 'Plus', 'ArrowRight', 'Zap', 'Info',
  'CheckCircle2', 'Sliders', 'Maximize2', 'Minimize2', 'Layers', 'Sparkles',
].map((name) => [name, () => null])));

// Test the real route component and persistence without requiring WebGL.
vi.mock('three', async (importOriginal) => ({
  ...await importOriginal(), WebGLRenderer: class { constructor() { throw new Error('No WebGL in jsdom'); } },
}));

const storageKey = 'hvac-catalog-test';
const mounted = new Set();
function render(ui) {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const unmount = () => { act(() => root.unmount()); host.remove(); mounted.delete(unmount); };
  mounted.add(unmount);
  act(() => root.render(ui));
  return { unmount };
}

const click = (element) => act(() => { fireEvent.click(element); });
const change = (element, value) => act(() => { fireEvent.change(element, { target: { value } }); });

beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterEach(() => {
  for (const unmount of mounted) unmount();
  localStorage.removeItem(`${storageKey}:routes`);
  vi.unstubAllGlobals();
});

function openCatalog() {
  screen.getByText('Vestavěný katalog tvarovek a komponent VZT').closest('details').open = true;
}

function selectPart(family, variant) {
  change(screen.getByLabelText('Typ dílu'), family);
  change(screen.getByLabelText('Orientační rozměr'), variant);
}

describe('HVAC catalog in the route editor', () => {
  it('filters by query and passes a supported part to the individual viewer without changing the route', async () => {
    render(<RouteBuilder3D storageKey={storageKey} />);
    openCatalog();
    change(screen.getByLabelText('Hledat v katalogu'), 'koleno 45° Ø 200');
    selectPart('round-elbow-45', 'round-elbow-45:200');
    expect(screen.getByRole('button', { name: 'Přidat do trasy' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Použít v 3D náhledu' }));
      await import('../../../../../../src/components/Vzt3DViewer.tsx');
    });
    expect(JSON.parse(screen.getByTestId('viewer-preset').textContent)).toMatchObject({
      type: 'Koleno', shape: 'KULATE', diameter: 200, angle: 45, radius: 200,
    });
    expect(screen.getByText('Zatím žádné položky.')).toBeTruthy();
    click(screen.getByRole('button', { name: 'Zavřít náhled' }));
    expect(screen.queryByTestId('viewer-preset')).toBeNull();
  });

  it('keeps catalog-only equipment selectable and visibly unavailable for 3D and route insertion', () => {
    render(<RouteBuilder3D storageKey={storageKey} />);
    openCatalog();
    change(screen.getByLabelText('Kategorie'), 'equipment');
    change(screen.getByLabelText('Profil'), 'KULATE');
    const types = screen.getByLabelText('Typ dílu');
    expect(within(types).getAllByRole('option')).toHaveLength(2);
    selectPart('inline-fan', 'inline-fan:200');
    expect(screen.getByText(/3D geometrie tohoto typu není k dispozici/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /náhledu|Přidat do trasy/ })).toBeNull();
    change(screen.getByLabelText('Hledat v katalogu'), 'neexistujici');
    expect(screen.getByText('Žádná položka neodpovídá filtrům.')).toBeTruthy();
  });

  it('reads an existing route, appends lawful catalog segments and preserves original data and BOM', () => {
    const legacy = { id: 'existing-segment', type: 'straight', shape: 'round', dia: 200, a: 400, b: 200, length: 1500 };
    localStorage.setItem(`${storageKey}:routes`, JSON.stringify([legacy]));
    const { unmount } = render(<RouteBuilder3D storageKey={storageKey} />);
    expect(screen.getByText('1.50 m')).toBeTruthy();
    openCatalog();
    selectPart('spiro', 'spiro:200');
    click(screen.getByRole('button', { name: 'Přidat do trasy' }));
    expect(screen.getByText('2.50 m')).toBeTruthy();
    selectPart('rect-elbow-90', 'rect-elbow-90:500x300');
    const direction = screen.getByLabelText(/směr (ohyb|změn)/i);
    change(direction, 'down');
    click(screen.getByRole('button', { name: 'Přidat do trasy' }));
    click(screen.getByRole('button', { name: 'Uložit trasu' }));
    expect(JSON.parse(localStorage.getItem(`${storageKey}:routes`))).toEqual([
      legacy,
      { type: 'straight', shape: 'round', dia: 200, length: 1000 },
      { type: 'elbow', shape: 'rect', a: 500, b: 300, dir: 'down', angle: 90, radius: 400 },
    ]);
    unmount();
    render(<RouteBuilder3D storageKey={storageKey} />);
    expect(screen.getByText('2.50 m')).toBeTruthy();
    expect(screen.getByText('Oblouk 500×300 90°')).toBeTruthy();
  });

  it('extends a reduced outlet independently of the main path and restores both after reload', () => {
    const { unmount } = render(<RouteBuilder3D storageKey={storageKey} />);
    openCatalog();
    selectPart('round-reduced-tee', 'round-reduced-tee:250-224');
    click(screen.getByRole('button', { name: 'Přidat do trasy' }));
    const outlet = screen.getByLabelText('Pokračovat od vývodu');
    expect(outlet.options).toHaveLength(2);
    const branch = outlet.options[1].value;
    change(outlet, branch);
    expect(screen.getByLabelText('Průměr Ø (mm)').value).toBe('224');
    click(screen.getByRole('button', { name: 'Přidat rovný úsek' }));
    change(outlet, 'main');
    expect(screen.getByLabelText('Průměr Ø (mm)').value).toBe('250');
    click(screen.getByRole('button', { name: 'Přidat rovný úsek' }));
    click(screen.getByRole('button', { name: 'Uložit trasu' }));
    const [tee, branchPipe, mainPipe] = JSON.parse(localStorage.getItem(`${storageKey}:routes`));
    expect(tee).toMatchObject({ type: 'branch', kind: 'tee', dia: 250, branchDia: 224 });
    expect(branchPipe).toMatchObject({ type: 'straight', pathId: `${tee.id}:branch`, dia: 224 });
    expect(mainPipe).toMatchObject({ type: 'straight', dia: 250 });
    expect(mainPipe.pathId).toBeUndefined();
    unmount();
    render(<RouteBuilder3D storageKey={storageKey} />);
    expect(screen.getByLabelText('Pokračovat od vývodu').options[1].value).toBe(branch);
    expect(screen.getByText('T-kus 90°')).toBeTruthy();
    expect(screen.getByText('Spiro Ø224')).toBeTruthy();
    expect(screen.getByText('Spiro Ø250')).toBeTruthy();
  });
});

it('applies catalog geometry to the component configurator without saving a component', () => {
  const onAddComponent = vi.fn();
  render(<VztModuleView projects={[]} costPerSqMeter={100} sellPerSqMeter={200} onAddComponent={onAddComponent} />);
  openCatalog();
  selectPart('round-reduced-tee', 'round-reduced-tee:250-224');
  click(screen.getByRole('button', { name: 'Použít v 3D náhledu' }));
  expect(JSON.parse(screen.getByTestId('viewer-preset').textContent)).toMatchObject({
    type: 'T-Kus', shape: 'KULATE', diameter: 250, branchDiameter: 224, length: 500,
  });
  expect(screen.getAllByRole('combobox').some((select) => select.value === '224')).toBe(true);
  expect(onAddComponent).not.toHaveBeenCalled();
});
