import { inferDuctType } from './vzt3dGeometry.js';
import { recalcElementMetrics } from './ifcElementActions.js';

function rotateY(lx, ly, lz, rotY) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return {
    x: lx * c + lz * s,
    y: ly,
    z: -lx * s + lz * c
  };
}

function normAngleRad(a) {
  let out = a % (Math.PI * 2);
  if (out > Math.PI) out -= Math.PI * 2;
  if (out < -Math.PI) out += Math.PI * 2;
  return out;
}

export function getPortSignature(port) {
  if (!port) return '';
  return port.shape === 'ROUND'
    ? `ROUND:${Math.round(Number(port.diameterMm) || 250)}`
    : `RECT:${Math.round(Number(port.widthMm) || 300)}x${Math.round(Number(port.heightMm) || 200)}`;
}

export function portsHaveSameSection(a, b) {
  return getPortSignature(a) === getPortSignature(b);
}

/**
 * Přesné světové souřadnice, normály a průřezy všech portů včetně svislých (top/bottom).
 */
export function getElementPorts(el) {
  if (!el || String(el.discipline || '').toUpperCase() === 'STRUKTURA') return [];

  const ductType = inferDuctType(el);
  const isRound = Boolean(el.isRound || el.shape === 'ROUND' || (!el.heightMm && el.diameterMm));
  const shape = isRound ? 'ROUND' : 'RECTANGULAR';
  const wMm = Math.max(50, Math.round(Number(el.widthMm || el.diameterMm) || 300));
  const hMm = Math.max(50, Math.round(Number(el.heightMm || el.diameterMm) || 300));
  const dMm = isRound ? wMm : undefined;
  const w = wMm / 1000;
  const h = hMm / 1000;
  const l = Math.max(0.1, (Number(el.lengthMm) || 1500) / 1000);
  const rotY = Number(el.rotationY) || 0;
  const cx = Number(el.x ?? el.pos?.[0]) || 0;
  const cy = Number(el.y ?? el.pos?.[1]) || 1.5;
  const cz = Number(el.z ?? el.pos?.[2]) || 0;

  const baseSpec = isRound
    ? { shape: 'ROUND', diameterMm: dMm, widthMm: undefined, heightMm: undefined }
    : { shape: 'RECTANGULAR', widthMm: wMm, heightMm: hMm, diameterMm: undefined };

  const localPorts = [];

  if (ductType === 'RISER') {
    localPorts.push({ id: 'bottom', localPos: { x: 0, y: -l / 2, z: 0 }, localNormal: { x: 0, y: -1, z: 0 }, ...baseSpec });
    localPorts.push({ id: 'top', localPos: { x: 0, y: l / 2, z: 0 }, localNormal: { x: 0, y: 1, z: 0 }, ...baseSpec });
  } else if (
    ductType === 'ELBOW_90_UP' ||
    ductType === 'ELBOW_90_DOWN' ||
    ductType === 'ELBOW_45_UP' ||
    ductType === 'ELBOW_45_DOWN'
  ) {
    const is45 = ductType.includes('45');
    const isDown = ductType.includes('DOWN');
    const angle = is45 ? Math.PI / 4 : Math.PI / 2;
    const sign = isDown ? -1 : 1;
    const bendDim = isRound ? w : h;
    const rawR = el.bendRadiusMm ? Number(el.bendRadiusMm) / 1000 : Math.max(bendDim * 0.9, 0.15);
    const R = Math.max(bendDim * 0.62, rawR);
    const midX = (Math.sin(angle) * R) / 2;
    const midY = (sign * (1 - Math.cos(angle)) * R) / 2;

    localPorts.push({
      id: 'inlet',
      localPos: { x: -midX, y: -midY, z: 0 },
      localNormal: { x: -1, y: 0, z: 0 },
      ...baseSpec
    });
    localPorts.push({
      id: 'outlet',
      localPos: { x: midX, y: midY, z: 0 },
      localNormal: { x: Math.cos(angle), y: sign * Math.sin(angle), z: 0 },
      ...baseSpec
    });
  } else if (ductType === 'ELBOW_90' || ductType === 'ELBOW_45') {
    const angle = ductType === 'ELBOW_45' ? Math.PI / 4 : Math.PI / 2;
    const rawR = el.bendRadiusMm ? Number(el.bendRadiusMm) / 1000 : Math.max(w * 0.9, 0.15);
    const R = Math.max(w * 0.62, rawR);
    const p1x = R;
    const p1z = 0;
    const p2x = Math.cos(angle) * R;
    const p2z = Math.sin(angle) * R;

    const minX = isRound ? Math.min(p1x, p2x) - w / 2 : (ductType === 'ELBOW_90' ? 0 : Math.min(p1x, p2x) - w / 2);
    const maxX = R + w / 2;
    const minZ = isRound ? -w / 2 : (ductType === 'ELBOW_90' ? 0 : -w / 2);
    const maxZ = ductType === 'ELBOW_90' ? R + w / 2 : Math.max(p1z, p2z) + w / 2;
    const midX = (minX + maxX) / 2;
    const midZ = (minZ + maxZ) / 2;

    localPorts.push({
      id: 'inlet',
      localPos: { x: p1x - midX, y: 0, z: p1z - midZ },
      localNormal: { x: 0, y: 0, z: -1 },
      ...baseSpec
    });
    localPorts.push({
      id: 'outlet',
      localPos: { x: p2x - midX, y: 0, z: p2z - midZ },
      localNormal: { x: -Math.sin(angle), y: 0, z: Math.cos(angle) },
      ...baseSpec
    });
  } else if (ductType === 'TEE') {
    const branchIsRound = el.branchShape ? String(el.branchShape).toUpperCase() === 'ROUND' : isRound;
    const bwMm = Math.max(50, Math.round(Number(el.branchWidthMm || el.branchDiameterMm) || wMm));
    const bhMm = Math.max(50, Math.round(Number(el.branchHeightMm || el.branchDiameterMm) || hMm));
    const runL = Math.max(l, bwMm / 1000 + 0.2, w * 1.4);
    const branchLen = Math.max(el.branchOffsetMm ? Number(el.branchOffsetMm) / 1000 : 0, w / 2 + 0.16);

    localPorts.push({ id: 'inlet', localPos: { x: -runL / 2, y: 0, z: 0 }, localNormal: { x: -1, y: 0, z: 0 }, ...baseSpec });
    localPorts.push({ id: 'outlet', localPos: { x: runL / 2, y: 0, z: 0 }, localNormal: { x: 1, y: 0, z: 0 }, ...baseSpec });
    localPorts.push({
      id: 'branch',
      localPos: { x: 0, y: 0, z: branchLen },
      localNormal: { x: 0, y: 0, z: 1 },
      ...(branchIsRound
        ? { shape: 'ROUND', diameterMm: bwMm, widthMm: undefined, heightMm: undefined }
        : { shape: 'RECTANGULAR', widthMm: bwMm, heightMm: bhMm, diameterMm: undefined })
    });
  } else if (ductType === 'REDUCER') {
    const redL = Math.max(0.25, Math.min(1.2, l));
    const outShape = el.targetShape ? String(el.targetShape).toUpperCase() : (el.targetDiameterMm ? 'ROUND' : shape);
    const outSpec = outShape === 'ROUND'
      ? { shape: 'ROUND', diameterMm: Math.max(50, Math.round(Number(el.targetDiameterMm) || wMm * 0.75)) }
      : {
          shape: 'RECTANGULAR',
          widthMm: Math.max(50, Math.round(Number(el.targetWidthMm) || wMm * 0.75)),
          heightMm: Math.max(50, Math.round(Number(el.targetHeightMm) || hMm * 0.75))
        };
    localPorts.push({ id: 'inlet', localPos: { x: -redL / 2, y: 0, z: 0 }, localNormal: { x: -1, y: 0, z: 0 }, ...baseSpec });
    localPorts.push({ id: 'outlet', localPos: { x: redL / 2, y: 0, z: 0 }, localNormal: { x: 1, y: 0, z: 0 }, ...outSpec });
  } else if (ductType === 'OFFSET') {
    const offL = Math.max(0.5, l);
    const shift = Math.max(0.18, Math.min(0.6, h * 0.9));
    localPorts.push({ id: 'inlet', localPos: { x: -offL / 2, y: -shift / 2, z: 0 }, localNormal: { x: -1, y: 0, z: 0 }, ...baseSpec });
    localPorts.push({ id: 'outlet', localPos: { x: offL / 2, y: shift / 2, z: 0 }, localNormal: { x: 1, y: 0, z: 0 }, ...baseSpec });
  } else if (ductType === 'DAMPER') {
    const bodyL = Math.max(0.18, Math.min(0.45, l));
    localPorts.push({ id: 'inlet', localPos: { x: -bodyL / 2, y: 0, z: 0 }, localNormal: { x: -1, y: 0, z: 0 }, ...baseSpec });
    localPorts.push({ id: 'outlet', localPos: { x: bodyL / 2, y: 0, z: 0 }, localNormal: { x: 1, y: 0, z: 0 }, ...baseSpec });
  } else if (ductType === 'SILENCER') {
    const silL = Math.max(0.5, l);
    localPorts.push({ id: 'inlet', localPos: { x: -silL / 2, y: 0, z: 0 }, localNormal: { x: -1, y: 0, z: 0 }, ...baseSpec });
    localPorts.push({ id: 'outlet', localPos: { x: silL / 2, y: 0, z: 0 }, localNormal: { x: 1, y: 0, z: 0 }, ...baseSpec });
  } else if (ductType === 'END_CAP') {
    localPorts.push({ id: 'inlet', localPos: { x: -0.07, y: 0, z: 0 }, localNormal: { x: -1, y: 0, z: 0 }, ...baseSpec });
  } else if (ductType === 'DIFFUSER') {
    const neckH = Math.max(0.12, Math.min(0.28, w * 0.8));
    localPorts.push({ id: 'inlet', localPos: { x: 0, y: neckH, z: 0 }, localNormal: { x: 0, y: 1, z: 0 }, ...baseSpec });
  } else {
    localPorts.push({ id: 'inlet', localPos: { x: -l / 2, y: 0, z: 0 }, localNormal: { x: -1, y: 0, z: 0 }, ...baseSpec });
    localPorts.push({ id: 'outlet', localPos: { x: l / 2, y: 0, z: 0 }, localNormal: { x: 1, y: 0, z: 0 }, ...baseSpec });
  }

  return localPorts.map((p) => {
    const wp = rotateY(p.localPos.x, p.localPos.y, p.localPos.z, rotY);
    const wn = rotateY(p.localNormal.x, p.localNormal.y, p.localNormal.z, rotY);
    return {
      ...p,
      guid: el.guid,
      position: {
        x: Number((cx + wp.x).toFixed(4)),
        y: Number((cy + wp.y).toFixed(4)),
        z: Number((cz + wp.z).toFixed(4))
      },
      normal: {
        x: Number(wn.x.toFixed(4)),
        y: Number(wn.y.toFixed(4)),
        z: Number(wn.z.toFixed(4))
      }
    };
  });
}

