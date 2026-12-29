const DISCIPLINE_DENSITY = {
  VZT: 7.8,
  VODA: 5.0,
  TOPENI: 6.2,
  ELEKTRO: 5.6
};

export function recalcElementMetrics(el) {
  const shape = String(el.shape || 'RECTANGULAR').toUpperCase();
  const isRound = shape === 'ROUND';
  const widthMm = isRound ? undefined : Math.max(50, Math.round(Number(el.widthMm) || 500));
  const heightMm = isRound ? undefined : Math.max(50, Math.round(Number(el.heightMm) || 300));
  const diameterMm = isRound ? Math.max(50, Math.round(Number(el.diameterMm) || 250)) : undefined;
  const lengthMm = Math.max(100, Math.round(Number(el.lengthMm) || 1500));
  const lenM = lengthMm / 1000;
  const density = DISCIPLINE_DENSITY[String(el.discipline || 'VZT').toUpperCase()] || 7.8;

  const surf = isRound
    ? Math.PI * (diameterMm / 1000) * lenM
    : 2 * ((widthMm + heightMm) / 1000) * lenM;

  const hMm = isRound ? diameterMm : heightMm;
  const y = Number.isFinite(Number(el.y)) ? Number(el.y) : 2.8;
  const osaMm = Math.round(y * 1000);
  const ukMm = Math.round(osaMm - hMm / 2);
  const okMm = Math.round(osaMm + hMm / 2);
  const ceilingHeightMm = Math.max(1500, Number(el.ceilingHeightMm) || 3400);
  const hangerLengthMm = Math.max(0, ceilingHeightMm - okMm);

  return {
    ...el,
    shape: isRound ? 'ROUND' : 'RECTANGULAR',
    widthMm,
    heightMm,
    diameterMm,
    lengthMm,
    y: Number(y.toFixed(3)),
    x: Number((Number(el.x) || 0).toFixed(3)),
    z: Number((Number(el.z) || 0).toFixed(3)),
    rotationY: Number((Number(el.rotationY) || 0).toFixed(4)),
    ukMm,
    osaMm,
    okMm,
    ceilingHeightMm,
    hangerLengthMm,
    surfaceAreaM2: Math.round(surf * 100) / 100,
    weightKg: Math.round(surf * density * 10) / 10
  };
}

export function applyElementPatch(el, patch = {}) {
  const merged = { ...el, ...patch };
  // Pokud uživatel změnil UK výšku v mm, přepočti středovou osu y
  if (patch.ukMm !== undefined && patch.y === undefined) {
    const isRound = String(merged.shape || 'RECTANGULAR').toUpperCase() === 'ROUND';
    const hMm = isRound ? (Number(merged.diameterMm) || 250) : (Number(merged.heightMm) || 300);
    merged.y = (Number(patch.ukMm) + hMm / 2) / 1000;
  }
  return recalcElementMetrics(merged);
}

/**
 * Vytvoří navazující díl trasy připojený přesně na konec vybraného prvku podle jeho směru rotationY.
 */
export function buildConnectedElement(source, kind = 'STRAIGHT', nextIndex = 1) {
  const base = recalcElementMetrics(source);
  const rot = Number(base.rotationY) || 0;
  // V Three.js lokální osa +X otočená o rotationY míří do směru (cos(rot), -sin(rot)) v rovině XZ
  const dirX = Math.cos(rot);
  const dirZ = -Math.sin(rot);

  const newLenMm = kind === 'STRAIGHT'
    ? (base.lengthMm || 2000)
    : kind === 'REDUCER'
      ? 500
      : kind === 'ELBOW_90'
        ? Math.max(400, (base.widthMm || base.diameterMm || 300))
        : 600;

  const offsetM = (base.lengthMm / 2 + newLenMm / 2) / 1000;
  const nx = base.x + dirX * offsetM;
  const nz = base.z + dirZ * offsetM;
  const nextRot = kind === 'ELBOW_90' ? rot + Math.PI / 2 : rot;

  const kindLabel = kind === 'ELBOW_90'
    ? 'Koleno 90°'
    : kind === 'REDUCER'
      ? 'Redukce'
      : kind === 'TEE'
        ? 'T-kus'
        : 'Navazující trasa';

  return recalcElementMetrics({
    ...base,
    guid: `3D-ADD-${Date.now().toString(36)}-${nextIndex}`,
    zoneId: null,
    ductType: kind,
    name: `${kindLabel} #${nextIndex} (${base.shape === 'ROUND' ? `Ø${base.diameterMm}` : `${base.widthMm}×${base.heightMm}`})`,
    lengthMm: newLenMm,
    x: nx,
    y: base.y,
    z: nz,
    rotationY: nextRot
  });
}

export function buildDuplicatedElement(source, nextIndex = 1) {
  const base = recalcElementMetrics(source);
  return recalcElementMetrics({
    ...base,
    guid: `3D-DUP-${Date.now().toString(36)}-${nextIndex}`,
    zoneId: null,
    name: `${base.name || 'Prvek'} (kopie #${nextIndex})`,
    x: base.x + 0.6,
    z: base.z + 0.6
  });
}
