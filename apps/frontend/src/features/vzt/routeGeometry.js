import * as THREE from 'three';

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const DIRECTIONS = new Set(['left', 'right', 'up', 'down']);
const BRANCH_KINDS = new Set(['tee', 'wye', 'cross']);

function number(value, name, positive = true) {
  const parsed = typeof value === 'number' || (typeof value === 'string' && value.trim())
    ? Number(value) : NaN;
  if (!Number.isFinite(parsed) || (positive && parsed <= 0)) {
    throw new RangeError(`${name} must be a finite${positive ? ' positive' : ''} number`);
  }
  return parsed;
}

function section(segment, side = false) {
  if (segment.shape === 'round') {
    const key = side ? 'branchDia' : 'dia';
    const radius = number(segment[key], key) / 2000;
    return { round: true, halfA: radius, halfB: radius };
  }
  if (segment.shape !== 'rect') throw new RangeError('shape must be round or rect');
  const a = side ? 'branchA' : 'a';
  const b = side ? 'branchB' : 'b';
  return { round: false, halfA: number(segment[a], a) / 2000, halfB: number(segment[b], b) / 2000 };
}

function frame(position, direction, up) {
  const right = new THREE.Vector3().crossVectors(direction, up).normalize();
  return { position, direction, right, up: new THREE.Vector3().crossVectors(right, direction).normalize() };
}

function advance(from, length) {
  return { ...from, position: from.position.clone().addScaledVector(from.direction, length) };
}

function bendSide(from, dir) {
  if (!DIRECTIONS.has(dir)) throw new RangeError('dir must be left, right, up or down');
  if (dir === 'up') return from.up.clone();
  if (dir === 'down') return from.up.clone().negate();
  return from.right.clone().multiplyScalar(dir === 'right' ? 1 : -1);
}

function bendFrame(from, position, toward, angle) {
  const axis = new THREE.Vector3().crossVectors(from.direction, toward).normalize();
  return frame(position, from.direction.clone().applyAxisAngle(axis, angle).normalize(),
    from.up.clone().applyAxisAngle(axis, angle));
}

function legacyTurn(from, dir) {
  const direction = from.direction.clone();
  if (dir === 'up') direction.set(0, 1, 0);
  else if (dir === 'down') direction.set(0, -1, 0);
  else {
    // Match the old world-Y rotation, including left/right doing nothing while vertical.
    direction.applyAxisAngle(WORLD_UP, dir === 'left' ? Math.PI / 2 : -Math.PI / 2);
    // Legacy cursors were cardinal. Do not snap a new, oblique cursor to a non-unit vector.
    if (Number.isInteger(from.direction.x) && Number.isInteger(from.direction.y) && Number.isInteger(from.direction.z)) {
      direction.set(Math.round(direction.x), Math.round(direction.y), Math.round(direction.z));
    } else direction.normalize();
  }
  const up = from.up.clone();
  if (from.direction.dot(direction) < -1 + 1e-12) up.negate();
  else up.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(from.direction, direction));
  return frame(from.position, direction, up);
}

function legacyMarker(at, profile) {
  const geometry = profile.round
    ? new THREE.SphereGeometry(profile.halfA * 1.2, 24, 24)
    : new THREE.BoxGeometry(profile.halfA * 2.3, profile.halfA * 2.3, profile.halfB * 2.3);
  return geometry.translate(...at.position.toArray());
}

function profilePoints({ round, halfA, halfB }) {
  if (!round) return [[halfA, halfB], [-halfA, halfB], [-halfA, -halfB], [halfA, -halfB]];
  return Array.from({ length: 32 }, (_, i) => {
    const angle = i * Math.PI / 16;
    return [halfA * Math.cos(angle), halfB * Math.sin(angle)];
  });
}