/**
 * Plný 3D Port-to-Port Snapping: přicvakne jak vodorovné příruby, tak svislé porty (stoupačky, svislá kolena, výustky).
 */
export function findNearestSnapTarget(movingEl, allElements = [], { maxDistanceM = 0.75 } = {}) {
  if (!movingEl) return null;
  const movingPorts = getElementPorts(movingEl);
  if (!movingPorts.length) return null;

  let best = null;
  let bestDist = maxDistanceM;

  for (const other of allElements) {
    if (!other || other.guid === movingEl.guid || String(other.discipline || '').toUpperCase() === 'STRUKTURA') continue;
    const otherPorts = getElementPorts(other);

    for (const mp of movingPorts) {
      const mpVert = Math.abs(mp.localNormal.y) > 0.8;
      for (const tp of otherPorts) {
        const tpVert = Math.abs(tp.normal.y) > 0.8;
        if (mpVert !== tpVert) continue;

        // Svislé porty se k sobě musí obracet opačnou normálou (+Y proti -Y)
        if (mpVert && mp.localNormal.y * tp.normal.y >= 0) continue;

        const dist = mpVert
          ? Math.hypot(mp.position.x - tp.position.x, mp.position.y - tp.position.y, mp.position.z - tp.position.z)
          : Math.hypot(mp.position.x - tp.position.x, (mp.position.y - tp.position.y) * 0.6, mp.position.z - tp.position.z);

        if (dist < bestDist) {
          bestDist = dist;
          let snappedRotY;
          if (mpVert) {
            snappedRotY = normAngleRad(Number(other.rotationY) || 0);
          } else {
            const alphaTarget = Math.atan2(tp.normal.z, -tp.normal.x);
            const alphaMoving = Math.atan2(-mp.localNormal.z, mp.localNormal.x);
            snappedRotY = normAngleRad(alphaTarget - alphaMoving);
          }

          const rotLocalPos = rotateY(mp.localPos.x, mp.localPos.y, mp.localPos.z, snappedRotY);
          const snappedX = Number((tp.position.x - rotLocalPos.x).toFixed(3));
          const snappedY = Number((tp.position.y - rotLocalPos.y).toFixed(3));
          const snappedZ = Number((tp.position.z - rotLocalPos.z).toFixed(3));

          best = {
            distanceM: Number(dist.toFixed(3)),
            verticalSnap: mpVert,
            movingPort: mp,
            targetPort: tp,
            targetGuid: other.guid,
            targetName: other.name || other.guid,
            snappedPatch: {
              x: snappedX,
              y: Math.max(0.2, snappedY),
              z: snappedZ,
              rotationY: Number(snappedRotY.toFixed(4))
            },
            needsTransition: !portsHaveSameSection(mp, tp)
          };
        }
      }
    }
  }

  return best;
}

