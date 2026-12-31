/**
 * Výpočet reálných rozměrů výkresu (widthM × depthM) ze dvou normalizovaných bodů A–B (0..1)
 * a známé kóty v metrech. Používá se shodně ve 2D Výkresech, BOM i 3D podkladu.
 */
export function computeCalibrationFromPoints(ptA, ptB, realLengthM, aspectRatio = 0.707) {
  const realM = Number(realLengthM);
  if (!ptA || !ptB || !Number.isFinite(realM) || realM <= 0.05) return null;

  const dx = Number(ptB.x) - Number(ptA.x);
  const dy = (Number(ptB.y) - Number(ptA.y)) * Math.max(0.2, Number(aspectRatio) || 0.707);
  const normDist = Math.hypot(dx, dy);
  if (normDist < 0.002) return null;

  const calibratedWidthM = Number(Math.max(0.5, Math.min(500, realM / normDist)).toFixed(3));
  const calibratedDepthM = Number(Math.max(0.5, Math.min(500, calibratedWidthM * (Number(aspectRatio) || 0.707))).toFixed(3));
  return { calibratedWidthM, calibratedDepthM };
}

/**
 * Zarovnání nového bodu na 0° / 45° / 90° vůči předchozímu bodu v reálných metrech výkresu.
 */
export function snapOrthoPoint(prevPt, rawPt, { widthM = 16, depthM = 11, enabled = true } = {}) {
  if (!enabled || !prevPt || !rawPt) return rawPt;
  const dxM = (rawPt.x - prevPt.x) * widthM;
  const dyM = (rawPt.y - prevPt.y) * depthM;
  const distM = Math.hypot(dxM, dyM);
  if (distM < 0.05) return rawPt;

  const angle = Math.atan2(dyM, dxM);
  const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
  const sx = prevPt.x + (Math.cos(snappedAngle) * distM) / widthM;
  const sy = prevPt.y + (Math.sin(snappedAngle) * distM) / depthM;

  return {
    ...rawPt,
    x: Number(Math.max(0, Math.min(1, sx)).toFixed(5)),
    y: Number(Math.max(0, Math.min(1, sy)).toFixed(5))
  };
}

function normDeg(deg) {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return Number(d.toFixed(1));
}

/**
 * Přesný úhel directionDeg pro 3D koleno ELBOW_90 / ELBOW_45 v půdorysném lomu (ověřeno pro pravé i levé zatáčky).
 * Pozn.: convertPlanZonesTo3DElements převádí directionDeg na rotationY = -rad.
 */
export function computeCornerElbowDeg(u1, u2) {
  const cross = u1.x * u2.z - u1.z * u2.x;
  const theta = cross >= 0
    ? Math.atan2(u1.x, u1.z)
    : Math.atan2(-u1.z, u1.x);
  return normDeg((-theta * 180) / Math.PI);
}

function sectionKey(node) {
  const isRound = String(node.shape || 'RECTANGULAR').toUpperCase() === 'ROUND';
  return isRound
    ? `R:${Math.round(Number(node.diameterMm) || 250)}`
    : `Q:${Math.round(Number(node.widthMm) || 500)}x${Math.round(Number(node.heightMm) || 300)}`;
}

/**
 * Převede naklikanou 2D Polyline trasu (uzly P1 -> P2 -> P3...) na přesnou sadu DB zón:
 * - rovné úseky se zkrácením o stavební délku kolen R a přesným úhlem directionDeg
 * - kolena 90° / 45° přesně v každém půdorysném lomu
 * - svislá kolena (ELBOW_90_UP / DOWN) + stoupačku/svod (RISER) při změně výšky UK mezi uzly
 * - redukci / přechod (REDUCER) při změně rozměru nebo tvaru mezi uzly
 */
