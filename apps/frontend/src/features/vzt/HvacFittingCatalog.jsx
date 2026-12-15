import { useId, useState } from 'react';
import {
  filterHvacFittings, getHvacElbowRadiusLowerBound, HVAC_CATALOG_CATEGORIES, HVAC_MAX_ELBOW_RADIUS_MM,
  HVAC_PROFILE_LABELS, HVAC_ROUTE_DIRECTIONS,
  toHvacComponentPreset, toHvacRouteSegment,
} from './fittingCatalog.js';

const input = 'mt-1 block w-full rounded-lg border border-slate-400 bg-transparent px-3 py-2 text-sm text-inherit [&>option]:bg-white [&>option]:text-slate-900';

/** Pass onPreview for a component viewer and/or onAddSegment for the route editor. */
export function HvacFittingCatalog({ onPreview, onAddSegment }) {
  const headingId = useId();
  const radiusHintId = useId();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [shape, setShape] = useState('');
  const [familyId, setFamilyId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [direction, setDirection] = useState('left');
  const [radiusOverride, setRadiusOverride] = useState(null);
  const [confirmation, setConfirmation] = useState('');

  const results = filterHvacFittings({ category, shape, query });
  const selection = results.find((result) => result.family.id === familyId);
  const family = selection?.family;
  const variant = selection?.variants.find((entry) => entry.id === variantId);
  const preset = variant && toHvacComponentPreset(variant.id);
  const isElbow = family?.route === 'elbow';
  const isBranch = family?.route === 'branch';
  const routeOnly = isElbow || isBranch;
  const radiusValue = radiusOverride ?? variant?.parameters.radius ?? '';
  const segment = variant && onAddSegment && toHvacRouteSegment(variant.id, direction, isElbow
    ? { radius: radiusValue === '' ? NaN : Number(radiusValue) }
    : undefined);
  const radiusInvalid = isElbow && !segment;
  const resetVariantInputs = () => { setRadiusOverride(null); setConfirmation(''); };
  const clearSelection = () => { setFamilyId(''); setVariantId(''); resetVariantInputs(); };

  return (
    <details className="rounded-2xl border border-slate-400 p-4" aria-labelledby={headingId}>
      <summary id={headingId} className="cursor-pointer text-sm font-black">Vestavěný katalog tvarovek a komponent VZT</summary>
      <p className="mt-2 text-xs">Rozměry jsou orientační. Nejde o výrobní výkres, údaje výrobce ani ověření výkonu či certifikace.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-bold">Hledat v katalogu
          <input type="search" value={query} placeholder="Typ dílu nebo rozměr" className={input}
            onChange={(event) => { setQuery(event.target.value); clearSelection(); }} />
        </label>
        <label className="text-xs font-bold">Kategorie
          <select className={input} value={category} onChange={(event) => { setCategory(event.target.value); clearSelection(); }}>
            <option value="">Všechny kategorie</option>
            {Object.entries(HVAC_CATALOG_CATEGORIES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold">Profil
          <select className={input} value={shape} onChange={(event) => { setShape(event.target.value); clearSelection(); }}>
            <option value="">Všechny profily</option>
            {Object.entries(HVAC_PROFILE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
      </div>
      <p className="mt-3 text-xs" aria-live="polite">
        Řady: {results.length} · Rozměrové varianty: {results.reduce((sum, result) => sum + result.variants.length, 0)}
      </p>
      {results.length ? (
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-bold">Typ dílu
            <select className={input} value={family?.id || ''} onChange={(event) => {
              const next = results.find((result) => result.family.id === event.target.value);
              setFamilyId(next?.family.id || ''); setVariantId(next?.variants[0]?.id || ''); resetVariantInputs();
            }}>
              <option value="">Vyberte typ dílu</option>
              {Object.entries(HVAC_CATALOG_CATEGORIES).map(([id, label]) => {
                const group = results.filter(({ family: item }) => item.category === id);
                return group.length ? <optgroup key={id} label={label}>
                  {group.map(({ family: item }) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </optgroup> : null;
              })}
            </select>
          </label>
          <label className="text-xs font-bold">Orientační rozměr
            <select className={input} value={variant?.id || ''} disabled={!family} onChange={(event) => { setVariantId(event.target.value); resetVariantInputs(); }}>
              {!family && <option value="">Nejprve vyberte typ</option>}
              {selection?.variants.map((entry) => <option key={entry.id} value={entry.id}>{entry.sizeLabel}</option>)}
            </select>
          </label>
        </div>
      ) : <p className="mt-2 text-sm">Žádná položka neodpovídá filtrům.</p>}
      {variant && (
        <div className="mt-3 space-y-2 text-sm">
          {preset && onPreview && <p>Samostatný schématický náhled katalogové varianty. {routeOnly && onAddSegment ? 'Zvolený směr a vlastní poloměr se projeví po vložení do trasy. ' : ''}{family.note}</p>}
          {routeOnly && !preset && <p>3D zobrazení pouze v editoru trasy. Samostatný 3D náhled není k dispozici.</p>}
          {!routeOnly && !preset && <p>Pouze katalogová položka. 3D geometrie tohoto typu není k dispozici.</p>}
          {onAddSegment && !family.route && <p>Tento díl nelze vložit do editoru trasy.</p>}
          {onAddSegment && routeOnly && <>
            <label className="block max-w-xs text-xs font-bold">
              {isElbow ? 'Směr změny' : family.kind === 'cross' ? 'Osa větví' : 'Směr větve'}
              <select className={input} value={direction} onChange={(event) => { setDirection(event.target.value); setConfirmation(''); }}>
                {Object.entries(HVAC_ROUTE_DIRECTIONS).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
              </select>
            </label>
            {isElbow && <>
              <label className="block max-w-xs text-xs font-bold">Poloměr po ose (mm)
                <input type="number" step="any" max={HVAC_MAX_ELBOW_RADIUS_MM} className={input}
                  value={radiusValue} aria-describedby={radiusHintId} aria-invalid={radiusInvalid}
                  onChange={(event) => { setRadiusOverride(event.target.value); setConfirmation(''); }} />
              </label>
              <p id={radiusHintId} className="text-xs" aria-live="polite">
                {radiusInvalid && 'Neplatný poloměr. '}
                Poloměr po ose musí být větší než {getHvacElbowRadiusLowerBound(variant.id, direction)} mm a nejvýše 100 000 mm.
              </p>
            </>}
          </>}
          <div className="flex flex-wrap gap-2">
            {preset && onPreview && <button type="button" className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white" onClick={() => {
              onPreview({ id: variant.id, label: family.label, sizeLabel: variant.sizeLabel, note: family.note, preset });
              setConfirmation(`Vybráno pro náhled: ${family.label}, ${variant.sizeLabel}.`);
            }}>Použít v 3D náhledu</button>}
            {family.route && onAddSegment && <button type="button" disabled={!segment} className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50" onClick={() => {
              if (!segment) return;
              setConfirmation(onAddSegment(segment) === false ? '' : `Přidáno do trasy: ${family.label}, ${variant.sizeLabel}.`);
            }}>Přidat do trasy</button>}
          </div>
        </div>
      )}
      <p role="status" className="text-xs">{confirmation}</p>
    </details>
  );
}