/**
 * Revit-style "Create Riser": na otevřený konec prvku postaví svislou trasu NAHORU nebo DOLŮ.
 * - Z vodorovného prvku: svislé koleno 90° + svislá stoupačka (RISER) + volitelně výstupní vodorovné koleno.
 * - Ze stoupačky (RISER): plynule naváže další stoupačku nahoru nebo dolů.
 */
export function buildVerticalRouteStep(source, direction = 'UP', { riseMm = 1200, continueHorizontal = true } = {}, nextIndex = 1) {
  if (!source) return [];
  const base = recalcElementMetrics(source);
  const dir = String(direction || 'UP').toUpperCase() === 'DOWN' ? 'DOWN' : 'UP';
  const sign = dir === 'DOWN' ? -1 : 1;
  const safeRiseMm = Math.max(300, Math.min(12000, Math.round(Number(riseMm) || 1200)));
  const safeRiseM = safeRiseMm / 1000;
  const rotY = Number(base.rotationY) || 0;
  const dimLabel = base.shape === 'ROUND' ? `Ø${base.diameterMm}` : `${base.widthMm}×${base.heightMm}`;
  const srcType = inferDuctType(base);

  const common = {
    discipline: base.discipline || 'VZT',
    systemType: base.systemType || 'PRIVOD',
    shape: base.shape,
    widthMm: base.widthMm,
    heightMm: base.heightMm,
    diameterMm: base.diameterMm,
    ceilingHeightMm: Math.max(base.ceilingHeightMm || 3400, Math.round((base.y + safeRiseM + 0.8) * 1000))
  };

  // Případ A: zdroj už je svislá stoupačka -> navážeme přímo další svislý díl nahoru / dolů
  if (srcType === 'RISER') {
    const ports = getElementPorts(base);
    const anchorPort = ports.find((p) => p.id === (dir === 'UP' ? 'top' : 'bottom')) || ports[0];
    const centerY = Math.max(safeRiseM / 2 + 0.1, anchorPort.position.y + sign * (safeRiseM / 2));
    return [
      recalcElementMetrics({
        ...common,
        guid: `3D-RISER-${Date.now().toString(36)}-${nextIndex}`,
        ductType: 'RISER',
        ifcType: 'IfcDuctSegment',
        name: `${dir === 'UP' ? 'Stoupačka ↑' : 'Svod ↓'} #${nextIndex} (${dimLabel}, ${safeRiseMm} mm)`,
        lengthMm: safeRiseMm,
        x: anchorPort.position.x,
        y: centerY,
        z: anchorPort.position.z,
        rotationY: rotY
      })
    ];
  }

  // Případ B: zdroj je vodorovný díl -> koleno 90° nahoru/dolů + svislá stoupačka + výstupní koleno zpět do roviny
  const ports = getElementPorts(base);
  const outPort = ports.find((p) => p.id === 'outlet') || ports[ports.length - 1];
  if (!outPort) return [];

  const outDirX = outPort.normal.x;
  const outDirZ = outPort.normal.z;
  const elbowRotY = Math.atan2(-outDirZ, outDirX);

  const bendDimM = (base.shape === 'ROUND' ? base.diameterMm : base.heightMm) / 1000;
  const R = Math.max(bendDimM * 0.62, Math.max(bendDimM * 0.9, 0.15));
  const rMm = Math.round(R * 1000);

  // 1) Spodní/vstupní svislé koleno (inlet na outPort)
  const elbow1X = outPort.position.x + outDirX * (R / 2);
  const elbow1Y = Math.max(0.25, outPort.position.y + sign * (R / 2));
  const elbow1Z = outPort.position.z + outDirZ * (R / 2);

  const elbow1 = recalcElementMetrics({
    ...common,
    guid: `3D-VELB1-${Date.now().toString(36)}-${nextIndex}`,
    ductType: dir === 'UP' ? 'ELBOW_90_UP' : 'ELBOW_90_DOWN',
    ifcType: 'IfcDuctFitting',
    name: `${dir === 'UP' ? 'Koleno 90° nahoru ↑' : 'Koleno 90° dolů ↓'} (${dimLabel})`,
    lengthMm: rMm,
    bendRadiusMm: rMm,
    x: elbow1X,
    y: elbow1Y,
    z: elbow1Z,
    rotationY: elbowRotY
  });

  // 2) Svislá stoupačka připojená na svislý outlet prvního kolena
  const riserStartX = outPort.position.x + outDirX * R;
  const riserStartY = outPort.position.y + sign * R;
  const riserStartZ = outPort.position.z + outDirZ * R;

  // Pokud jdeme dolů a výška by šla pod podlahu (0,2 m), upravíme délku svodu
  const actualRiseM = dir === 'DOWN'
    ? Math.max(0.25, Math.min(safeRiseM, riserStartY - (continueHorizontal ? R + 0.2 : 0.2)))
    : safeRiseM;
  const actualRiseMm = Math.round(actualRiseM * 1000);

  const riser = recalcElementMetrics({
    ...common,
    guid: `3D-RISER-${Date.now().toString(36)}-${nextIndex + 1}`,
    ductType: 'RISER',
    ifcType: 'IfcDuctSegment',
    name: `${dir === 'UP' ? 'Stoupačka ↑' : 'Svod ↓'} (${dimLabel}, ${actualRiseMm} mm)`,
    lengthMm: actualRiseMm,
    x: riserStartX,
    y: Math.max(0.2, riserStartY + sign * (actualRiseM / 2)),
    z: riserStartZ,
    rotationY: elbowRotY
  });

  const created = [elbow1, riser];

  // 3) Výstupní koleno zpět do vodorovného směru (otočené o 180° kolem Y pro přímé napojení na konec stoupačky)
  if (continueHorizontal) {
    const riserEndY = riserStartY + sign * actualRiseM;
    const elbow2 = recalcElementMetrics({
      ...common,
      guid: `3D-VELB2-${Date.now().toString(36)}-${nextIndex + 2}`,
      ductType: dir === 'UP' ? 'ELBOW_90_DOWN' : 'ELBOW_90_UP',
      ifcType: 'IfcDuctFitting',
      name: `Výstupní koleno 90° (${dimLabel})`,
      lengthMm: rMm,
      bendRadiusMm: rMm,
      x: riserStartX + outDirX * (R / 2),
      y: Math.max(0.25, riserEndY + sign * (R / 2)),
      z: riserStartZ + outDirZ * (R / 2),
      rotationY: normAngleRad(elbowRotY + Math.PI)
    });
    created.push(elbow2);
  }

  return created;
}

