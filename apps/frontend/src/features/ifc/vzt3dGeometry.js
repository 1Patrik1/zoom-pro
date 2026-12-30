import * as THREE from 'three';

class ArcCurve3D extends THREE.Curve {
  constructor(radius, angleRad) {
    super();
    this.radius = radius;
    this.angleRad = angleRad;
  }
  getPoint(t, optionalTarget = new THREE.Vector3()) {
    const a = t * this.angleRad;
    return optionalTarget.set(
      Math.cos(a) * this.radius,
      0,
      Math.sin(a) * this.radius
    );
  }
}

class VerticalArcCurve3D extends THREE.Curve {
  constructor(radius, angleRad) {
    super();
    this.radius = radius;
    this.angleRad = angleRad;
  }
  getPoint(t, optionalTarget = new THREE.Vector3()) {
    const a = t * this.angleRad;
    return optionalTarget.set(
      Math.sin(a) * this.radius,
      (1 - Math.cos(a)) * this.radius,
      0
    );
  }
}

/** Automatické rozpoznání typu tvarovky včetně svislých stoupaček a svislých kolen. */
export function inferDuctType(el = {}) {
  const explicit = String(el.ductType || '').toUpperCase().trim();
  if (explicit && explicit !== 'STRAIGHT') return explicit;
  if (String(el.orientation || '').toUpperCase() === 'VERTICAL') return 'RISER';

  const text = `${el.name || ''} ${el.label || ''} ${el.note || ''}`
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

  if (/(stoupack|svod|riser|steigleitung|fallleitung|svisl[ae] potrubi)/.test(text)) return 'RISER';
  if (/(koleno|oblouk|bogen|elbow)[^\n]*45[^\n]*(nahoru|up|stoup)/.test(text)) return 'ELBOW_45_UP';
  if (/(koleno|oblouk|bogen|elbow)[^\n]*45[^\n]*(dolu|down|svod)/.test(text)) return 'ELBOW_45_DOWN';
  if (/(koleno|oblouk|bogen|elbow)[^\n]*(nahoru|up|stoup)/.test(text)) return 'ELBOW_90_UP';
  if (/(koleno|oblouk|bogen|elbow)[^\n]*(dolu|down|svod)/.test(text)) return 'ELBOW_90_DOWN';
  if (/(koleno|oblouk|bogen|elbow)[^\n]*45|45\s*°/.test(text)) return 'ELBOW_45';
  if (/(koleno|oblouk|bogen|elbow)/.test(text)) return 'ELBOW_90';
  if (/(t-kus|t kus|t-stuck|odbock|abzweig)/.test(text)) return 'TEE';
  if (/(redukc|prechod|ubergang|transition)/.test(text)) return 'REDUCER';
  if (/(etazk|odskok|offset|versprung)/.test(text)) return 'OFFSET';
  if (/(klapk|bsk|bpk|rkl|vsr|damper|brandschutz)/.test(text)) return 'DAMPER';
  if (/(tlumic|silencer|schalld|\bsd\b)/.test(text)) return 'SILENCER';
  if (/(vyustk|anemostat|diffuser|auslass|mrizk|ventil)/.test(text)) return 'DIFFUSER';
  if (/(viko|zaslep|enddeckel|end_cap)/.test(text)) return 'END_CAP';
  return explicit || 'STRAIGHT';
}

function sampleProfilePoint(shape, w, h, d, t) {
  const u = ((t % 1) + 1) % 1;
  if (shape === 'ROUND') {
    const a = u * Math.PI * 2;
    const r = d / 2;
    return [Math.sin(a) * r, Math.cos(a) * r];
  }
  const hw = w / 2;
  const hh = h / 2;
  const seg = u * 4;
  if (seg < 1) return [-hh + seg * h, hw];
  if (seg < 2) return [hh, hw - (seg - 1) * w];
  if (seg < 3) return [hh - (seg - 2) * h, -hw];
  return [-hh, -hw + (seg - 3) * w];
}

