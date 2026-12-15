import * as THREE from 'three';
import DxfParser from 'dxf-parser';

const point3 = (point) => new THREE.Vector3(Number(point?.x) || 0, Number(point?.y) || 0, Number(point?.z) || 0);

function addDxfPath(target, points, closed = false) {
  if (points.length < 2) return;
  const vertices = [];
  for (let index = 1; index < points.length; index += 1) vertices.push(...points[index - 1], ...points[index]);
  if (closed && points.length > 2) vertices.push(...points.at(-1), ...points[0]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  target.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0x1d4ed8 })));
}

export function parseDxf(text) {
  const doc = new DxfParser().parseSync(text);
  const root = new THREE.Group();
  let unsupported = 0;

  for (const entity of doc.entities || []) {
    const type = String(entity.type || '').toUpperCase();
    if (type === 'LINE') {
      addDxfPath(root, [point3(entity.start).toArray(), point3(entity.end).toArray()]);
    } else if (type === 'LWPOLYLINE' || type === 'POLYLINE') {
      addDxfPath(root, (entity.vertices || []).map((point) => point3(point).toArray()), Boolean(entity.closed || entity.shape));
    } else if (type === 'CIRCLE' || type === 'ARC') {
      const center = point3(entity.center);
      const start = type === 'ARC' ? THREE.MathUtils.degToRad(Number(entity.startAngle) || 0) : 0;
      let end = type === 'ARC' ? THREE.MathUtils.degToRad(Number(entity.endAngle) || 360) : Math.PI * 2;
      if (type === 'ARC' && end <= start) end += Math.PI * 2;
      const count = Math.max(12, Math.ceil((end - start) / (Math.PI / 36)));
      const path = [];
      for (let index = 0; index <= count; index += 1) {
        const angle = start + ((end - start) * index) / count;
        path.push([center.x + Math.cos(angle) * entity.radius, center.y + Math.sin(angle) * entity.radius, center.z]);
      }
      addDxfPath(root, path);
    } else if (type === 'POINT') {
      root.add(new THREE.Points(
        new THREE.BufferGeometry().setFromPoints([point3(entity.position)]),
        new THREE.PointsMaterial({ color: 0xdc2626, size: 0.03 })
      ));
    } else {
      unsupported += 1;
    }
  }

  if (!root.children.length) throw new Error('DXF neobsahuje podporované entity LINE, POLYLINE, CIRCLE ani ARC.');
  return { object: root, kind: 'DXF 2D', warning: unsupported ? `Přeskočeno ${unsupported} nepodporovaných DXF entit.` : '' };
}
