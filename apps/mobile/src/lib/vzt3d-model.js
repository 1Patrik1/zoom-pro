export const DISCIPLINES = [
  { id: 'VZT', label: 'VZT', color: '#38bdf8', fill: 'rgba(56,189,248,0.22)', hex: 0x38bdf8, density: 7.85, thickMm: 0.8, defaultShape: 'HRANATE' },
  { id: 'TOPENI', label: 'Topení', color: '#f97316', fill: 'rgba(249,115,22,0.24)', hex: 0xf97316, density: 7.85, thickMm: 2.0, defaultShape: 'KULATE' },
  { id: 'VODA', label: 'Voda / ZTI', color: '#2563eb', fill: 'rgba(37,99,235,0.24)', hex: 0x2563eb, density: 1.4, thickMm: 2.5, defaultShape: 'KULATE' },
  { id: 'CHLAZENI', label: 'Chlazení', color: '#06b6d4', fill: 'rgba(6,182,212,0.24)', hex: 0x06b6d4, density: 8.96, thickMm: 1.2, defaultShape: 'KULATE' },
  { id: 'ELEKTRO', label: 'Elektro žlab', color: '#eab308', fill: 'rgba(234,179,8,0.24)', hex: 0xeab308, density: 7.85, thickMm: 1.0, defaultShape: 'HRANATE' },
  { id: 'KANALIZACE', label: 'Kanalizace', color: '#a855f7', fill: 'rgba(168,85,247,0.24)', hex: 0xa855f7, density: 1.4, thickMm: 3.2, defaultShape: 'KULATE' }
];

export const SHAPES = [
  { id: 'KULATE', label: 'Kulaté (Ø)' },
  { id: 'HRANATE', label: 'Čtyřhranné' },
  { id: 'PRECHOD', label: 'Přechod □→Ø' }
];

export const PART_TYPES = [
  { id: 'straight', label: 'Rovné', shapes: ['KULATE', 'HRANATE'] },
  { id: 'elbow', label: 'Koleno / Oblouk', shapes: ['KULATE', 'HRANATE'] },
  { id: 'reducer', label: 'Redukce / Přechod', shapes: ['KULATE', 'HRANATE', 'PRECHOD'] },
  { id: 'tee', label: 'T-kus 90°', shapes: ['KULATE', 'HRANATE'] },
  { id: 'wye', label: 'Y-odbočka 45°', shapes: ['KULATE', 'HRANATE'] },
  { id: 'cross', label: 'Kříž 90°', shapes: ['KULATE', 'HRANATE'] },
  { id: 'offset', label: 'Etážka (odskok)', shapes: ['KULATE', 'HRANATE'] },
  { id: 'damper', label: 'Klapka', shapes: ['KULATE', 'HRANATE'] },
  { id: 'silencer', label: 'Tlumič hluku', shapes: ['KULATE', 'HRANATE'] },
  { id: 'cap', label: 'Záslepka / Víko', shapes: ['KULATE', 'HRANATE'] }
];

export const STANDARD_DIAMETERS = [63, 80, 100, 125, 160, 200, 250, 315, 355, 400, 450, 500, 560, 630, 710, 800, 1000];
export const STANDARD_ANGLES = [15, 30, 45, 60, 90];

export const DEFAULT_3D_STATE = {
  discipline: 'VZT',
  shape: 'KULATE',
  part: 'elbow',
  a: 500,
  b: 300,
  a2: 300,
  b2: 200,
  d: 250,
  d2: 200,
  branchD: 160,
  l: 1000,
  angle: 90,
  offsetX: 0,
  offsetY: 0,
  offsetH: 200,
  items: []
};

export const STORAGE_3D_KEY = 'zoom_pro_3d_shared_state_v2';

export function getDiscipline(id) {
  return DISCIPLINES.find((d) => d.id === id) || DISCIPLINES[0];
}

export function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalize3DState(raw = {}) {
  const disc = getDiscipline(raw.discipline).id;
  let shape = SHAPES.some((s) => s.id === raw.shape) ? raw.shape : DEFAULT_3D_STATE.shape;
  let part = PART_TYPES.some((p) => p.id === raw.part) ? raw.part : DEFAULT_3D_STATE.part;
  if (shape === 'PRECHOD') part = 'reducer';
  return {
    discipline: disc,
    shape,
    part,
    a: clampNum(raw.a, 50, 3000, DEFAULT_3D_STATE.a),
    b: clampNum(raw.b, 50, 3000, DEFAULT_3D_STATE.b),
    a2: clampNum(raw.a2, 50, 3000, DEFAULT_3D_STATE.a2),
    b2: clampNum(raw.b2, 50, 3000, DEFAULT_3D_STATE.b2),
    d: clampNum(raw.d, 20, 2000, DEFAULT_3D_STATE.d),
    d2: clampNum(raw.d2, 20, 2000, DEFAULT_3D_STATE.d2),
    branchD: clampNum(raw.branchD, 20, 2000, DEFAULT_3D_STATE.branchD),
    l: clampNum(raw.l, 80, 6000, DEFAULT_3D_STATE.l),
    angle: clampNum(raw.angle, 15, 90, DEFAULT_3D_STATE.angle),
    offsetX: clampNum(raw.offsetX, -1000, 1000, 0),
    offsetY: clampNum(raw.offsetY, -1000, 1000, 0),
    offsetH: clampNum(raw.offsetH, 50, 1500, DEFAULT_3D_STATE.offsetH),
    items: Array.isArray(raw.items) ? raw.items.slice(0, 40) : []
  };
}

