import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, RotateCcw, Layers, AlertTriangle, Plus, Trash2, ArrowRightLeft } from 'lucide-react';
import { api } from '../lib/api.js';
import { queue } from '../lib/storage.js';
import {
  DISCIPLINES, SHAPES, PART_TYPES, STANDARD_DIAMETERS, STANDARD_ANGLES,
  DEFAULT_3D_STATE, STORAGE_3D_KEY, getDiscipline, normalize3DState,
  computePartMetrics, describePart
} from '../lib/vzt3d-model.js';

function loadInitial3D() {
  try {
    const raw = localStorage.getItem(STORAGE_3D_KEY);
    if (raw) return normalize3DState(JSON.parse(raw));
  } catch {}
  return normalize3DState(DEFAULT_3D_STATE);
}

function project3D([x, y, z], yaw, pitch, scale, cx, cy) {
  const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const x1 = x * cyaw - z * syaw;
  const z1 = x * syaw + z * cyaw;
  const y2 = y * cp - z1 * sp;
  const z2 = y * sp + z1 * cp;
  const fov = 5.4;
  const p = fov / Math.max(1.2, fov + z2);
  return { x: cx + x1 * scale * p, y: cy - y2 * scale * p, z: z2 };
}

function addCylFaces(faces, p0, p1, r0, r1, seg, fill, stroke) {
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / len, uy = dy / len, uz = dz / len;
  const ref = Math.abs(uy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let vx = uy * ref[2] - uz * ref[1];
  let vy = uz * ref[0] - ux * ref[2];
  let vz = ux * ref[1] - uy * ref[0];
  const vl = Math.hypot(vx, vy, vz) || 1;
  vx /= vl; vy /= vl; vz /= vl;
  const wx = uy * vz - uz * vy;
  const wy = uz * vx - ux * vz;
  const wz = ux * vy - uy * vx;

  const ring0 = [], ring1 = [];
  for (let i = 0; i < seg; i++) {
    const ang = (i / seg) * Math.PI * 2;
    const c = Math.cos(ang), s = Math.sin(ang);
    ring0.push([p0[0] + (vx * c + wx * s) * r0, p0[1] + (vy * c + wy * s) * r0, p0[2] + (vz * c + wz * s) * r0]);
    ring1.push([p1[0] + (vx * c + wx * s) * r1, p1[1] + (vy * c + wy * s) * r1, p1[2] + (vz * c + wz * s) * r1]);
  }
  for (let i = 0; i < seg; i++) {
    const n = (i + 1) % seg;
    faces.push({ pts: [ring0[i], ring1[i], ring1[n], ring0[n]], fill, stroke });
  }
}

function addBoxFaces(faces, x0, x1, y0, y1, z0, z1, fill, stroke) {
  const v = [
    [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
    [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]
  ];
  [[0,1,2,3],[4,5,6,7],[0,1,5,4],[2,3,7,6],[1,2,6,5],[0,3,7,4]].forEach((q) => {
    faces.push({ pts: q.map((i) => v[i]), fill, stroke });
  });
}

function buildOfflineGeometry(s) {
  const faces = [];
  const disc = getDiscipline(s.discipline);
  const fill = disc.fill;
  const stroke = disc.color;
  const a = s.a / 1000, b = s.b / 1000, a2 = s.a2 / 1000, b2 = s.b2 / 1000;
  const r = s.d / 2000, r2 = s.d2 / 2000, rb = s.branchD / 2000;
  const l = s.l / 1000, ox = s.offsetX / 1000, oy = s.offsetY / 1000, offH = s.offsetH / 1000;
  const ang = (s.angle * Math.PI) / 180;

  if (s.shape === 'PRECHOD') {
    const seg = 16;
    const r1 = [], rEnd = [];
    for (let i = 0; i < seg; i++) {
      const t = (i / seg) * Math.PI * 2;
      const c = Math.cos(t), sn = Math.sin(t);
      const sc = 1 / Math.max(Math.abs(c), Math.abs(sn));
      r1.push([-l / 2, sn * sc * (b / 2), c * sc * (a / 2)]);
      rEnd.push([l / 2, sn * r + oy, c * r + ox]);
    }
    for (let i = 0; i < seg; i++) {
      const n = (i + 1) % seg;
      faces.push({ pts: [r1[i], rEnd[i], rEnd[n], r1[n]], fill, stroke });
    }
    return faces;
  }

  if (s.shape === 'KULATE') {
    if (s.part === 'straight' || s.part === 'damper' || s.part === 'silencer') {
      const rr = s.part === 'silencer' ? r * 1.3 : r;
      addCylFaces(faces, [-l / 2, 0, 0], [l / 2, 0, 0], rr, rr, 16, fill, stroke);
      if (s.part === 'damper') addBoxFaces(faces, -0.02, 0.02, rr, rr + 0.16, -0.02, 0.02, 'rgba(251,191,36,0.45)', '#fbbf24');
    } else if (s.part === 'elbow') {
      const R = Math.max(s.d / 1000, 0.22);
      const steps = 8;
      for (let i = 0; i < steps; i++) {
        const t0 = (i / steps) * ang, t1 = ((i + 1) / steps) * ang;
        const p0 = [R * Math.cos(t0) - R * 0.5, 0, R * Math.sin(t0) - R * 0.5];
        const p1 = [R * Math.cos(t1) - R * 0.5, 0, R * Math.sin(t1) - R * 0.5];
        addCylFaces(faces, p0, p1, r, r, 14, fill, stroke);
      }
    } else if (s.part === 'reducer') {
      addCylFaces(faces, [-l / 2, 0, 0], [l / 2, oy, ox], r, r2, 16, fill, stroke);
    } else if (s.part === 'tee') {
      addCylFaces(faces, [-l / 2, 0, 0], [l / 2, 0, 0], r, r, 14, fill, stroke);
      addCylFaces(faces, [0, 0, 0], [0, 0, r + l * 0.45], rb, rb, 14, 'rgba(52,211,153,0.28)', '#34d399');
    } else if (s.part === 'wye') {
      addCylFaces(faces, [-l / 2, 0, 0], [l / 2, 0, 0], r, r, 14, fill, stroke);
      addCylFaces(faces, [-l * 0.05, 0, 0], [l * 0.35, 0, r + l * 0.4], rb, rb, 14, 'rgba(52,211,153,0.28)', '#34d399');
    } else if (s.part === 'cross') {
      addCylFaces(faces, [-l / 2, 0, 0], [l / 2, 0, 0], r, r, 14, fill, stroke);
      addCylFaces(faces, [0, 0, -(r + l * 0.4)], [0, 0, r + l * 0.4], rb, rb, 14, 'rgba(52,211,153,0.28)', '#34d399');
    } else if (s.part === 'offset') {
      addCylFaces(faces, [-l / 2, -offH / 2, 0], [-l * 0.2, -offH / 2, 0], r, r, 14, fill, stroke);
      addCylFaces(faces, [-l * 0.2, -offH / 2, 0], [l * 0.2, offH / 2, 0], r, r, 14, fill, stroke);
      addCylFaces(faces, [l * 0.2, offH / 2, 0], [l / 2, offH / 2, 0], r, r, 14, fill, stroke);
    } else if (s.part === 'cap') {
      addCylFaces(faces, [-0.08, 0, 0], [0.08, 0, 0], r, r * 0.92, 16, fill, stroke);
      addCylFaces(faces, [0.08, 0, 0], [0.13, 0, 0], r * 0.92, 0.01, 16, 'rgba(251,191,36,0.3)', '#fbbf24');
    }
    return faces;
  }

  // HRANATE
  if (s.part === 'straight' || s.part === 'damper' || s.part === 'silencer') {
    addBoxFaces(faces, -l / 2, l / 2, -b / 2, b / 2, -a / 2, a / 2, fill, stroke);
    const f = 0.025;
    addBoxFaces(faces, -l / 2 - 0.02, -l / 2, -b / 2 - f, b / 2 + f, -a / 2 - f, a / 2 + f, 'rgba(251,191,36,0.3)', '#fbbf24');
    addBoxFaces(faces, l / 2, l / 2 + 0.02, -b / 2 - f, b / 2 + f, -a / 2 - f, a / 2 + f, 'rgba(251,191,36,0.3)', '#fbbf24');
  } else if (s.part === 'elbow') {
    const R = Math.max(a * 0.8, 0.25);
    const steps = 8;
    const rings = [];
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * ang;
      const ca = Math.cos(t), sa = Math.sin(t);
      const rIn = Math.max(0.05, R - a / 2), rOut = R + a / 2;
      rings.push([
        [rIn * ca - R / 2, -b / 2, rIn * sa - R / 2],
        [rOut * ca - R / 2, -b / 2, rOut * sa - R / 2],
        [rOut * ca - R / 2, b / 2, rOut * sa - R / 2],
        [rIn * ca - R / 2, b / 2, rIn * sa - R / 2]
      ]);
    }
    for (let i = 0; i < steps; i++) {
      for (let k = 0; k < 4; k++) {
        const kn = (k + 1) % 4;
        faces.push({ pts: [rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]], fill, stroke });
      }
    }
  } else if (s.part === 'reducer' || s.part === 'offset') {
    const dy = s.part === 'offset' ? offH : oy;
    const dx = s.part === 'offset' ? 0 : ox;
    const w2 = s.part === 'offset' ? a : a2;
    const h2 = s.part === 'offset' ? b : b2;
    const v = [
      [-l / 2, -b / 2, -a / 2], [-l / 2, b / 2, -a / 2], [-l / 2, b / 2, a / 2], [-l / 2, -b / 2, a / 2],
      [l / 2, -h2 / 2 + dy, -w2 / 2 + dx], [l / 2, h2 / 2 + dy, -w2 / 2 + dx], [l / 2, h2 / 2 + dy, w2 / 2 + dx], [l / 2, -h2 / 2 + dy, w2 / 2 + dx]
    ];
    [[0,1,2,3],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]].forEach((q) => {
      faces.push({ pts: q.map((i) => v[i]), fill, stroke });
    });
  } else if (s.part === 'tee' || s.part === 'wye' || s.part === 'cross') {
    addBoxFaces(faces, -l / 2, l / 2, -b / 2, b / 2, -a / 2, a / 2, fill, stroke);
    const shiftX = s.part === 'wye' ? l * 0.15 : 0;
    addBoxFaces(faces, -a2 / 2 + shiftX, a2 / 2 + shiftX, -b2 / 2, b2 / 2, a / 2, a / 2 + l * 0.45, 'rgba(52,211,153,0.28)', '#34d399');
    if (s.part === 'cross') {
      addBoxFaces(faces, -a2 / 2, a2 / 2, -b2 / 2, b2 / 2, -(a / 2 + l * 0.45), -a / 2, 'rgba(52,211,153,0.28)', '#34d399');
    }
  } else if (s.part === 'cap') {
    addBoxFaces(faces, -0.05, 0.05, -b / 2, b / 2, -a / 2, a / 2, fill, stroke);
  }
  return faces;
}