/**
 * Automaticky propojí dva libovolné 3D prvky (včetně rozdílné výšky Y přes stoupačku nebo rozdílného průřezu přes redukci).
 */
export function connectTwoElements(elA, elB, nextIndex = 1) {
  if (!elA || !elB || elA.guid === elB.guid) return [];
  const portsA = getElementPorts(elA);
  const portsB = getElementPorts(elB);
  if (!portsA.length || !portsB.length) return [];

  let pA = portsA[0];
  let pB = portsB[0];
  let minD = Infinity;
  for (const a of portsA) {
    for (const b of portsB) {
      const d = Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y, a.position.z - b.position.z);
      if (d < minD) { minD = d; pA = a; pB = b; }
    }
  }

  const dx = pB.position.x - pA.position.x;
  const dy = pB.position.y - pA.position.y;
  const dz = pB.position.z - pA.position.z;
  const horizDist = Math.hypot(dx, dz);
  const base = recalcElementMetrics(elA);
  const dimLabel = pA.shape === 'ROUND' ? `Ø${pA.diameterMm}` : `${pA.widthMm}×${pA.heightMm}`;

  const created = [];
  let idx = nextIndex;
  const rotHoriz = horizDist > 0.05 ? Math.atan2(-dz, dx) : (Number(base.rotationY) || 0);
  const dirX = Math.cos(rotHoriz);
  const dirZ = -Math.sin(rotHoriz);

  // 1) Pokud je svislý výškový rozdíl >= 0,25 m -> vlož svislou stoupačku/svod na straně pA a vodorovný propoj na výšce pB
  if (Math.abs(dy) >= 0.25) {
    const dir = dy > 0 ? 'UP' : 'DOWN';
    const sign = dy > 0 ? 1 : -1;
    const bendDimM = (pA.shape === 'ROUND' ? pA.diameterMm : pA.heightMm) / 1000;
    const R = Math.max(bendDimM * 0.62, Math.max(bendDimM * 0.9, 0.15));
    const rMm = Math.round(R * 1000);
    const riseM = Math.max(0.15, Math.abs(dy) - 2 * R);

    const common = {
      discipline: base.discipline || 'VZT',
      systemType: base.systemType || 'PRIVOD',
      shape: pA.shape,
      widthMm: pA.widthMm,
      heightMm: pA.heightMm,
      diameterMm: pA.diameterMm,
      ceilingHeightMm: Math.max(base.ceilingHeightMm || 3400, Math.round((Math.max(pA.position.y, pB.position.y) + 0.8) * 1000))
    };

    const e1 = recalcElementMetrics({
      ...common,
      guid: `3D-CONN-${Date.now().toString(36)}-${idx++}`,
      ductType: dir === 'UP' ? 'ELBOW_90_UP' : 'ELBOW_90_DOWN',
      ifcType: 'IfcDuctFitting',
      name: `Propoj koleno 90° ${dir === 'UP' ? '↑' : '↓'} (${dimLabel})`,
      lengthMm: rMm,
      bendRadiusMm: rMm,
      x: pA.position.x + dirX * (R / 2),
      y: Math.max(0.25, pA.position.y + sign * (R / 2)),
      z: pA.position.z + dirZ * (R / 2),
      rotationY: rotHoriz
    });
    created.push(e1);

    const riser = recalcElementMetrics({
      ...common,
      guid: `3D-CONN-${Date.now().toString(36)}-${idx++}`,
      ductType: 'RISER',
      ifcType: 'IfcDuctSegment',
      name: `Propoj ${dir === 'UP' ? 'stoupačka ↑' : 'svod ↓'} (${dimLabel})`,
      lengthMm: Math.round(riseM * 1000),
      x: pA.position.x + dirX * R,
      y: Math.max(0.2, pA.position.y + sign * (R + riseM / 2)),
      z: pA.position.z + dirZ * R,
      rotationY: rotHoriz
    });
    created.push(riser);

    const e2 = recalcElementMetrics({
      ...common,
      guid: `3D-CONN-${Date.now().toString(36)}-${idx++}`,
      ductType: dir === 'UP' ? 'ELBOW_90_DOWN' : 'ELBOW_90_UP',
      ifcType: 'IfcDuctFitting',
      name: `Propoj výstupní koleno 90° (${dimLabel})`,
      lengthMm: rMm,
      bendRadiusMm: rMm,
      x: pA.position.x + dirX * (R + R / 2),
      y: Math.max(0.25, pB.position.y - sign * (R / 2)),
      z: pA.position.z + dirZ * (R + R / 2),
      rotationY: normAngleRad(rotHoriz + Math.PI)
    });
    created.push(e2);

    const startHorizX = pA.position.x + dirX * (2 * R);
    const startHorizZ = pA.position.z + dirZ * (2 * R);
    const remDist = Math.hypot(pB.position.x - startHorizX, pB.position.z - startHorizZ);
    if (remDist > 0.15) {
      created.push(recalcElementMetrics({
        ...common,
        guid: `3D-CONN-${Date.now().toString(36)}-${idx++}`,
        ductType: 'STRAIGHT',
        ifcType: 'IfcDuctSegment',
        name: `Propojovací úsek (${dimLabel})`,
        lengthMm: Math.round(remDist * 1000),
        x: (startHorizX + pB.position.x) / 2,
        y: pB.position.y,
        z: (startHorizZ + pB.position.z) / 2,
        rotationY: Math.atan2(-(pB.position.z - startHorizZ), pB.position.x - startHorizX)
      }));
    }
    return created;
  }

  // 2) Vodorovné propojení na stejné výšce (+ automatický přechod při rozdílném průřezu)
  if (horizDist < 0.1) return [];
  const needsTrans = !portsHaveSameSection(pA, pB);
  const transLenM = needsTrans && horizDist >= 0.55 ? 0.5 : 0;
  const runLenM = Math.max(0.15, horizDist - transLenM);

  if (runLenM > 0.12) {
    created.push(recalcElementMetrics({
      discipline: base.discipline || 'VZT',
      systemType: base.systemType || 'PRIVOD',
      ductType: 'STRAIGHT',
      ifcType: 'IfcDuctSegment',
      name: `Propojovací úsek (${dimLabel})`,
      shape: pA.shape,
      widthMm: pA.widthMm,
      heightMm: pA.heightMm,
      diameterMm: pA.diameterMm,
      lengthMm: Math.round(runLenM * 1000),
      x: pA.position.x + dirX * (runLenM / 2),
      y: (pA.position.y + pB.position.y) / 2,
      z: pA.position.z + dirZ * (runLenM / 2),
      rotationY: rotHoriz,
      ceilingHeightMm: base.ceilingHeightMm || 3400
    }));
  }

  if (transLenM > 0) {
    const toLabel = pB.shape === 'ROUND' ? `Ø${pB.diameterMm}` : `${pB.widthMm}×${pB.heightMm}`;
    created.push(recalcElementMetrics({
      discipline: base.discipline || 'VZT',
      systemType: base.systemType || 'PRIVOD',
      ductType: 'REDUCER',
      ifcType: 'IfcDuctFitting',
      name: `Přechod ${dimLabel} → ${toLabel}`,
      shape: pA.shape,
      widthMm: pA.widthMm,
      heightMm: pA.heightMm,
      diameterMm: pA.diameterMm,
      targetShape: pB.shape,
      targetWidthMm: pB.widthMm,
      targetHeightMm: pB.heightMm,
      targetDiameterMm: pB.diameterMm,
      lengthMm: Math.round(transLenM * 1000),
      x: pA.position.x + dirX * (runLenM + transLenM / 2),
      y: pB.position.y,
      z: pA.position.z + dirZ * (runLenM + transLenM / 2),
      rotationY: rotHoriz,
      ceilingHeightMm: base.ceilingHeightMm || 3400
    }));
  }

  return created;
}

