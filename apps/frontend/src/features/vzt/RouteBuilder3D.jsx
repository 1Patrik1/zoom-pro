import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { createViewerCamera } from '../../viewer/viewerCamera.js';
import { mountViewerControls } from '../../viewer/viewerControls.js';
import { STANDARD_ROUND_DIAMETERS_MM } from './constants.js';
import { sizeDuctForFlow } from './engine.js';
import { HvacRouteCatalog } from './HvacRouteCatalog.jsx';
import { buildRouteLayout } from './routeGeometry.js';
import { aggregateRouteBom } from './routeBom.js';

// Three.js se načítá z lokálního balíčku aplikace, bez závislosti na CDN.

export function RouteBuilder3D({ storageKey = 'zoompro:vzt:routes' }) {
  const containerRef = useRef(null);
  const controlsHost = useRef(null);
  const stateRef = useRef({ segments: [] });
  const rebuildRef = useRef(() => {});
  const [shape, setShape] = useState('round');
  const [dia, setDia] = useState(200);
  const [a, setA] = useState(400);
  const [b, setB] = useState(200);
  const [segLen, setSegLen] = useState(1000);
  const [elbowAngle, setElbowAngle] = useState(90);
  const [elbowRadius, setElbowRadius] = useState(300);
  const [elbowDir, setElbowDir] = useState('left');
  const [flow, setFlow] = useState(500);
  const [vmax, setVmax] = useState(5);
  const [activePath, setActivePath] = useState('main');
  const [suggest, setSuggest] = useState(null);
  const [ready, setReady] = useState(false);
  const [renderError, setRenderError] = useState('');
  const [segments, setSegments] = useState([]);
  const [routeMessage, setRouteMessage] = useState('');
  const [includeFasteners, setIncludeFasteners] = useState(false);
  const bom = useMemo(() => aggregateRouteBom(segments, { includeFasteners }), [segments, includeFasteners]);
  const { outlets } = useMemo(() => buildRouteLayout(segments, { geometry: false }), [segments]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(`${storageKey}:routes`) || '[]');
      const next = Array.isArray(saved) ? saved : [];
      buildRouteLayout(next, { geometry: false });
      stateRef.current.segments = next;
      setRouteMessage('');
    } catch {
      stateRef.current.segments = [];
      setRouteMessage('Uloženou trasu nelze načíst. Původní záznam zůstane uložen, dokud trasu znovu neuložíte.');
    }
    setSegments(stateRef.current.segments);
    setActivePath('main');
    rebuildRef.current();
  }, [storageKey]);

  useEffect(() => {
    let disposed = false;
    let renderer, scene, rig, unmountControls, animFrame, resizeObserver, releaseScene;
    (() => {
      const container = containerRef.current;
      if (!container) return;
      if (disposed) return;

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0xf8fafc);
      const grid = new THREE.GridHelper(10, 10, 0x2563eb, 0x334155);
      const axes = new THREE.AxesHelper(1);
      const route = new THREE.Group();
      scene.add(grid, axes, route);
      scene.add(new THREE.AmbientLight(0xffffff, 0.6));
      const dir = new THREE.DirectionalLight(0xffffff, 0.8);
      dir.position.set(5, 10, 7); scene.add(dir);

      try {
        renderer = new THREE.WebGLRenderer({ antialias: true });
      } catch {
        grid.dispose();
        axes.dispose();
        setRenderError('WebGL není v tomto prohlížeči dostupné. Editor trasy a výkaz materiálu zůstávají funkční.');
        return;
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      container.appendChild(renderer.domElement);

      const metal = new THREE.MeshStandardMaterial({ color: 0xc0c0c0, roughness: 0.4, metalness: 0.6 });
      const joint = new THREE.MeshStandardMaterial({ color: 0x2563eb });
      const branchMetal = new THREE.MeshStandardMaterial({ color: 0x60a5a0, roughness: 0.5, metalness: 0.35 });
      rig = createViewerCamera(renderer.domElement, {
        position: [3, 3, 5], bounds: () => new THREE.Box3().setFromObject(route),
        visual: { grid: true, axes: true, wireframe: false },
        applyVisual: settings => {
          grid.visible = settings.grid;
          axes.visible = settings.axes;
          metal.wireframe = joint.wireframe = branchMetal.wireframe = settings.wireframe;
        },
      });
      unmountControls = mountViewerControls(controlsHost.current, renderer.domElement, rig, '3D trasa potrubí');
      const clearRoute = () => {
        for (const mesh of route.children) mesh.geometry.dispose();
        route.clear();
      };
      releaseScene = () => {
        clearRoute();
        metal.dispose();
        joint.dispose();
        branchMetal.dispose();
        grid.dispose();
        axes.dispose();
      };

      const rebuild = () => {
        const needFrame = !route.children.length;
        clearRoute();
        const { parts } = buildRouteLayout(stateRef.current.segments);
        for (const part of parts) {
          const material = part.role === 'joint' ? joint : (part.segment.pathId && part.segment.pathId !== 'main' ? branchMetal : metal);
          route.add(new THREE.Mesh(part.geometry, material));
        }
        if (route.children.length) rig.reframe(needFrame);
        else rig.reframe(true);
      };
      rebuildRef.current = rebuild;

      const animate = (time) => {
        if (disposed) return;
        animFrame = requestAnimationFrame(animate);
        rig.tick(time);
        renderer.render(scene, rig.camera);
      };
      animFrame = requestAnimationFrame(animate);

      const onResize = () => {
        const w2 = container.clientWidth, h2 = container.clientHeight;
        if (!w2 || !h2) return;
        renderer.setSize(w2, h2, false);
        rig.resize(w2, h2);
      };
      onResize();
      resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(container);
      rebuild();
      rig.reframe(true);
      setReady(true);
    })();
    return () => {
      disposed = true;
      if (animFrame) cancelAnimationFrame(animFrame);
      resizeObserver?.disconnect();
      rebuildRef.current = () => {};
      unmountControls?.();
      rig?.dispose();
      releaseScene?.();
      if (renderer) { try { renderer.dispose(); renderer.forceContextLoss?.(); renderer.domElement.remove(); } catch {} }
    };
  }, []);

  const applyProfile = ({ shape: profileShape, dia: diameter, a: width, b: height }) => {
    if (profileShape !== 'round' && profileShape !== 'rect') return;
    setShape(profileShape);
    if (profileShape === 'round') setDia(diameter);
    else { setA(width); setB(height); }
  };

  const selectPath = (pathId) => {
    setActivePath(pathId);
    const last = stateRef.current.segments.findLast(segment => (segment.pathId || 'main') === pathId);
    if (last) applyProfile(last);
    else if (pathId !== 'main') {
      const parent = stateRef.current.segments.find(segment => segment.type === 'branch' && [`${segment.id}:branch`, `${segment.id}:opposite`].includes(pathId));
      if (parent) applyProfile({ shape: parent.shape, dia: parent.branchDia, a: parent.branchA, b: parent.branchB });
    }
  };

  const appendSegment = (segment) => {
    const entry = { ...segment, ...(activePath === 'main' ? {} : { pathId: activePath }) };
    if (entry.type === 'branch') entry.id = globalThis.crypto?.randomUUID?.() ?? `branch-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const next = [...stateRef.current.segments, entry];
    try { buildRouteLayout(next, { geometry: false }); }
    catch { setRouteMessage('Tvarovku nelze vložit. Zkontrolujte rozměry, poloměr a vybraný vývod.'); return false; }
    stateRef.current.segments = next;
    setSegments(stateRef.current.segments);
    applyProfile(entry);
    setRouteMessage('');
    rebuildRef.current();
  };
  const profile = shape === 'round' ? { shape, dia } : { shape, a, b };
  const validSize = value => Number.isFinite(value) && value > 0 && value <= 100000;
  const validProfile = (shape === 'round' ? [dia] : [a, b]).every(validSize);
  const halfBendProfile = (shape === 'round' ? dia : ['left', 'right'].includes(elbowDir) ? a : b) / 2;
  const addStraight = () => appendSegment({ type: 'straight', length: segLen, ...profile });
  const undoLast = () => {
    stateRef.current.segments = stateRef.current.segments.slice(0, -1);
    setSegments(stateRef.current.segments);
    const remaining = buildRouteLayout(stateRef.current.segments, { geometry: false }).outlets;
    selectPath(remaining.some(outlet => outlet.id === activePath) ? activePath : 'main');
    setRouteMessage('Poslední vložený díl byl odebrán.');
    rebuildRef.current();
  };
  const reset = () => { stateRef.current.segments = []; setSegments([]); setActivePath('main'); setRouteMessage(''); rebuildRef.current(); };

  const saveRoute = () => {
    try {
      localStorage.setItem(`${storageKey}:routes`, JSON.stringify(segments));
      setRouteMessage('Trasa byla uložena v tomto prohlížeči.');
    } catch (error) { setRouteMessage(error.message || 'Trasu se nepodařilo uložit.'); }
  };

  const downloadBom = () => {
    const csv = ['Položka;Specifikace;Množství;Jednotka', ...bom.map((item) => `${item.name};${item.spec};${item.qty.toFixed(2)};${item.unit}`)].join('\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'vzt-vykaz-materialu.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const runSuggest = () => {
    const r = sizeDuctForFlow({ shape, flowM3h: Number(flow), maxVelocity: Number(vmax), fixedDim: shape === 'rect' ? Number(b) : null });
    setSuggest(r);
    if (shape === 'round') setDia(r.diameterMm);
    else setA(r.widthMm);
  };

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-black text-slate-900">3D Route Builder</h3>
          <p className="text-xs text-slate-500">Skládej trasu potrubí, dopočti dimenzi a vygeneruj BOM (výpis materiálu).</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setShape('round')} className={`btn ${shape === 'round' ? 'btn-primary' : 'btn-ghost'}`}>Kruhové (Spiro)</button>
          <button onClick={() => setShape('rect')}  className={`btn ${shape === 'rect'  ? 'btn-primary' : 'btn-ghost'}`}>Hranaté (Kanál)</button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {shape === 'round' ? (
          <label className="block text-sm">
            <span className="font-black text-slate-700">Průměr Ø (mm)</span>
            <select value={dia} onChange={(e) => setDia(Number(e.target.value))} className="input">
              {(STANDARD_ROUND_DIAMETERS_MM.includes(dia) ? STANDARD_ROUND_DIAMETERS_MM : [...STANDARD_ROUND_DIAMETERS_MM, dia]).map((v) => <option key={v} value={v}>{`Ø ${v}`}</option>)}
            </select>
          </label>
        ) : (
          <>
            <label className="block text-sm"><span className="font-black text-slate-700">A (mm)</span>
              <input type="number" value={a} onChange={(e) => setA(Number(e.target.value))} className="input" /></label>
            <label className="block text-sm"><span className="font-black text-slate-700">B (mm)</span>
              <input type="number" value={b} onChange={(e) => setB(Number(e.target.value))} className="input" /></label>
          </>
        )}
        <label className="block text-sm"><span className="font-black text-slate-700">Průtok (m³/h)</span>
          <input type="number" value={flow} onChange={(e) => setFlow(Number(e.target.value))} className="input" /></label>
        <label className="block text-sm"><span className="font-black text-slate-700">Max rychlost (m/s)</span>
          <input type="number" step="0.5" value={vmax} onChange={(e) => setVmax(Number(e.target.value))} className="input" /></label>
        <div className="flex items-end"><button onClick={runSuggest} className="btn btn-primary">Dopočítat dimenzi</button></div>
      </div>

      {suggest && (
        <div className="mt-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm">
          Doporučeno: {suggest.shape === 'round'
            ? <b>Ø {suggest.diameterMm} mm</b>
            : <b>{suggest.widthMm} × {suggest.heightMm} mm</b>}
          {' '}| Skutečná rychlost <b>{suggest.velocityMs} m/s</b>
        </div>
      )}

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div hidden={Boolean(renderError)} className="min-w-0 self-start overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
          <div ref={containerRef} className="h-72 sm:h-96" />
          <div ref={controlsHost} />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-black uppercase text-slate-500">Editor trasy</p>
          <label className="mt-2 block text-sm"><span className="font-black text-slate-700">Pokračovat od vývodu</span>
            <select className="input" value={activePath} onChange={event => selectPath(event.target.value)}>
              {!outlets.some(outlet => outlet.id === 'main') && <option value="main">Hlavní trasa</option>}
              {outlets.map(outlet => <option key={outlet.id} value={outlet.id}>{outlet.label}</option>)}
            </select>
          </label>
          <p className="mt-1 text-xs text-slate-600">Po vložení rozbočení vyberte vývod; hlavní trasa zůstává samostatná. Potrubí bočních větví je v náhledu zelenomodré. Při změně průřezu se redukce nevkládá automaticky.</p>
          <label className="mt-2 block text-sm"><span className="font-black text-slate-700">Délka úseku (mm)</span>
            <input type="number" value={segLen} step="100" onChange={(e) => setSegLen(Number(e.target.value))} className="input" /></label>
          <div className="mt-2 flex flex-wrap gap-2">
            <button onClick={addStraight} disabled={!validProfile || !validSize(segLen)} className="btn btn-primary disabled:opacity-50">Přidat rovný úsek</button>
            <button type="button" onClick={undoLast} disabled={!segments.length} className="btn btn-ghost disabled:opacity-50">Odebrat poslední díl</button>
            <button onClick={reset} className="btn btn-danger">❌ Smazat</button>
            <button onClick={saveRoute} className="btn btn-primary">Uložit trasu</button>
            <button onClick={downloadBom} disabled={!bom.length} className="btn btn-ghost disabled:opacity-50">Stáhnout BOM CSV</button>
          </div>
          <details className="mt-3 rounded-xl border border-slate-200 p-3">
            <summary className="cursor-pointer text-sm font-bold text-slate-700">Vlastní koleno podle rozměrů potrubí</summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <label className="text-xs font-bold text-slate-700">Úhel kolena
                <select className="input" value={elbowAngle} onChange={e => setElbowAngle(Number(e.target.value))}>
                  {[15, 30, 45, 60, 90].map(angle => <option key={angle} value={angle}>{angle}°</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-slate-700">Poloměr osy (mm)
                <input className="input" type="number" min="0" max="100000" step="any" value={elbowRadius} onChange={e => setElbowRadius(Number(e.target.value))} />
              </label>
              <label className="text-xs font-bold text-slate-700">Rovina ohybu
                <select className="input" value={elbowDir} onChange={e => setElbowDir(e.target.value)}>
                  <option value="left">Vlevo</option><option value="right">Vpravo</option><option value="up">Nahoru</option><option value="down">Dolů</option>
                </select>
              </label>
            </div>
            <p className="mt-2 text-xs text-slate-600">Poloměr měřený po ose musí být větší než {halfBendProfile} mm a nejvýše 100 000 mm.</p>
            <button type="button" disabled={!validProfile || !validSize(elbowRadius) || elbowRadius <= halfBendProfile} className="btn btn-ghost mt-2 disabled:opacity-50" onClick={() => appendSegment({ type: 'elbow', ...profile, angle: elbowAngle, radius: elbowRadius, dir: elbowDir })}>Přidat vlastní koleno</button>
          </details>
          {routeMessage && <p role="status" className="mt-2 text-xs font-bold text-emerald-700">{routeMessage}</p>}

          <div className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-black uppercase text-slate-500">Výpis materiálu (BOM)</p>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-600">
                <input type="checkbox" checked={includeFasteners} onChange={(e) => setIncludeFasteners(e.target.checked)} className="rounded border-slate-300" />
                Zahrnout spojovací materiál
              </label>
            </div>
            <table className="mt-2 w-full text-sm">
              <thead className="text-left text-xs text-slate-500"><tr><th>Položka</th><th>Specifikace</th><th>Množství</th></tr></thead>
              <tbody>
                {(bom || []).map((it, i) => (
                  <tr key={i} className="border-t border-slate-200">
                    <td>{it.name}</td><td className="font-mono text-xs">{it.spec}</td>
                    <td className="font-black">{it.qty.toFixed(2)} {it.unit}</td>
                  </tr>
                ))}
                {!bom.length && <tr><td colSpan={3} className="py-2 text-center text-slate-400">Zatím žádné položky.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {!ready && <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
        {renderError || '3D náhled není dostupný; editor trasy a výkaz materiálu fungují i bez něj.'}
      </div>}

      <HvacRouteCatalog onAddSegment={appendSegment} />

      <style>{`
        .input { width: 100%; border-radius: 0.75rem; border: 1px solid #cbd5e1; padding: 0.5rem 0.75rem; font-size: 0.9rem; }
        .btn { border-radius: 0.75rem; padding: 0.5rem 0.9rem; font-size: 0.85rem; font-weight: 800; }
        .btn-primary { background: #2563eb; color: white; }
        .btn-ghost { background: #f1f5f9; color: #334155; }
        .btn-danger { background: #fee2e2; color: #b91c1c; }
      `}</style>
    </section>
  );
}