export function computePartMetrics(input) {
  const s = normalize3DState(input);
  const disc = getDiscipline(s.discipline);
  const A = s.a / 1000;
  const B = s.b / 1000;
  const A2 = s.a2 / 1000;
  const B2 = s.b2 / 1000;
  const D = s.d / 1000;
  const D2 = s.d2 / 1000;
  const BD = s.branchD / 1000;
  const L = s.l / 1000;
  const angRad = (s.angle * Math.PI) / 180;
  const offH = s.offsetH / 1000;

  let areaM2 = 0;
  if (s.shape === 'PRECHOD') {
    const p1 = 2 * (A + B);
    const p2 = Math.PI * D;
    const slant = Math.hypot(L, (A - D) / 2, (B - D) / 2, s.offsetX / 1000, s.offsetY / 1000);
    areaM2 = 0.5 * (p1 + p2) * slant;
  } else if (s.shape === 'KULATE') {
    const perim = Math.PI * D;
    switch (s.part) {
      case 'straight':
      case 'damper':
      case 'silencer':
        areaM2 = perim * L;
        break;
      case 'elbow': {
        const R = Math.max(D, 0.15);
        areaM2 = perim * (R * angRad);
        break;
      }
      case 'reducer': {
        const slant = Math.hypot(L, (D - D2) / 2, s.offsetX / 1000, s.offsetY / 1000);
        areaM2 = Math.PI * ((D + D2) / 2) * slant;
        break;
      }
      case 'tee':
        areaM2 = perim * L + Math.PI * BD * Math.max(0.15, L * 0.45);
        break;
      case 'wye':
        areaM2 = perim * L + Math.PI * BD * Math.max(0.2, L * 0.55);
        break;
      case 'cross':
        areaM2 = perim * L + 2 * Math.PI * BD * Math.max(0.15, L * 0.4);
        break;
      case 'offset':
        areaM2 = perim * Math.hypot(L, offH);
        break;
      case 'cap':
        areaM2 = Math.PI * (D / 2) * (D / 2) + perim * 0.06;
        break;
      default:
        areaM2 = perim * L;
    }
  } else {
    const perim = 2 * (A + B);
    const perim2 = 2 * (A2 + B2);
    switch (s.part) {
      case 'straight':
      case 'damper':
      case 'silencer':
        areaM2 = perim * L;
        break;
      case 'elbow': {
        const R = Math.max(A * 0.8, 0.2);
        areaM2 = perim * (R * angRad);
        break;
      }
      case 'reducer': {
        const slant = Math.hypot(L, (A - A2) / 2, (B - B2) / 2, s.offsetX / 1000, s.offsetY / 1000);
        areaM2 = 0.5 * (perim + perim2) * slant;
        break;
      }
      case 'tee':
        areaM2 = perim * L + perim2 * Math.max(0.15, L * 0.45);
        break;
      case 'wye':
        areaM2 = perim * L + perim2 * Math.max(0.2, L * 0.55);
        break;
      case 'cross':
        areaM2 = perim * L + 2 * perim2 * Math.max(0.15, L * 0.4);
        break;
      case 'offset':
        areaM2 = perim * Math.hypot(L, offH);
        break;
      case 'cap':
        areaM2 = A * B + perim * 0.05;
        break;
      default:
        areaM2 = perim * L;
    }
  }

  const weightKg = areaM2 * disc.thickMm * disc.density;
  return { areaM2, weightKg };
}

export function describePart(input) {
  const s = normalize3DState(input);
  const disc = getDiscipline(s.discipline).label;
  const pLabel = (PART_TYPES.find((p) => p.id === s.part) || PART_TYPES[0]).label;
  if (s.shape === 'PRECHOD') return `${disc} · Přechod ${s.a}×${s.b} → Ø${s.d} (L ${s.l} mm)`;
  if (s.shape === 'KULATE') {
    if (s.part === 'elbow') return `${disc} · Kulaté koleno ${s.angle}° Ø${s.d} mm`;
    if (s.part === 'reducer') return `${disc} · Kulatá redukce Ø${s.d}→Ø${s.d2} (L ${s.l} mm)`;
    if (s.part === 'tee' || s.part === 'wye' || s.part === 'cross') return `${disc} · ${pLabel} Ø${s.d}/Ø${s.branchD} mm`;
    if (s.part === 'offset') return `${disc} · Kulatá etážka Ø${s.d} (H ${s.offsetH} mm)`;
    return `${disc} · ${pLabel} Ø${s.d} (L ${s.l} mm)`;
  }
  if (s.part === 'elbow') return `${disc} · Oblouk ${s.angle}° ${s.a}×${s.b} mm`;
  if (s.part === 'reducer') return `${disc} · Redukce ${s.a}×${s.b}→${s.a2}×${s.b2} (L ${s.l} mm)`;
  if (s.part === 'tee' || s.part === 'wye' || s.part === 'cross') return `${disc} · ${pLabel} ${s.a}×${s.b} / ${s.a2}×${s.b2} mm`;
  if (s.part === 'offset') return `${disc} · Etážka ${s.a}×${s.b} (H ${s.offsetH} mm)`;
  return `${disc} · ${pLabel} ${s.a}×${s.b} (L ${s.l} mm)`;
}