// Sweep shared vertices along arcs; split rectangle corners and end caps for hard normals.
function sweep(frames, profile, { capStart = true, capEnd = true } = {}) {
  const points = profilePoints(profile);
  const positions = [];
  const indices = [];
  const ringSize = points.length;
  const addPoint = ({ position, right, up }, [x, y]) => {
    positions.push(position.x + right.x * x + up.x * y,
      position.y + right.y * x + up.y * y, position.z + right.z * x + up.z * y);
  };
  function addStrip(stripPoints, closed) {
    const start = positions.length / 3;
    const stride = stripPoints.length;
    for (const at of frames) for (const point of stripPoints) addPoint(at, point);
    for (let ring = 0; ring < frames.length - 1; ring++) {
      for (let i = 0; i < (closed ? stride : stride - 1); i++) {
        const next = (i + 1) % stride;
        const a = start + ring * stride + i;
        const b = a + stride;
        const c = start + (ring + 1) * stride + next;
        const d = c - stride;
        indices.push(a, b, c, a, c, d);
      }
    }
  }
  if (profile.round) addStrip(points, true);
  else for (let i = 0; i < ringSize; i++) addStrip([points[i], points[(i + 1) % ringSize]], false);

  function cap(at, startCap) {
    const first = positions.length / 3;
    for (const point of points) addPoint(at, point);
    for (let i = 1; i < ringSize - 1; i++) {
      indices.push(first, first + (startCap ? i : i + 1), first + (startCap ? i + 1 : i));
    }
  }
  if (capStart) cap(frames[0], true);
  if (capEnd) cap(frames.at(-1), false);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function elbow(from, toward, radius, angle, profile, emit) {
  function at(theta) {
    const position = from.position.clone()
      .addScaledVector(from.direction, radius * Math.sin(theta))
      .addScaledVector(toward, 2 * radius * Math.sin(theta / 2) ** 2);
    return bendFrame(from, position, toward, theta);
  }
  const end = at(angle);
  emit('metal', () => {
    const steps = Math.max(2, Math.ceil(angle / (Math.PI / 36)));
    return sweep([from, ...Array.from({ length: steps - 1 }, (_, i) => at(angle * (i + 1) / steps)), end], profile);
  });
  return end;
}

/**
 * Build a flat, ordered route in world metres from millimetre dimensions. Child paths
 * must appear after their fitting. Outlets are append targets (including main), not
 * a list of unoccupied physical ports. Turn markers and cursor motion follow the legacy viewer.
 *
 * With geometry:false, skip all mesh allocations/tessellation. With includeEndpoints:true,
 * also return a Map from path ID to final {position, direction, right, up} (THREE.Vector3s).
 * Invalid dimensions or path references throw before any meshes are built.
 */
export function buildRouteLayout(segments, { geometry = true, includeEndpoints = false } = {}) {
  const paths = new Map([['main', frame(new THREE.Vector3(), new THREE.Vector3(1, 0, 0), WORLD_UP)]]);
  const outlets = [{ id: 'main', label: 'Hlavní trasa' }];
  const branchIds = new Set();
  const pending = [];

  for (const segment of segments) {
    const pathId = segment.pathId ?? 'main';
    const from = paths.get(pathId);
    if (!from) throw new RangeError(`Unknown route path: ${pathId}`);
    const profile = section(segment);
    const emit = (role, build) => { if (geometry) pending.push({ segment, role, build }); };

    switch (segment.type) {
      case 'straight': {
        // The legacy editor allowed signed lengths, and advanced by that exact amount.
        const length = number(segment.length, 'length', false) / 1000;
        const end = advance(from, length);
        if (length > 0) emit('metal', () => sweep([from, end], profile));
        else if (length < 0) emit('metal', () => sweep([end, from], profile));
        paths.set(pathId, end);
        break;
      }
      case 'turn':
        emit('joint', () => legacyMarker(from, profile));
        paths.set(pathId, legacyTurn(from, segment.dir));
        break;
      case 'elbow': {
        const angle = number(segment.angle, 'angle');
        if (angle > 180) throw new RangeError('elbow angle must be at most 180 degrees');
        const toward = bendSide(from, segment.dir);
        const radius = number(segment.radius, 'radius') / 1000;
        const half = Math.abs(toward.dot(from.right)) > 0.5 ? profile.halfA : profile.halfB;
        if (radius <= half) throw new RangeError('elbow radius must exceed half the section in the bending plane');
        paths.set(pathId, elbow(from, toward, radius, angle * Math.PI / 180, profile, emit));
        break;
      }
      case 'branch': {
        const { id } = segment;
        if (typeof id !== 'string' || !id.trim() || branchIds.has(id)) {
          throw new RangeError('branch requires a unique persisted id');
        }
        branchIds.add(id);
        const degrees = number(segment.angle, 'angle');
        if (degrees !== 45 && degrees !== 90) throw new RangeError('branch angle must be 45 or 90 degrees');
        const kind = segment.kind ?? (degrees === 45 ? 'wye' : 'tee');
        if (!BRANCH_KINDS.has(kind)) throw new RangeError('branch kind must be tee, wye or cross');
        const length = number(segment.length, 'length') / 1000;
        const sideLength = number(segment.branchLength, 'branchLength') / 1000;
        const sideProfile = section(segment, true);
        const toward = bendSide(from, segment.dir);
        const horizontal = Math.abs(toward.dot(from.right)) > 0.5;
        const mainHalf = horizontal ? profile.halfA : profile.halfB;
        const sideHalf = horizontal ? sideProfile.halfA : sideProfile.halfB;
        const angle = degrees * Math.PI / 180;
        if (sideLength * Math.sin(angle) - sideHalf * Math.cos(angle) <= mainHalf) {
          throw new RangeError('branchLength must put the complete side outlet beyond the main profile');
        }
        const center = advance(from, length / 2).position;
        const end = advance(from, length);
        paths.set(pathId, end);

        // Schematic junction only: overlapping sweeps (open at side roots), not a
        // Boolean union, cut-through duct interior, or fabrication-ready solid.
        emit('metal', () => sweep([from, end], profile));
        const ordinal = branchIds.size;
        function addOutlet(suffix, label, side) {
          const root = bendFrame(from, center, side, angle);
          const tip = advance(root, sideLength);
          const outletId = `${id}:${suffix}`;
          paths.set(outletId, tip);
          outlets.push({ id: outletId, label });
          emit('metal', () => sweep([root, tip], sideProfile, { capStart: false }));
        }
        addOutlet('branch', `Odbočka ${ordinal}`, toward);
        if (kind === 'cross') addOutlet('opposite', `Odbočka ${ordinal} – protilehlá`, toward.clone().negate());
        break;
      }
      default:
        throw new RangeError(`Unknown route segment type: ${segment.type}`);
    }
  }

  const parts = pending.map(({ segment, role, build }) => ({ segment, role, geometry: build() }));
  return { parts, outlets, ...(includeEndpoints ? { endpoints: paths } : {}) };
}