export function buildAutoTransitionBetween(movingEl, snapInfo, nextIndex = 1) {
  if (!movingEl || !snapInfo?.targetPort || !snapInfo?.movingPort) return null;
  const tp = snapInfo.targetPort;
  const mp = snapInfo.movingPort;
  const transitionLenMm = 500;
  const halfLenM = transitionLenMm / 2000;

  const rotY = Math.atan2(-tp.normal.z, tp.normal.x);
  const cx = tp.position.x + tp.normal.x * halfLenM;
  const cy = tp.position.y;
  const cz = tp.position.z + tp.normal.z * halfLenM;

  const fromLabel = tp.shape === 'ROUND' ? `Ø${tp.diameterMm}` : `${tp.widthMm}×${tp.heightMm}`;
  const toLabel = mp.shape === 'ROUND' ? `Ø${mp.diameterMm}` : `${mp.widthMm}×${mp.heightMm}`;

  const reducer = recalcElementMetrics({
    guid: `3D-RED-${Date.now().toString(36)}-${nextIndex}`,
    discipline: movingEl.discipline || 'VZT',
    systemType: movingEl.systemType || 'PRIVOD',
    ductType: 'REDUCER',
    ifcType: 'IfcDuctFitting',
    name: `Přechod ${fromLabel} → ${toLabel}`,
    shape: tp.shape,
    widthMm: tp.widthMm,
    heightMm: tp.heightMm,
    diameterMm: tp.diameterMm,
    targetShape: mp.shape,
    targetWidthMm: mp.widthMm,
    targetHeightMm: mp.heightMm,
    targetDiameterMm: mp.diameterMm,
    lengthMm: transitionLenMm,
    x: Number(cx.toFixed(3)),
    y: Number(cy.toFixed(3)),
    z: Number(cz.toFixed(3)),
    rotationY: Number(rotY.toFixed(4)),
    ceilingHeightMm: movingEl.ceilingHeightMm || 3400,
    note: `Auto-přechod (${fromLabel} → ${toLabel})`
  });

  const shiftedPatch = {
    x: Number(((Number(movingEl.x) || 0) + tp.normal.x * (transitionLenMm / 1000)).toFixed(3)),
    z: Number(((Number(movingEl.z) || 0) + tp.normal.z * (transitionLenMm / 1000)).toFixed(3))
  };

  return { reducer, shiftedPatch };
}

