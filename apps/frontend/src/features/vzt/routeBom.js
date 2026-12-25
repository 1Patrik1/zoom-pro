import { estimateFasteners } from '../../../../../packages/engineering-core/src/index.js';

const profileLabel = (shape, dia, a, b) => shape === 'round' ? `Ø${dia}` : `${a}×${b}`;

function segmentPerimeterM({ shape, dia, a, b }) {
  if (shape === 'round') {
    const d = Math.max(0, Number(dia) || 0);
    return (Math.PI * d) / 1000;
  }
  const w = Math.max(0, Number(a) || 0);
  const h = Math.max(0, Number(b) || 0);
  return (2 * (w + h)) / 1000;
}

function segmentShellLengthM(segment) {
  if (segment.type === 'straight') return Math.max(0.1, (Number(segment.length) || 0) / 1000);
  if (segment.type === 'elbow') {
    const r = Math.max(0, Number(segment.radius) || 200);
    const ang = (Math.max(15, Number(segment.angle) || 90) * Math.PI) / 180;
    return Math.max(0.2, (r * ang) / 1000);
  }
  if (segment.type === 'branch') return Math.max(0.25, (Number(segment.length) || 400) / 1000);
  return 0.25;
}

export function aggregateRouteBom(segments, { includeFasteners = false } = {}) {
  const aggregate = new Map();
  let countedSegments = 0;
  let totalPerimeterM = 0;
  let totalShellLenM = 0;
  let roundCount = 0;
  let estimatedScrews = 0;
  let estimatedTapeM = 0;
  let estimatedRivets = 0;
  let estimatedSealantKg = 0;

  for (const segment of segments || []) {
    const { type, shape, dia, a, b, angle, radius, length, branchLength, branchDia, branchA, branchB, kind } = segment;
    const profile = profileLabel(shape, dia, a, b);
    let spec = profile;
    let name;
    if (type === 'straight') name = `${shape === 'round' ? 'Spiro' : 'Kanál'} ${profile}`;
    else if (type === 'turn') name = `Značka směru ${profile} 90°`;
    else if (type === 'elbow') {
      name = `${shape === 'round' ? 'Koleno' : 'Oblouk'} ${profile} ${angle}°`;
      spec += ` / R osy ${radius} mm`;
    } else if (type === 'branch') {
      name = `${kind === 'cross' ? 'Kříž' : kind === 'wye' ? 'Y-odbočka' : 'T-kus'} ${angle}°`;
      spec += ` / ${kind === 'cross' ? '2× ' : ''}větev ${profileLabel(shape, branchDia, branchA, branchB)} / L ${length} mm / vývod ${branchLength} mm od osy`;
    } else continue;

    countedSegments += 1;
    const key = `${type}/${name}/${spec}`;
    if (!aggregate.has(key)) aggregate.set(key, { name, spec, qty: 0, unit: type === 'straight' ? 'm' : 'ks' });
    aggregate.get(key).qty += type === 'straight' ? Math.max(0, Number(length) || 0) / 1000 : 1;

    if (includeFasteners) {
      const perM = segmentPerimeterM(segment);
      const lenM = segmentShellLengthM(segment);
      totalPerimeterM += perM;
      totalShellLenM += lenM;
      if (shape === 'round') roundCount += 1;
      const est = estimateFasteners(perM, lenM, {
        shape: shape === 'round' ? 'round' : 'rect',
        componentKind: type === 'straight' ? 'straight' : 'fitting',
      });
      estimatedScrews += est.estimatedScrews;
      estimatedTapeM += est.estimatedTapeM;
      estimatedRivets += est.estimatedRivets;
      estimatedSealantKg += est.estimatedSealantKg;
    }
  }

  const rows = [...aggregate.values()];

  if (includeFasteners && countedSegments > 0) {
    // Každý segment končí přírubovým spojem (+ vstupní spoj) => počet spojů = počet segmentů + 1
    const jointCount = countedSegments + 1;
    const avgPerimeterM = totalPerimeterM / countedSegments;
    const dominantShape = roundCount >= countedSegments / 2 ? 'round' : 'rect';
    const endJointEst = estimateFasteners(avgPerimeterM, totalShellLenM / countedSegments, {
      shape: dominantShape,
      componentKind: 'straight',
    });
    const totalScrews = estimatedScrews + endJointEst.estimatedScrews;
    const totalRivets = estimatedRivets + endJointEst.estimatedRivets;
    const gasketM = Number((estimatedTapeM + avgPerimeterM).toFixed(2));
    const sealantKg = Number((estimatedSealantKg + endJointEst.estimatedSealantKg).toFixed(2));

    rows.push(
      {
        name: 'Šroubová sada pro přírubové spoje',
        spec: `${jointCount} spojů · ~${totalScrews} šroubů / ${totalRivets} nýtů`,
        qty: jointCount,
        unit: 'sada',
        kind: 'fastener',
      },
      {
        name: 'Těsnění přírubových spojů (páska)',
        spec: `${jointCount} spojů · prům. obvod ${Math.round(avgPerimeterM * 1000)} mm`,
        qty: gasketM,
        unit: 'm',
        kind: 'fastener',
      },
      {
        name: 'Těsnicí tmel VZT',
        spec: 'Těsnění spojů a švů (engineering-core)',
        qty: sealantKg,
        unit: 'kg',
        kind: 'fastener',
      }
    );
  }

  return rows;
}
