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
 * Vrátí přesné světové souřadnice, normály a průřezy připojovacích portů (přírub) daného 3D prvku.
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

  if (ductType === 'ELBOW_90' || ductType === 'ELBOW_45') {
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
 * Najde nejbližší volný port jiného prvku pro magnetické přicvaknutí (Port-to-Port Snapping).
 */
export function findNearestSnapTarget(movingEl, allElements = [], { maxDistanceM = 0.75 } = {}) {
  if (!movingEl) return null;
  const movingPorts = getElementPorts(movingEl).filter((p) => Math.abs(p.localNormal.y) < 0.5);
  if (!movingPorts.length) return null;

  let best = null;
  let bestDist = maxDistanceM;

  for (const other of allElements) {
    if (!other || other.guid === movingEl.guid || String(other.discipline || '').toUpperCase() === 'STRUKTURA') continue;
    const otherPorts = getElementPorts(other).filter((p) => Math.abs(p.normal.y) < 0.5);

    for (const mp of movingPorts) {
      for (const tp of otherPorts) {
        const dist = Math.hypot(
          mp.position.x - tp.position.x,
          (mp.position.y - tp.position.y) * 0.5,
          mp.position.z - tp.position.z
        );
        if (dist < bestDist) {
          bestDist = dist;
          const alphaTarget = Math.atan2(tp.normal.z, -tp.normal.x);
          const alphaMoving = Math.atan2(-mp.localNormal.z, mp.localNormal.x);
          const snappedRotY = normAngleRad(alphaTarget - alphaMoving);
          const rotLocalPos = rotateY(mp.localPos.x, mp.localPos.y, mp.localPos.z, snappedRotY);

          const snappedX = Number((tp.position.x - rotLocalPos.x).toFixed(3));
          const snappedY = Number((tp.position.y - rotLocalPos.y).toFixed(3));
          const snappedZ = Number((tp.position.z - rotLocalPos.z).toFixed(3));

          best = {
            distanceM: Number(dist.toFixed(3)),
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
 * Vloží přesný přechod / redukci mezi dva nesourodé porty (a posune navazující prvek o délku přechodu).
 */
export function buildAutoTransitionBetween(movingEl, snapInfo, nextIndex = 1) {
  if (!movingEl || !snapInfo?.targetPort || !snapInfo?.movingPort) return null;
  const tp = snapInfo.targetPort;
  const mp = snapInfo.movingPort;
  const transitionLenMm = 500;
  const halfLenM = transitionLenMm / 2000;

  // Osa přechodu vede po normále cílového portu (od tp směrem ven)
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

  // Posunout původní prvek přesně za konec nově vloženého přechodu
  const shiftedPatch = {
    x: Number(((Number(movingEl.x) || 0) + tp.normal.x * (transitionLenMm / 1000)).toFixed(3)),
    z: Number(((Number(movingEl.z) || 0) + tp.normal.z * (transitionLenMm / 1000)).toFixed(3))
  };

  return { reducer, shiftedPatch };
}

/**
 * Geometrie 3D závěsů (závitové tyče od OK ke stropu + kolize se stropem).
 */
export function computeHangerGeometry(el) {
  if (!el || String(el.discipline || '').toUpperCase() === 'STRUKTURA') return null;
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
