import { Component, lazy, Suspense, useState } from 'react';
import { HvacFittingCatalog } from './HvacFittingCatalog.jsx';

const ComponentViewer = lazy(async () => {
  const { Vzt3DViewer } = await import('@zoom-pro-root/Vzt3DViewer');
  return { default: Vzt3DViewer };
});

class PreviewBoundary extends Component {
  state = { unavailable: false };

  static getDerivedStateFromError() { return { unavailable: true }; }

  render() {
    return this.state.unavailable
      ? <p role="status" className="text-sm">3D náhled není dostupný. Katalog a editor trasy lze používat dál.</p>
      : this.props.children;
  }
}

export function HvacRouteCatalog({ onAddSegment }) {
  const [preview, setPreview] = useState(null);
  return (
    <div className="mt-4 space-y-3 text-slate-700">
      <HvacFittingCatalog onPreview={setPreview} onAddSegment={onAddSegment} />
      {preview && (
        <section aria-label="Samostatný 3D náhled katalogového dílu" className="rounded-2xl border border-slate-300 bg-slate-50 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-black">Samostatný 3D náhled: {preview.label}</h4>
              <p className="text-xs">{preview.sizeLabel} · Schématický díl mimo trasu. {preview.note}</p>
            </div>
            <button type="button" className="btn btn-ghost" onClick={() => setPreview(null)}>Zavřít náhled</button>
          </div>
          <PreviewBoundary key={preview.id}>
            <Suspense fallback={<p role="status" className="text-sm">Načítání 3D náhledu…</p>}>
              <div className="h-[350px] min-w-0">
                <ComponentViewer component={preview.preset} autoRotate={false} />
              </div>
            </Suspense>
          </PreviewBoundary>
        </section>
      )}
    </div>
  );
}
