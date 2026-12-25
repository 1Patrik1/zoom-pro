const MAX_ITEMS = 2000;

function validateItemList(list, label, issues) {
  if (!Array.isArray(list)) {
    issues.push(`Pole ${label} musí být seznam.`);
    return;
  }
  if (list.length > MAX_ITEMS) {
    issues.push(`Pole ${label} může obsahovat nejvýše ${MAX_ITEMS} položek.`);
    return;
  }
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object') {
      issues.push(`Položka ${label}[${i}] musí být objekt.`);
      break;
    }
    for (const axis of ['x', 'y', 'z']) {
      const v = Number(item[axis]);
      if (item[axis] !== undefined && (!Number.isFinite(v) || Math.abs(v) > 10000)) {
        issues.push(`Položka ${label}[${i}].${axis} musí být konečné číslo v rozsahu ±10 000 m.`);
        return;
      }
    }
    for (const dim of ['widthMm', 'heightMm', 'diameterMm', 'lengthMm']) {
      if (item[dim] !== undefined && item[dim] !== null) {
        const v = Number(item[dim]);
        if (!Number.isFinite(v) || v < 0 || v > 100000) {
          issues.push(`Položka ${label}[${i}].${dim} musí být v rozsahu 0..100 000 mm.`);
          return;
        }
      }
    }
  }
}

export function validateStructureCollisionCheck(body = {}) {
  const issues = [];
  validateItemList(body.elements, 'elements', issues);
  validateItemList(body.structure, 'structure', issues);
  return issues;
}
