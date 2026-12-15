const profileLabel = (shape, dia, a, b) => shape === 'round' ? `Ø${dia}` : `${a}×${b}`;

export function aggregateRouteBom(segments) {
  const aggregate = new Map();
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
    const key = `${type}/${name}/${spec}`;
    if (!aggregate.has(key)) aggregate.set(key, { name, spec, qty: 0, unit: type === 'straight' ? 'm' : 'ks' });
    aggregate.get(key).qty += type === 'straight' ? Math.max(0, Number(length) || 0) / 1000 : 1;
  }
  return [...aggregate.values()];
}