function buildLoftedTransitionGeometry(inlet, outlet, lengthM, segments = 32) {
  const positions = [];
  const indices = [];
  const halfL = lengthM / 2;

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const [y1, z1] = sampleProfilePoint(inlet.shape, inlet.w, inlet.h, inlet.d, t);
    const [y2, z2] = sampleProfilePoint(outlet.shape, outlet.w, outlet.h, outlet.d, t);
    positions.push(-halfL, y1, z1);
    positions.push(halfL, y2, z2);
  }
  for (let i = 0; i < segments; i += 1) {
    const a = i * 2;
    indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildOffsetGeometry(shape, w, h, d, lengthM, offsetM, slices = 16, segs = 24) {
  const positions = [];
  const indices = [];
  const halfL = lengthM / 2;
  const ringStride = segs + 1;

  for (let s = 0; s <= slices; s += 1) {
    const u = s / slices;
    const x = -halfL + u * lengthM;
    const shiftY = (0.5 - 0.5 * Math.cos(Math.PI * u) - 0.5) * offsetM;
    for (let i = 0; i <= segs; i += 1) {
      const [py, pz] = sampleProfilePoint(shape, w, h, d, i / segs);
      positions.push(x, py + shiftY, pz);
    }
  }
  for (let s = 0; s < slices; s += 1) {
    for (let i = 0; i < segs; i += 1) {
      const a = s * ringStride + i;
      const b = (s + 1) * ringStride + i;
      const c = (s + 1) * ringStride + i + 1;
      const e = s * ringStride + i + 1;
      indices.push(a, b, c, a, c, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function addMeshWithEdges(parent, geo, mat, edgeMat, userData) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData = userData;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (edgeMat) {
    const edges = new THREE.EdgesGeometry(geo, 28);
    const line = new THREE.LineSegments(edges, edgeMat);
    line.userData = userData;
    mesh.add(line);
  }
  parent.add(mesh);
  return mesh;
}

function createFlange(shape, w, h, d, mat, edgeMat, userData) {
  const thick = 0.025;
  const lip = 0.032;
  let geo;
  if (shape === 'ROUND') {
    geo = new THREE.CylinderGeometry(d / 2 + lip * 0.7, d / 2 + lip * 0.7, thick, 20);
    geo.rotateZ(Math.PI / 2);
  } else {
    geo = new THREE.BoxGeometry(thick, h + lip * 2, w + lip * 2);
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData = userData;
  if (edgeMat) {
    const line = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 28), edgeMat);
    line.userData = userData;
    mesh.add(line);
  }
  return mesh;
}

export function buildVztElementGroup(el, { baseColor, isSelected = false, wireframe = false } = {}) {
  const group = new THREE.Group();
  group.userData = el;

  const isStructure = el.discipline === 'STRUKTURA';
  const ductType = isStructure ? 'STRAIGHT' : inferDuctType(el);
  const w = Math.max(0.05, Number(el.dimW) || (Number(el.widthMm || el.diameterMm) || 300) / 1000);
  const h = Math.max(0.05, Number(el.dimH) || (Number(el.heightMm || el.diameterMm) || 300) / 1000);
  const l = Math.max(0.1, Number(el.dimL) || (Number(el.lengthMm) || 1500) / 1000);
  const isRound = Boolean(el.isRound || el.shape === 'ROUND' || (!el.heightMm && el.diameterMm));
  const shape = isRound ? 'ROUND' : 'RECTANGULAR';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness: 0.35,
    metalness: 0.55,
    transparent: isStructure,
    opacity: isStructure ? 0.32 : 1,
    wireframe,
    side: ductType === 'REDUCER' || ductType === 'OFFSET' ? THREE.DoubleSide : THREE.FrontSide,
    emissive: isSelected ? 0xbe123c : 0x000000,
    emissiveIntensity: isSelected ? 0.55 : 0
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: isSelected ? 0xfda4af : 0x475569,
    roughness: 0.45,
    metalness: 0.7,
    wireframe,
    emissive: isSelected ? 0x9f1239 : 0x000000,
    emissiveIntensity: isSelected ? 0.4 : 0
  });

  const redLeverMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.3,
    metalness: 0.3,
    wireframe
  });

  const edgeMat = new THREE.LineBasicMaterial({
    color: isSelected ? 0xffffff : 0x1e293b
  });

  // 1) STAVEBNÍ STRUKTURA
  if (isStructure) {
    const geo = el.kind === 'column' && el.widthMm === el.lengthMm
      ? new THREE.CylinderGeometry(w / 2, w / 2, h, 20)
      : new THREE.BoxGeometry(l, h, w);
    addMeshWithEdges(group, geo, bodyMat, edgeMat, el);
    return group;
  }

  // 2) SVISLÁ STOUPAČKA / SVOD (osa podél Y — nahoru/dolů)
  if (ductType === 'RISER') {
    const geo = isRound
      ? new THREE.CylinderGeometry(w / 2, w / 2, l, 20)
      : new THREE.BoxGeometry(h, l, w);
    addMeshWithEdges(group, geo, bodyMat, edgeMat, el);

    const flBot = createFlange(shape, w, h, w, accentMat, edgeMat, el);
    flBot.rotation.z = Math.PI / 2;
    flBot.position.set(0, -l / 2 + 0.012, 0);

    const flTop = createFlange(shape, w, h, w, accentMat, edgeMat, el);
    flTop.rotation.z = Math.PI / 2;
    flTop.position.set(0, l / 2 - 0.012, 0);

    group.add(flBot, flTop);
    return group;
  }

  // 3) SVISLÁ KOLENA (90° / 45° NAHORU nebo DOLŮ v rovině XY)
  if (
    ductType === 'ELBOW_90_UP' ||
    ductType === 'ELBOW_90_DOWN' ||
    ductType === 'ELBOW_45_UP' ||
    ductType === 'ELBOW_45_DOWN'
  ) {
    const is45 = ductType.includes('45');
    const isDown = ductType.includes('DOWN');
    const angle = is45 ? Math.PI / 4 : Math.PI / 2;
    const bendDim = isRound ? w : h;
    const rawR = el.bendRadiusMm ? Number(el.bendRadiusMm) / 1000 : Math.max(bendDim * 0.9, 0.15);
    const R = Math.max(bendDim * 0.62, rawR);

    const midX = (Math.sin(angle) * R) / 2;
    const midY = ((1 - Math.cos(angle)) * R) / 2;

    const outer = new THREE.Group();
    outer.userData = el;
    const sub = new THREE.Group();
    sub.userData = el;

    if (isRound) {
      const curve = new VerticalArcCurve3D(R, angle);
      const tubeGeo = new THREE.TubeGeometry(curve, 22, w / 2, 18, false);
      addMeshWithEdges(sub, tubeGeo, bodyMat, edgeMat, el);
    } else {
      const rIn = Math.max(0.04, R - h / 2);
      const rOut = R + h / 2;
      const startA = -Math.PI / 2;
      const endA = startA + angle;

      const arcShape = new THREE.Shape();
      arcShape.moveTo(Math.cos(startA) * rOut, R + Math.sin(startA) * rOut);
      arcShape.absarc(0, R, rOut, startA, endA, false);
      arcShape.lineTo(Math.cos(endA) * rIn, R + Math.sin(endA) * rIn);
      arcShape.absarc(0, R, rIn, endA, startA, true);
      arcShape.closePath();

      const extGeo = new THREE.ExtrudeGeometry(arcShape, {
        depth: w,
        bevelEnabled: false,
        curveSegments: 22
      });
      extGeo.translate(0, 0, -w / 2);
      addMeshWithEdges(sub, extGeo, bodyMat, edgeMat, el);
    }

    const f1 = createFlange(shape, w, h, w, accentMat, edgeMat, el);
    f1.position.set(0, 0, 0);
    sub.add(f1);

    const f2 = createFlange(shape, w, h, w, accentMat, edgeMat, el);
    f2.position.set(Math.sin(angle) * R, (1 - Math.cos(angle)) * R, 0);
    f2.rotation.z = angle;
    sub.add(f2);

    sub.position.set(-midX, -midY, 0);
    outer.add(sub);
    if (isDown) outer.rotation.x = Math.PI;
    group.add(outer);
    return group;
  }

  // 4) VODOROVNÉ KOLENO / OBLOUK 90° NEBO 45°
  if (ductType === 'ELBOW_90' || ductType === 'ELBOW_45') {
    const angle = ductType === 'ELBOW_45' ? Math.PI / 4 : Math.PI / 2;
    const rawR = el.bendRadiusMm ? Number(el.bendRadiusMm) / 1000 : Math.max(w * 0.9, 0.15);
    const R = Math.max(w * 0.62, rawR);
    const sub = new THREE.Group();
    sub.userData = el;

    if (isRound) {
      const curve = new ArcCurve3D(R, angle);
      const tubeGeo = new THREE.TubeGeometry(curve, 22, w / 2, 18, false);
      addMeshWithEdges(sub, tubeGeo, bodyMat, edgeMat, el);
    } else {
      const rIn = Math.max(0.04, R - w / 2);
      const rOut = R + w / 2;
      const arcShape = new THREE.Shape();
      arcShape.moveTo(rOut, 0);
      arcShape.absarc(0, 0, rOut, 0, angle, false);
      arcShape.lineTo(rIn * Math.cos(angle), rIn * Math.sin(angle));
      arcShape.absarc(0, 0, rIn, angle, 0, true);
      arcShape.closePath();

      const extGeo = new THREE.ExtrudeGeometry(arcShape, {
        depth: h,
        bevelEnabled: false,
        curveSegments: 22
      });
      extGeo.translate(0, 0, -h / 2);
      extGeo.rotateX(Math.PI / 2);
      addMeshWithEdges(sub, extGeo, bodyMat, edgeMat, el);
    }

    const f1 = createFlange(shape, w, h, w, accentMat, edgeMat, el);
    f1.position.set(R, 0, 0);
    f1.rotation.y = Math.PI / 2;
    sub.add(f1);

    const f2 = createFlange(shape, w, h, w, accentMat, edgeMat, el);
    f2.position.set(Math.cos(angle) * R, 0, Math.sin(angle) * R);
    f2.rotation.y = Math.PI / 2 - angle;
    sub.add(f2);

    const bbox = new THREE.Box3().setFromObject(sub);
    const center = bbox.getCenter(new THREE.Vector3());
    sub.position.sub(center);
    group.add(sub);
    return group;
  }

  // 5) T-KUS / ODBOČKA
  if (ductType === 'TEE') {
    const branchIsRound = el.branchShape ? String(el.branchShape).toUpperCase() === 'ROUND' : isRound;
    const bw = Math.max(0.05, (Number(el.branchWidthMm || el.branchDiameterMm) || (w * 1000)) / 1000);
    const bh = Math.max(0.05, (Number(el.branchHeightMm || el.branchDiameterMm) || (h * 1000)) / 1000);
    const runL = Math.max(l, bw + 0.2, w * 1.4);
    const branchLen = Math.max(el.branchOffsetMm ? Number(el.branchOffsetMm) / 1000 : 0, w / 2 + 0.16);

    const runGeo = isRound
      ? new THREE.CylinderGeometry(w / 2, w / 2, runL, 20)
      : new THREE.BoxGeometry(runL, h, w);
    if (isRound) runGeo.rotateZ(Math.PI / 2);
    addMeshWithEdges(group, runGeo, bodyMat, edgeMat, el);

    const branchGeo = branchIsRound
      ? new THREE.CylinderGeometry(bw / 2, bw / 2, branchLen, 18)
      : new THREE.BoxGeometry(bw, bh, branchLen);
    if (branchIsRound) branchGeo.rotateX(Math.PI / 2);
    const branchMesh = addMeshWithEdges(group, branchGeo, bodyMat, edgeMat, el);
    branchMesh.position.set(0, 0, branchLen / 2);

    const flLeft = createFlange(shape, w, h, w, accentMat, edgeMat, el);
    flLeft.position.set(-runL / 2, 0, 0);
    const flRight = createFlange(shape, w, h, w, accentMat, edgeMat, el);
    flRight.position.set(runL / 2, 0, 0);
    const flBranch = createFlange(branchIsRound ? 'ROUND' : 'RECTANGULAR', bw, bh, bw, accentMat, edgeMat, el);
    flBranch.rotation.y = Math.PI / 2;
    flBranch.position.set(0, 0, branchLen);
    group.add(flLeft, flRight, flBranch);
    return group;
  }

  // 6) REDUKCE / PŘECHOD
  if (ductType === 'REDUCER') {
    const outShape = el.targetShape
      ? String(el.targetShape).toUpperCase()
      : (el.targetDiameterMm ? 'ROUND' : shape);
    const outW = outShape === 'ROUND'
      ? Math.max(0.05, (Number(el.targetDiameterMm) || w * 750) / 1000)
      : Math.max(0.05, (Number(el.targetWidthMm) || w * 750) / 1000);
    const outH = outShape === 'ROUND'
      ? outW
      : Math.max(0.05, (Number(el.targetHeightMm) || h * 750) / 1000);
    const redL = Math.max(0.25, Math.min(1.2, l));

    const loftGeo = buildLoftedTransitionGeometry(
      { shape, w, h, d: w },
      { shape: outShape, w: outW, h: outH, d: outW },
      redL,
      32
    );
    addMeshWithEdges(group, loftGeo, bodyMat, edgeMat, el);

    const fIn = createFlange(shape, w, h, w, accentMat, edgeMat, el);
    fIn.position.set(-redL / 2, 0, 0);
    const fOut = createFlange(outShape, outW, outH, outW, accentMat, edgeMat, el);
    fOut.position.set(redL / 2, 0, 0);
    group.add(fIn, fOut);
    return group;
  }

  // 7) ETÁŽKA / ODSKOK
  if (ductType === 'OFFSET') {
    const offL = Math.max(0.5, l);
    const shift = Math.max(0.18, Math.min(0.6, h * 0.9));
    const offGeo = buildOffsetGeometry(shape, w, h, w, offL, shift);
    addMeshWithEdges(group, offGeo, bodyMat, edgeMat, el);

    const f1 = createFlange(shape, w, h, w, accentMat, edgeMat, el);
    f1.position.set(-offL / 2, -shift / 2, 0);
    const f2 = createFlange(shape, w, h, w, accentMat, edgeMat, el);
    f2.position.set(offL / 2, shift / 2, 0);
    group.add(f1, f2);
    return group;
  }

  // 8) KLAPKA (BSK / RKL)
  if (ductType === 'DAMPER') {
    const bodyL = Math.max(0.18, Math.min(0.45, l));
    const housingGeo = isRound
      ? new THREE.CylinderGeometry(w / 2, w / 2, bodyL, 20)
      : new THREE.BoxGeometry(bodyL, h, w);
    if (isRound) housingGeo.rotateZ(Math.PI / 2);
    addMeshWithEdges(group, housingGeo, bodyMat, edgeMat, el);

    const f1 = createFlange(shape, w, h, w, accentMat, edgeMat, el);
    f1.position.set(-bodyL / 2, 0, 0);
    const f2 = createFlange(shape, w, h, w, accentMat, edgeMat, el);
    f2.position.set(bodyL / 2, 0, 0);
    group.add(f1, f2);

    const act = addMeshWithEdges(group, new THREE.BoxGeometry(0.14, 0.14, 0.1), accentMat, edgeMat, el);
    act.position.set(0, 0, w / 2 + 0.06);

    const lever = addMeshWithEdges(group, new THREE.BoxGeometry(0.03, Math.max(0.14, h * 0.45), 0.03), redLeverMat, null, el);
    lever.position.set(0, 0.05, w / 2 + 0.12);
    lever.rotation.x = 0.35;
    return group;
  }

  // 9) TLUMIČ HLUKU (SD)
  if (ductType === 'SILENCER') {
    const silL = Math.max(0.5, l);
    const jacketPad = 0.08;
    const jacketGeo = isRound
      ? new THREE.CylinderGeometry(w / 2 + jacketPad / 2, w / 2 + jacketPad / 2, silL * 0.82, 20)
      : new THREE.BoxGeometry(silL * 0.82, h + jacketPad, w + jacketPad);
    if (isRound) jacketGeo.rotateZ(Math.PI / 2);
    addMeshWithEdges(group, jacketGeo, bodyMat, edgeMat, el);

    const neckGeo = isRound
      ? new THREE.CylinderGeometry(w / 2, w / 2, silL, 18)
      : new THREE.BoxGeometry(silL, h, w);
    if (isRound) neckGeo.rotateZ(Math.PI / 2);
    addMeshWithEdges(group, neckGeo, accentMat, edgeMat, el);
    return group;
  }

  // 10) VÝUSTKA / ANEMOSTAT
  if (ductType === 'DIFFUSER') {
    const neckH = Math.max(0.12, Math.min(0.28, w * 0.8));
    if (isRound) {
      const spMesh = addMeshWithEdges(group, new THREE.CylinderGeometry(w / 2, w / 2, neckH, 18), accentMat, edgeMat, el);
      spMesh.position.set(0, neckH / 2, 0);
      const cMesh = addMeshWithEdges(group, new THREE.CylinderGeometry(w / 2, w * 0.78, 0.07, 24), bodyMat, edgeMat, el);
      cMesh.position.set(0, -0.02, 0);
      const dMesh = addMeshWithEdges(group, new THREE.CylinderGeometry(w * 0.42, w * 0.48, 0.025, 20), accentMat, edgeMat, el);
      dMesh.position.set(0, -0.065, 0);
    } else {
      const pMesh = addMeshWithEdges(group, new THREE.BoxGeometry(w * 0.82, neckH, h * 0.82), accentMat, edgeMat, el);
      pMesh.position.set(0, neckH / 2, 0);
      const fMesh = addMeshWithEdges(group, new THREE.BoxGeometry(w + 0.06, 0.045, h + 0.06), bodyMat, edgeMat, el);
      fMesh.position.set(0, -0.02, 0);
      const iMesh = addMeshWithEdges(group, new THREE.BoxGeometry(w * 0.55, 0.02, h * 0.55), accentMat, edgeMat, el);
      iMesh.position.set(0, -0.05, 0);
    }
    return group;
  }

  // 11) KONCOVÉ VÍKO
  if (ductType === 'END_CAP') {
    const capL = 0.14;
    const capGeo = isRound
      ? new THREE.CylinderGeometry(w / 2, w / 2, capL, 20)
      : new THREE.BoxGeometry(capL, h, w);
    if (isRound) capGeo.rotateZ(Math.PI / 2);
    addMeshWithEdges(group, capGeo, bodyMat, edgeMat, el);
    const fl = createFlange(shape, w, h, w, accentMat, edgeMat, el);
    fl.position.set(-capL / 2, 0, 0);
    group.add(fl);
    return group;
  }

  // 12) ROVNÉ POTRUBÍ
  const geo = isRound
    ? new THREE.CylinderGeometry(w / 2, w / 2, l, 20)
    : new THREE.BoxGeometry(l, h, w);
  if (isRound) geo.rotateZ(Math.PI / 2);
  addMeshWithEdges(group, geo, bodyMat, edgeMat, el);

  const flStart = createFlange(shape, w, h, w, accentMat, edgeMat, el);
  flStart.position.set(-l / 2 + 0.012, 0, 0);
  const flEnd = createFlange(shape, w, h, w, accentMat, edgeMat, el);
  flEnd.position.set(l / 2 - 0.012, 0, 0);
  group.add(flStart, flEnd);
  return group;
}