export function buildZonesFromPolyline(nodes = [], {
  widthM = 16,
  depthM = 11,
  pageNumber = 1,
  discipline = 'VZT',
  systemType = 'PRIVOD',
  insulationMm = 0,
  ceilingHeightMm = 3400,
  nextIndex = 1
} = {}) {
  const pts = (Array.isArray(nodes) ? nodes : []).filter((n) => n && Number.isFinite(Number(n.x)) && Number.isFinite(Number(n.y)));
  if (pts.length < 2) return [];

  const safeW = Math.max(0.5, Number(widthM) || 16);
  const safeD = Math.max(0.5, Number(depthM) || 11);

  // Spočítej vektory a délky jednotlivých úseků v metrech
  const segments = [];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i];
    const b = pts[i + 1];
    const dxM = (Number(b.x) - Number(a.x)) * safeW;
    const dzM = (Number(b.y) - Number(a.y)) * safeD;
    const distM = Math.hypot(dxM, dzM);
    if (distM < 0.05) continue;

    const isRound = String(a.shape || 'RECTANGULAR').toUpperCase() === 'ROUND';
    const widthMm = isRound ? null : Math.max(80, Math.round(Number(a.widthMm) || 500));
    const heightMm = isRound ? null : Math.max(80, Math.round(Number(a.heightMm) || 300));
    const diameterMm = isRound ? Math.max(63, Math.round(Number(a.diameterMm) || 250)) : null;
    const dimW = (isRound ? diameterMm : widthMm) / 1000;
    const dimH = (isRound ? diameterMm : heightMm) / 1000;
    const bendR = Math.max(dimW * 0.62, Math.max(dimW * 0.9, 0.15));

    segments.push({
      start: a,
      end: b,
      dxM,
      dzM,
      distM,
      ux: dxM / distM,
      uz: dzM / distM,
      dirDeg: normDeg((Math.atan2(dzM, dxM) * 180) / Math.PI),
      shape: isRound ? 'ROUND' : 'RECTANGULAR',
      widthMm,
      heightMm,
      diameterMm,
      dimW,
      dimH,
      bendR,
      ukStartMm: Math.round(Number(a.mountHeightMm) || 2800),
      ukEndMm: Math.round(Number(b.mountHeightMm ?? a.mountHeightMm) || 2800),
      trimStartM: 0,
      trimEndM: 0
    });
  }

  if (!segments.length) return [];

  // Zjisti lomy mezi sousedními segmenty a nastav zkrácení rovných úseků o poloměr kolena R
  const corners = [];
  for (let i = 0; i < segments.length - 1; i += 1) {
    const s1 = segments[i];
    const s2 = segments[i + 1];
    const dot = Math.max(-1, Math.min(1, s1.ux * s2.ux + s1.uz * s2.uz));
    const turnAngleDeg = (Math.acos(dot) * 180) / Math.PI;
    const secChanged = sectionKey(s1) !== sectionKey(s2);
    const elevChanged = Math.abs(s2.ukStartMm - s1.ukStartMm) >= 200;

    if (turnAngleDeg >= 20) {
      const elbowType = turnAngleDeg < 65 ? 'ELBOW_45' : 'ELBOW_90';
      const R = Math.max(s1.bendR, s2.bendR);
      const trim = elbowType === 'ELBOW_45' ? R * Math.tan(Math.PI / 8) : R;
      const safeTrim1 = Math.min(trim, s1.distM * 0.42);
      const safeTrim2 = Math.min(trim, s2.distM * 0.42);
      s1.trimEndM = Math.max(s1.trimEndM, safeTrim1);
      s2.trimStartM = Math.max(s2.trimStartM, safeTrim2);
      corners.push({ afterIdx: i, type: elbowType, R, s1, s2, secChanged, elevChanged });
    } else if (secChanged || elevChanged) {
      if (secChanged) s2.trimStartM = Math.max(s2.trimStartM, Math.min(0.5, s2.distM * 0.4));
      corners.push({ afterIdx: i, type: 'INLINE', R: s1.bendR, s1, s2, secChanged, elevChanged });
    }
  }

  const zones = [];
  const nextCode = () => `P-${String(nextIndex + zones.length).padStart(2, '0')}`;
  const clamp01 = (v) => Number(Math.max(0, Math.min(1, v)).toFixed(5));

  const makeBox = (cxNorm, cyNorm, halfWM, halfDM) => ({
    pageNumber,
    x1: clamp01(cxNorm - halfWM / safeW),
    x2: clamp01(cxNorm + halfWM / safeW),
    y1: clamp01(cyNorm - halfDM / safeD),
    y2: clamp01(cyNorm + halfDM / safeD)
  });

  segments.forEach((seg, idx) => {
    const dimLabel = seg.shape === 'ROUND' ? `Ø${seg.diameterMm}` : `${seg.widthMm}×${seg.heightMm}`;
    const netLenM = Math.max(0.15, seg.distM - seg.trimStartM - seg.trimEndM);
    const startX = Number(seg.start.x) + (seg.ux * seg.trimStartM) / safeW;
    const startY = Number(seg.start.y) + (seg.uz * seg.trimStartM) / safeD;
    const endX = Number(seg.start.x) + (seg.ux * (seg.trimStartM + netLenM)) / safeW;
    const endY = Number(seg.start.y) + (seg.uz * (seg.trimStartM + netLenM)) / safeD;

    const minBox = 0.004;
    zones.push({
      pageNumber,
      x1: clamp01(Math.min(startX, endX) - (Math.abs(endX - startX) < minBox ? minBox : 0)),
      x2: clamp01(Math.max(startX, endX) + (Math.abs(endX - startX) < minBox ? minBox : 0)),
      y1: clamp01(Math.min(startY, endY) - (Math.abs(endY - startY) < minBox ? minBox : 0)),
      y2: clamp01(Math.max(startY, endY) + (Math.abs(endY - startY) < minBox ? minBox : 0)),
      code: nextCode(),
      label: `Trasa ${systemType} ${dimLabel}`,
      discipline,
      systemType,
      ductType: 'STRAIGHT',
      shape: seg.shape,
      widthMm: seg.widthMm,
      heightMm: seg.heightMm,
      diameterMm: seg.diameterMm,
      lengthMm: Math.round(netLenM * 1000),
      insulationMm: Number(insulationMm) || 0,
      directionDeg: seg.dirDeg,
      mountHeightMm: seg.ukStartMm,
      heightRef: 'UK',
      ceilingHeightMm: Math.max(1500, Math.round(Number(ceilingHeightMm) || 3400)),
      distWallLeftMm: null,
      distWallRightMm: null,
      distWallBackMm: null,
      distWallFrontMm: null,
      note: `Polyline úsek ${idx + 1} (${netLenM.toFixed(2)} m)`
    });

    // Vložení tvarovek v uzlu za tímto segmentem
    const corner = corners.find((c) => c.afterIdx === idx);
    if (!corner) return;

    const vx = Number(seg.end.x);
    const vy = Number(seg.end.y);

    // 1) Svislý skok (změna výšky UK mezi uzly -> koleno nahoru/dolů + stoupačka RISER + výstupní koleno)
    if (corner.elevChanged) {
      const deltaUkMm = corner.s2.ukStartMm - corner.s1.ukStartMm;
      const up = deltaUkMm > 0;
      const vR = Math.max(seg.dimH * 0.62, Math.max(seg.dimH * 0.9, 0.15));
      const vRMm = Math.round(vR * 1000);
      const riserLenMm = Math.max(200, Math.abs(deltaUkMm) - 2 * vRMm);
      const lowerUkMm = Math.min(corner.s1.ukStartMm, corner.s2.ukStartMm);

      zones.push({
        ...makeBox(vx, vy, vR / 2, vR / 2),
        code: nextCode(),
        label: `Koleno 90° ${up ? 'nahoru ↑' : 'dolů ↓'} (${dimLabel})`,
        discipline,
        systemType,
        ductType: up ? 'ELBOW_90_UP' : 'ELBOW_90_DOWN',
        shape: seg.shape,
        widthMm: seg.widthMm,
        heightMm: seg.heightMm,
        diameterMm: seg.diameterMm,
        lengthMm: vRMm,
        insulationMm: Number(insulationMm) || 0,
        directionDeg: seg.dirDeg,
        mountHeightMm: corner.s1.ukStartMm,
        heightRef: 'UK',
        ceilingHeightMm: Math.max(Number(ceilingHeightMm) || 3400, Math.max(corner.s1.ukStartMm, corner.s2.ukStartMm) + 800),
        distWallLeftMm: null, distWallRightMm: null, distWallBackMm: null, distWallFrontMm: null,
        note: `Svislý přechod UK ${corner.s1.ukStartMm} → ${corner.s2.ukStartMm} mm`
      });

      zones.push({
        ...makeBox(vx, vy, seg.dimW / 2, seg.dimW / 2),
        code: nextCode(),
        label: `${up ? 'Stoupačka ↑' : 'Svod ↓'} ${dimLabel} (${riserLenMm} mm)`,
        discipline,
        systemType,
        ductType: 'RISER',
        shape: seg.shape,
        widthMm: seg.widthMm,
        heightMm: seg.heightMm,
        diameterMm: seg.diameterMm,
        lengthMm: riserLenMm,
        insulationMm: Number(insulationMm) || 0,
        directionDeg: seg.dirDeg,
        mountHeightMm: lowerUkMm + vRMm,
        heightRef: 'UK',
        ceilingHeightMm: Math.max(Number(ceilingHeightMm) || 3400, Math.max(corner.s1.ukStartMm, corner.s2.ukStartMm) + 800),
        distWallLeftMm: null, distWallRightMm: null, distWallBackMm: null, distWallFrontMm: null,
        note: `Svislá trasa z Polyline (${up ? 'nahoru' : 'dolů'})`
      });

      zones.push({
        ...makeBox(vx, vy, vR / 2, vR / 2),
        code: nextCode(),
        label: `Výstupní koleno 90° (${dimLabel})`,
        discipline,
        systemType,
        ductType: up ? 'ELBOW_90_DOWN' : 'ELBOW_90_UP',
        shape: seg.shape,
        widthMm: seg.widthMm,
        heightMm: seg.heightMm,
        diameterMm: seg.diameterMm,
        lengthMm: vRMm,
        insulationMm: Number(insulationMm) || 0,
        directionDeg: normDeg(corner.s2.dirDeg + 180),
        mountHeightMm: corner.s2.ukStartMm,
        heightRef: 'UK',
        ceilingHeightMm: Math.max(Number(ceilingHeightMm) || 3400, Math.max(corner.s1.ukStartMm, corner.s2.ukStartMm) + 800),
        distWallLeftMm: null, distWallRightMm: null, distWallBackMm: null, distWallFrontMm: null,
        note: `Napojení na cílovou výšku UK +${corner.s2.ukStartMm} mm`
      });
    }

    // 2) Půdorysné koleno 90° nebo 45° v lomu
    if (corner.type === 'ELBOW_90' || corner.type === 'ELBOW_45') {
      const halfR = corner.R / 2;
      const cxNorm = vx + ((-corner.s1.ux + corner.s2.ux) * halfR) / safeW;
      const cyNorm = vy + ((-corner.s1.uz + corner.s2.uz) * halfR) / safeD;
      const elbowDeg = computeCornerElbowDeg(
        { x: corner.s1.ux, z: corner.s1.uz },
        { x: corner.s2.ux, z: corner.s2.uz }
      );

      zones.push({
        ...makeBox(cxNorm, cyNorm, Math.max(0.2, corner.R / 2), Math.max(0.2, corner.R / 2)),
        code: nextCode(),
        label: `${corner.type === 'ELBOW_45' ? 'Koleno 45°' : 'Koleno 90°'} ${dimLabel}`,
        discipline,
        systemType,
        ductType: corner.type,
        shape: seg.shape,
        widthMm: seg.widthMm,
        heightMm: seg.heightMm,
        diameterMm: seg.diameterMm,
        lengthMm: Math.round(corner.R * 1000),
        insulationMm: Number(insulationMm) || 0,
        directionDeg: elbowDeg,
        mountHeightMm: corner.s2.ukStartMm,
        heightRef: 'UK',
        ceilingHeightMm: Math.max(1500, Math.round(Number(ceilingHeightMm) || 3400)),
        distWallLeftMm: null, distWallRightMm: null, distWallBackMm: null, distWallFrontMm: null,
        note: `R osy ${Math.round(corner.R * 1000)} mm (Polyline lom)`
      });
    }

    // 3) Automatická redukce / přechod při změně dimenze nebo tvaru
    if (corner.secChanged) {
      const targetDim = corner.s2.shape === 'ROUND'
        ? `Ø${corner.s2.diameterMm}`
        : `${corner.s2.widthMm}×${corner.s2.heightMm}`;
      const cxNorm = vx + (corner.s2.ux * 0.25) / safeW;
      const cyNorm = vy + (corner.s2.uz * 0.25) / safeD;
      zones.push({
        ...makeBox(cxNorm, cyNorm, 0.25, 0.25),
        code: nextCode(),
        label: `Přechod ${dimLabel} → ${targetDim}`,
        discipline,
        systemType,
        ductType: 'REDUCER',
        shape: seg.shape,
        widthMm: seg.widthMm,
        heightMm: seg.heightMm,
        diameterMm: seg.diameterMm,
        lengthMm: 500,
        insulationMm: Number(insulationMm) || 0,
        directionDeg: corner.s2.dirDeg,
        mountHeightMm: corner.s2.ukStartMm,
        heightRef: 'UK',
        ceilingHeightMm: Math.max(1500, Math.round(Number(ceilingHeightMm) || 3400)),
        distWallLeftMm: null, distWallRightMm: null, distWallBackMm: null, distWallFrontMm: null,
        note: `Přechod na ${targetDim} (Polyline)`
      });
    }
  });

  return zones;
}
