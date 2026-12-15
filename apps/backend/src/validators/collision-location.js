export function validateCollisionLocation(body = {}) {
  const issues = [];
  if (typeof body.collisionId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.collisionId)) {
    issues.push('Neplatné ID kolize.');
  }
  const coords = body.coordinates3d;
  if (coords === null) return issues;
  if (!coords || !['x', 'y', 'z'].every(axis => Number.isFinite(coords[axis]) && Math.abs(coords[axis]) <= 10000)) {
    issues.push('Zadejte číselné souřadnice X, Y a Z v metrech v rozsahu ±10 000 m.');
  }
  for (const key of ['floor', 'gridAxis']) {
    if (coords?.[key] !== undefined && (typeof coords[key] !== 'string' || coords[key].length > 100)) {
      issues.push(`Položka ${key} musí být text do 100 znaků.`);
    }
  }
  return issues;
}