export function Vzt3DScreen({ token }) {
  const [tabMode, setTabMode] = useState('native'); // native | webgl
  const [st, setSt] = useState(loadInitial3D);
  const [yaw, setYaw] = useState(0.65);
  const [pitch, setPitch] = useState(0.42);
  const [zoom, setZoom] = useState(1);
  const [collisions, setCollisions] = useState([]);
  const [showCollisions, setShowCollisions] = useState(true);
  const [showRouteInWebgl, setShowRouteInWebgl] = useState(false);
  const [poBusy, setPoBusy] = useState(false);
  const [poStatus, setPoStatus] = useState('');

  const canvasRef = useRef(null);
  const iframeRef = useRef(null);
  const dragRef = useRef(null);

  const metrics = useMemo(() => computePartMetrics(st), [st]);
  const bomTotals = useMemo(() => {
    return (st.items || []).reduce((acc, it) => {
      const m = computePartMetrics(it);
      return { area: acc.area + m.areaM2, kg: acc.kg + m.weightKg };
    }, { area: 0, kg: 0 });
  }, [st.items]);

  const patch = (next) => setSt((prev) => normalize3DState({ ...prev, ...next }));

  useEffect(() => {
    api.request('/api/collisions', { token })
      .then((r) => setCollisions(Array.isArray(r?.collisions) ? r.collisions : []))
      .catch(() => {});
  }, [token]);

  // Persist + push live state do 3D WebGL konfiguratoru
  const syncToWebgl = (forceShowRoute) => {
    try { localStorage.setItem(STORAGE_3D_KEY, JSON.stringify(st)); } catch {}
    try {
      iframeRef.current?.contentWindow?.postMessage({
        type: 'zoom-3d-sync-to-webgl',
        state: { ...st, _metrics: metrics },
        showRoute: typeof forceShowRoute === 'boolean' ? forceShowRoute : showRouteInWebgl
      }, '*');
    } catch {}
  };

  useEffect(() => { syncToWebgl(); }, [st, metrics, tabMode, showRouteInWebgl]);

  // Prijem zmen z 3D WebGL konfiguratoru zpet do 3D Offline dilu
  useEffect(() => {
    const onMsg = (ev) => {
      const data = ev.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'zoom-3d-webgl-ready') {
        syncToWebgl();
      } else if (data.type === 'zoom-3d-state-from-webgl' && data.patch) {
        setSt((prev) => normalize3DState({ ...prev, ...data.patch }));
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  });

  const sendProductionOrder = async () => {
    if (!st.items?.length || poBusy) return;
    setPoBusy(true);
    setPoStatus('');
    const payload = {
      source: '3D_BOM_APK',
      note: '1-Click z 3D TZB mobilu',
      items: st.items.map((it) => ({
        name: it.label || it.part || 'VZT díl',
        sku: it.sku || '',
        discipline: it.discipline || st.discipline || 'vzt',
        shape: it.shape || st.shape || 'round',
        qty: Number(it.qty || 1),
        surfaceArea: Number(it.areaM2 || it.surfaceArea || 0),
        weight: Number(it.kg || it.weight || 0)
      }))
    };
    try {
      const resp = await api.request('/api/vzt/production-order', { method: 'POST', token, body: payload });
      const po = resp?.productionOrder || {};
      const r = po.reservation || {};
      setPoStatus(`Zakázka ${po.orderNumber || ''} (${po.status || 'OK'}) · Sklad: ${r.reservedCount || 0} rezervováno, ${r.shortageCount || 0} chybí.`);
    } catch (err) {
      await queue.push({ path: '/api/vzt/production-order', opts: { method: 'POST', body: payload } }).catch(() => {});
      setPoStatus('Offline režim: výrobní zakázka uložena do fronty k odeslání.');
    } finally {
      setPoBusy(false);
    }
  };

  // Render Offline 3D Canvas
  useEffect(() => {
    if (tabMode !== 'native') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = canvas.clientWidth || 340;
    const H = canvas.clientHeight || 260;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2;
    const maxDim = Math.max(st.a, st.b, st.l, st.d, st.offsetH) / 1000;
    const scale = (Math.min(W, H) * 0.44 / Math.max(0.55, maxDim)) * zoom;

    ctx.strokeStyle = 'rgba(51,65,85,0.45)';
    ctx.lineWidth = 1;
    for (let g = -1; g <= 1; g += 0.25) {
      const p1 = project3D([g, -0.45, -1], yaw, pitch, scale, cx, cy);
      const p2 = project3D([g, -0.45, 1], yaw, pitch, scale, cx, cy);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      const q1 = project3D([-1, -0.45, g], yaw, pitch, scale, cx, cy);
      const q2 = project3D([1, -0.45, g], yaw, pitch, scale, cx, cy);
      ctx.beginPath(); ctx.moveTo(q1.x, q1.y); ctx.lineTo(q2.x, q2.y); ctx.stroke();
    }

    const faces = buildOfflineGeometry(st);
    const projected = faces.map((f) => {
      const pts = f.pts.map((p) => project3D(p, yaw, pitch, scale, cx, cy));
      const depth = pts.reduce((acc, p) => acc + p.z, 0) / pts.length;
      return { ...f, pts, depth };
    }).sort((a1, a2) => a2.depth - a1.depth);

    for (const f of projected) {
      ctx.beginPath();
      ctx.moveTo(f.pts[0].x, f.pts[0].y);
      for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i].x, f.pts[i].y);
      ctx.closePath();
      ctx.fillStyle = f.fill;
      ctx.fill();
      ctx.strokeStyle = f.stroke;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    if (showCollisions) {
      const active = collisions.filter((c) => (c.status || 'OPEN') === 'OPEN').slice(0, 6);
      active.forEach((c, idx) => {
        const coords = c.coordinates3d || {};
        const px = typeof coords.x === 'number' ? (coords.x % 1.2) - 0.6 : -0.35 + idx * 0.16;
        const py = typeof coords.y === 'number' ? (coords.y % 0.6) - 0.1 : 0.12;
        const pz = typeof coords.z === 'number' ? (coords.z % 0.8) - 0.4 : (idx % 2 ? 0.18 : -0.18);
        const pt = project3D([px, py, pz], yaw, pitch, scale, cx, cy);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(244,63,94,0.85)';
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });
    }
  }, [tabMode, st, yaw, pitch, zoom, collisions, showCollisions]);

  const addCurrentToRoute = () => {
    const { items, ...partOnly } = st;
    const entry = { ...partOnly, id: `p-${Date.now()}` };
    patch({ items: [...(items || []), entry] });
  };

  const removeRouteItem = (id) => {
    patch({ items: (st.items || []).filter((x) => x.id !== id) });
  };

  const openInWebgl = (asRoute = false) => {
    setShowRouteInWebgl(asRoute);
    setTabMode('webgl');
    setTimeout(() => syncToWebgl(asRoute), 200);
  };

  const onPointerDown = (e) => { dragRef.current = { x: e.clientX, y: e.clientY, yaw, pitch }; };
  const onPointerMove = (e) => {
    if (!dragRef.current) return;
    setYaw(dragRef.current.yaw + (e.clientX - dragRef.current.x) * 0.01);
    setPitch(Math.max(-1.2, Math.min(1.2, dragRef.current.pitch + (e.clientY - dragRef.current.y) * 0.01)));
  };
  const onPointerUp = () => { dragRef.current = null; };

  const availableParts = PART_TYPES.filter((p) => p.shapes.includes(st.shape));
  const openCols = collisions.filter((c) => (c.status || 'OPEN') === 'OPEN').length;

  return (
    <div className="space-y-3 pb-24">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-black flex items-center gap-2"><Box size={20} className="text-cyan-400" /> 3D TZB Modul</h2>
          <p className="text-xs text-slate-400">Všechny profese · kulaté i čtyřhranné · WebGL synchronizace.</p>
        </div>
        <button type="button" onClick={() => { setYaw(0.65); setPitch(0.42); setZoom(1); }} className="btn-ghost text-xs"><RotateCcw size={14} /></button>
      </header>

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setTabMode('native')} className={`rounded-xl py-2 text-xs font-black ${tabMode === 'native' ? 'bg-cyan-600 text-white' : 'bg-slate-900 text-slate-400 border border-white/10'}`}>
          <Layers size={13} className="inline mr-1" /> 3D Offline Díly
        </button>
        <button type="button" onClick={() => openInWebgl(false)} className={`rounded-xl py-2 text-xs font-black ${tabMode === 'webgl' ? 'bg-cyan-600 text-white' : 'bg-slate-900 text-slate-400 border border-white/10'}`}>
          <ArrowRightLeft size={13} className="inline mr-1" /> 3D WebGL (živě)
        </button>
      </div>

      {/* Profese stejne jako v PWA */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {DISCIPLINES.map((d) => (
          <button key={d.id} type="button" onClick={() => patch({ discipline: d.id })}
            className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-black border ${st.discipline === d.id ? 'bg-white text-slate-950 border-white' : 'bg-slate-900 text-slate-300 border-white/10'}`}>
            <span className="inline-block h-2 w-2 rounded-full mr-1.5" style={{ background: d.color }} />
            {d.label}
          </button>
        ))}
      </div>

      {/* Tvar: Kulate / Hranate / Prechod */}
      <div className="grid grid-cols-3 gap-1.5">
        {SHAPES.map((sh) => (
          <button key={sh.id} type="button" onClick={() => patch({ shape: sh.id })}
            className={`rounded-xl py-2 text-xs font-black ${st.shape === sh.id ? 'bg-sky-600 text-white' : 'bg-slate-900 text-slate-400 border border-white/10'}`}>
            {sh.label}
          </button>
        ))}
      </div>

      {/* Tvarovky (vsechny i pro kulate potrubi!) */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {availableParts.map((p) => (
          <button key={p.id} type="button" onClick={() => patch({ part: p.id })}
            className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold ${st.part === p.id ? 'bg-indigo-600 text-white' : 'bg-slate-900 text-slate-400 border border-white/10'}`}>
            {p.label}
          </button>
        ))}
      </div>

      {tabMode === 'webgl' ? (
        <div className="overflow-hidden rounded-2xl border border-cyan-500/30 bg-slate-950">
          <iframe
            ref={iframeRef}
            src="/configurator-3d.html"
            title="3D WebGL Konfigurátor"
            onLoad={() => syncToWebgl()}
            className="h-[52vh] w-full border-0"
          />
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-2xl border border-cyan-500/30 bg-slate-950">
          <canvas
            ref={canvasRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
            style={{ touchAction: 'none' }}
            className="h-60 w-full block cursor-grab active:cursor-grabbing"
          />
          <div className="absolute bottom-2 right-2 flex gap-1">
            <button type="button" onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))} className="rounded-lg bg-slate-900/90 border border-white/15 px-2.5 py-1 text-xs font-black">−</button>
            <button type="button" onClick={() => setZoom((z) => Math.min(2.2, z + 0.15))} className="rounded-lg bg-slate-900/90 border border-white/15 px-2.5 py-1 text-xs font-black">+</button>
          </div>
          {openCols > 0 && (
            <button type="button" onClick={() => setShowCollisions((v) => !v)}
              className={`absolute top-2 left-2 rounded-lg px-2 py-1 text-[10px] font-black flex items-center gap-1 ${showCollisions ? 'bg-rose-600/90 text-white' : 'bg-slate-900/80 text-slate-400'}`}>
              <AlertTriangle size={11} /> Kolize ({openCols})
            </button>
          )}
        </div>
      )}

      {/* Parametry — okamzite synchronizovane mezi Offline 3D a WebGL */}
      <div className="card space-y-2">
        <p className="text-xs font-black text-cyan-300">{describePart(st)}</p>

        {st.shape === 'KULATE' ? (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] text-slate-400">Průměr Ø1 (mm)</label>
              <select value={st.d} onChange={(e) => patch({ d: Number(e.target.value) })} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm">
                {STANDARD_DIAMETERS.map((dm) => <option key={dm} value={dm}>Ø {dm} mm</option>)}
              </select>
            </div>
            {st.part === 'elbow' ? (
              <div>
                <label className="text-[11px] text-slate-400">Úhel kolena (°)</label>
                <select value={st.angle} onChange={(e) => patch({ angle: Number(e.target.value) })} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm">
                  {STANDARD_ANGLES.map((ag) => <option key={ag} value={ag}>{ag}°</option>)}
                </select>
              </div>
            ) : (
              <div>
                <label className="text-[11px] text-slate-400">Délka L (mm)</label>
                <input type="number" value={st.l} onChange={(e) => patch({ l: e.target.value })} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" />
              </div>
            )}
            {st.part === 'reducer' && (
              <div>
                <label className="text-[11px] text-slate-400">Výstup Ø2 (mm)</label>
                <select value={st.d2} onChange={(e) => patch({ d2: Number(e.target.value) })} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm">
                  {STANDARD_DIAMETERS.map((dm) => <option key={dm} value={dm}>Ø {dm} mm</option>)}
                </select>
              </div>
            )}
            {['tee', 'wye', 'cross'].includes(st.part) && (
              <div>
                <label className="text-[11px] text-slate-400">Odbočka Ø (mm)</label>
                <select value={st.branchD} onChange={(e) => patch({ branchD: Number(e.target.value) })} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm">
                  {STANDARD_DIAMETERS.map((dm) => <option key={dm} value={dm}>Ø {dm} mm</option>)}
                </select>
              </div>
            )}
            {st.part === 'offset' && (
              <div>
                <label className="text-[11px] text-slate-400">Vyosení H (mm)</label>
                <input type="number" value={st.offsetH} onChange={(e) => patch({ offsetH: e.target.value })} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" />
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2">
              <div><label className="text-[11px] text-slate-400">Šířka A (mm)</label><input type="number" value={st.a} onChange={(e) => patch({ a: e.target.value })} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" /></div>
              <div><label className="text-[11px] text-slate-400">Výška B (mm)</label><input type="number" value={st.b} onChange={(e) => patch({ b: e.target.value })} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" /></div>
              {st.part === 'elbow' ? (
                <div>
                  <label className="text-[11px] text-slate-400">Úhel (°)</label>
                  <select value={st.angle} onChange={(e) => patch({ angle: Number(e.target.value) })} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm">
                    {STANDARD_ANGLES.map((ag) => <option key={ag} value={ag}>{ag}°</option>)}
                  </select>
                </div>
              ) : (
                <div><label className="text-[11px] text-slate-400">Délka L (mm)</label><input type="number" value={st.l} onChange={(e) => patch({ l: e.target.value })} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" /></div>
              )}
            </div>
            {st.shape === 'PRECHOD' && (
              <div>
                <label className="text-[11px] text-slate-400">Výstup kruh Ø (mm)</label>
                <select value={st.d} onChange={(e) => patch({ d: Number(e.target.value) })} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm">
                  {STANDARD_DIAMETERS.map((dm) => <option key={dm} value={dm}>Ø {dm} mm</option>)}
                </select>
              </div>
            )}
            {st.shape === 'HRANATE' && ['reducer', 'tee', 'wye', 'cross'].includes(st.part) && (
              <div className="grid grid-cols-2 gap-2">
                <div><label className="text-[11px] text-slate-400">A2 / Odbočka A (mm)</label><input type="number" value={st.a2} onChange={(e) => patch({ a2: e.target.value })} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" /></div>
                <div><label className="text-[11px] text-slate-400">B2 / Odbočka B (mm)</label><input type="number" value={st.b2} onChange={(e) => patch({ b2: e.target.value })} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" /></div>
              </div>
            )}
            {st.part === 'offset' && (
              <div><label className="text-[11px] text-slate-400">Vyosení H (mm)</label><input type="number" value={st.offsetH} onChange={(e) => patch({ offsetH: e.target.value })} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" /></div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between rounded-xl bg-slate-950 p-3 text-xs">
          <span>Plocha: <b className="text-cyan-300">{metrics.areaM2.toFixed(2)} m²</b></span>
          <span>Hmotnost: <b className="text-amber-300">{metrics.weightKg.toFixed(1)} kg</b></span>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button type="button" onClick={addCurrentToRoute} className="btn-primary text-xs justify-center">
            <Plus size={14} /> Přidat díl do trasy
          </button>
          <button type="button" onClick={() => openInWebgl(true)} disabled={!st.items?.length} className="btn-ghost text-xs justify-center disabled:opacity-40">
            Zobrazit trasu v WebGL ({st.items?.length || 0})
          </button>
        </div>
      </div>

      {/* Sestavena trasa / BOM (sdilena s WebGL) */}
      {st.items?.length > 0 && (
        <div className="card space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-black uppercase tracking-wider text-slate-300">Sestava / BOM ({st.items.length} dílů)</p>
            <p className="text-xs text-cyan-300 font-bold">{bomTotals.area.toFixed(2)} m² · {bomTotals.kg.toFixed(1)} kg</p>
          </div>
          <button
            type="button"
            disabled={poBusy}
            onClick={sendProductionOrder}
            className="mt-2 w-full rounded-xl bg-cyan-500 py-2 text-xs font-black text-slate-950 disabled:opacity-50"
          >
            {poBusy ? 'Odesílám zakázku...' : '1-Click Výrobní zakázka & sklad'}
          </button>
          {poStatus && <p className="mt-1.5 text-[11px] text-emerald-300">{poStatus}</p>}
          <div className="space-y-1.5">
            {st.items.map((it, idx) => (
              <div key={it.id || idx} className="flex items-center justify-between gap-2 rounded-xl bg-slate-950 px-3 py-2 text-xs">
                <span className="truncate">{idx + 1}. {describePart(it)}</span>
                <button type="button" onClick={() => removeRouteItem(it.id)} className="text-rose-400 shrink-0"><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