export function computeHangerGeometry(el) {
  if (!el || String(el.discipline || '').toUpperCase() === 'STRUKTURA') return null;
  if (inferDuctType(el) === 'RISER') return null;
  const isRound = Boolean(el.isRound || el.shape === 'ROUND' || (!el.heightMm && el.diameterMm));
  const w = Math.max(0.05, Number(el.dimW) || (Number(el.widthMm || el.diameterMm) || 300) / 1000);
  const h = Math.max(0.05, Number(el.dimH) || (Number(el.heightMm || el.diameterMm) || 300) / 1000);
  const l = Math.max(0.15, Number(el.dimL) || (Number(el.lengthMm) || 1500) / 1000);
  const centerY = Number(el.y ?? el.pos?.[1]) || 2.5;
  const ukM = centerY - h / 2;
  const okM = centerY + h / 2;
  const ceilingM = Math.max(1.5, (Number(el.ceilingHeightMm) || 3400) / 1000);
  const rodLengthM = ceilingM - okM;
  const collisionCeiling = rodLengthM < 0.02;

  const pairCount = l >= 2.2 ? 2 : 1;
  const xOffsets = pairCount === 2 ? [-l * 0.32, l * 0.32] : [0];
  const zSide = isRound && w <= 0.32 ? [0] : [-(w / 2 + 0.045), w / 2 + 0.045];

  return {
    ukM: Number(ukM.toFixed(3)),
    okM: Number(okM.toFixed(3)),
    ceilingM: Number(ceilingM.toFixed(3)),
    rodLengthM: Number(Math.max(0, rodLengthM).toFixed(3)),
    collisionCeiling,
    xOffsets,
    zSide,
    trapezeWidthM: w + 0.14
  };
}
