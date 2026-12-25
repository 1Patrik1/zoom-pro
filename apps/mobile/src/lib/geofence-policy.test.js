import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNativeProjectGeofence,
  distanceMeters,
  findProjectAtPosition,
  getAutoAttendanceProjects,
  hasProjectCoordinates,
  isWithinProjectShift,
  getGeolocationSchedule
,
  resolveOpenAttendanceSession
} from './geofence-policy.js';

test('automatic attendance only includes active projects assigned to this user in AUTO or COMBINED mode', () => {
  const projects = [
    { id: 'one', status: 'ACTIVE', gpsMode: 'AUTO', lat: 50, lng: 14, radius: 100 },
    { id: 'two', status: 'ACTIVE', gpsMode: 'MANUAL', lat: 50, lng: 14, radius: 100 },
    { id: 'three', status: 'ARCHIVED', gpsMode: 'AUTO', lat: 50, lng: 14, radius: 100 },
    { id: 'four', status: 'ACTIVE', gpsMode: 'COMBINED', lat: 50, lng: 14, radius: 100 }
  ];
  const assignments = [
    { userId: 'u1', projectId: 'one' },
    { userId: 'u1', projectId: 'two' },
    { userId: 'u1', projectId: 'three' },
    { userId: 'u2', projectId: 'four' }
  ];

  assert.deepEqual(getAutoAttendanceProjects(projects, assignments, 'u1').map((p) => p.id), ['one']);
});

test('zero and unusable radii never enroll or match, even at the project coordinates', () => {
  const point = { lat: 0, lng: 0 };
  const assignments = [{ projectId: 'p', userId: 'u' }];
  for (const radius of [0, '0', -1, undefined, null, '', ' ', false, [], Infinity, 'invalid']) {
    const project = { id: 'p', gpsMode: 'AUTO', ...point, radius };
    assert.deepEqual(getAutoAttendanceProjects([project], assignments, 'u'), []);
    assert.equal(findProjectAtPosition(point, [project]), null);
    assert.equal(buildNativeProjectGeofence(project), null);
  }
});

test('native definitions retain exact positive and legacy radii without a minimum clamp', () => {
  for (const radius of [0.25, 1, 49, 1000, 1250]) {
    const project = { id: 'p', lat: 0, lng: 0, radius };
    const native = buildNativeProjectGeofence(project);
    assert.equal(native.radius, radius);
    assert.equal(native.identifier, 'zoom-project:p');
    assert.deepEqual(native.extras, { projectId: 'p' });
  }
});

test('position matching is inclusive and does not round a point just outside the configured radius', () => {
  const project = { id: 'p', lat: 0, lng: 0, radius: 1000 };
  const atDistance = (m) => ({ lat: 0, lng: (m / 6371000) * (180 / Math.PI) });
  assert.equal(findProjectAtPosition(atDistance(999.999), [project]), project);
  assert.equal(findProjectAtPosition(atDistance(1000.001), [project]), null);
  const boundary = atDistance(500);
  const exact = { ...project, radius: distanceMeters(boundary, project) };
  assert.equal(findProjectAtPosition(boundary, [exact]), exact);
  assert.equal(findProjectAtPosition(atDistance(0.5), [{ ...project, radius: 0.25 }]), null);
  const legacy = { ...project, radius: 1250 };
  assert.equal(findProjectAtPosition(atDistance(1100), [legacy]), legacy);
});

test('valid coordinates include zero and reject missing, NaN and out-of-range values', () => {
  assert.equal(hasProjectCoordinates({ lat: 0, lng: 0 }), true);
  assert.equal(hasProjectCoordinates({ lat: null, lng: 14 }), false);
  assert.equal(hasProjectCoordinates({ lat: 'x', lng: 14 }), false);
  assert.equal(hasProjectCoordinates({ lat: 91, lng: 14 }), false);
});

test('shift window is inclusive at start, exclusive at end, and supports overnight shifts', () => {
  const day = (hour, minute = 0) => new Date(2026, 0, 1, hour, minute);
  const standard = { shiftStart: '07:00', shiftEnd: '18:00' };
  assert.equal(isWithinProjectShift(standard, day(6, 59)), false);
  assert.equal(isWithinProjectShift(standard, day(7)), true);
  assert.equal(isWithinProjectShift(standard, day(17, 59)), true);
  assert.equal(isWithinProjectShift(standard, day(18)), false);

  const night = { shiftStart: '22:00', shiftEnd: '06:00' };
  assert.equal(isWithinProjectShift(night, day(23)), true);
  assert.equal(isWithinProjectShift(night, day(5, 59)), true);
  assert.equal(isWithinProjectShift(night, day(12)), false);
});

test('equal start and end produces an all-day native tracking schedule', () => {
  assert.deepEqual(getGeolocationSchedule([{ shiftStart: '07:00', shiftEnd: '07:00' }]), ['1-7 00:00-23:59']);
});

test('missing shift times use the project default in both native and JS scheduling', () => {
  assert.deepEqual(getGeolocationSchedule([{}]), ['1-7 07:00-15:30']);
  assert.equal(isWithinProjectShift({}, new Date(2026, 0, 1, 15, 29)), true);
  assert.equal(isWithinProjectShift({}, new Date(2026, 0, 1, 15, 30)), false);
});

test('nearest project within its configured radius wins and coordinates at zero work', () => {
  const point = { lat: 0, lng: 0 };
  const projects = [
    { id: 'far', lat: 0, lng: 0.0005, radius: 100 },
    { id: 'near', lat: 0, lng: 0.0001, radius: 100 }
  ];
  assert.equal(findProjectAtPosition(point, projects).id, 'near');
  assert.equal(findProjectAtPosition(point, [{ lat: 1, lng: 1, radius: 10 }]), null);
});

test('resolveOpenAttendanceSession preserves overnight shift across midnight and closes after ODCHOD', () => {
  const nowMs = new Date('2026-12-25T05:30:00.000Z').getTime();
  const open = resolveOpenAttendanceSession([
    { id: '1', userId: 'u1', projectId: 'p1', type: 'PRICHOD', status: 'PRACE', createdAt: '2026-12-24T22:00:00.000Z' }
  ], 'u1', nowMs);
  assert.equal(open?.projectId, 'p1');

  const closed = resolveOpenAttendanceSession([
    { id: '1', userId: 'u1', projectId: 'p1', type: 'PRICHOD', status: 'PRACE', createdAt: '2026-12-24T22:00:00.000Z' },
    { id: '2', userId: 'u1', projectId: 'p1', type: 'ODCHOD', status: 'PRACE', createdAt: '2026-12-25T05:00:00.000Z' }
  ], 'u1', nowMs);
  assert.equal(closed, null);

  const stale = resolveOpenAttendanceSession([
    { id: '0', userId: 'u1', projectId: 'p1', type: 'PRICHOD', status: 'PRACE', createdAt: '2026-12-23T07:00:00.000Z' }
  ], 'u1', nowMs);
  assert.equal(stale, null);
});
