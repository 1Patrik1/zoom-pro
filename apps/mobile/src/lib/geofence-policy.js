const EARTH_RADIUS_M = 6371000;
const DEFAULT_SHIFT_START = '07:00';
const DEFAULT_SHIFT_END = '15:30';
export const GEOFENCE_PREFIX = 'zoom-project:';

export function parseShiftTime(value) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function isWithinProjectShift(project, date = new Date()) {
  const start = parseShiftTime(project?.shiftStart || DEFAULT_SHIFT_START);
  const end = parseShiftTime(project?.shiftEnd || DEFAULT_SHIFT_END);
  if (start === null || end === null) return false;
  if (start === end) return true;

  const now = date.getHours() * 60 + date.getMinutes();
  return start < end ? now >= start && now < end : now >= start || now < end;
}

function coordinate(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function hasProjectCoordinates(project) {
  const lat = coordinate(project?.lat);
  const lng = coordinate(project?.lng);
  return lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function getProjectAttendanceRadius(project) {
  // Keep stored legacy positive radii; only new writes are capped by the API.
  return coordinate(project?.radius);
}

export function getAutoAttendanceCandidates(projects = [], assignments = [], userId) {
  const assigned = new Set(assignments
    .filter((item) => String(item?.userId) === String(userId))
    .map((item) => String(item?.projectId)));
  return projects.filter((project) => (
    project?.id
    && assigned.has(String(project.id))
    && (project.status || 'ACTIVE') === 'ACTIVE'
    && ['AUTO', 'COMBINED', 'GPS_AUTO'].includes(project.gpsMode)
    && hasProjectCoordinates(project)
  ));
}

export function getAutoAttendanceProjects(projects, assignments, userId) {
  return getAutoAttendanceCandidates(projects, assignments, userId)
    .filter((project) => getProjectAttendanceRadius(project) > 0);
}

export function buildNativeProjectGeofence(project) {
  const radius = getProjectAttendanceRadius(project);
  if (!(radius > 0) || !hasProjectCoordinates(project)) return null;
  return {
    identifier: GEOFENCE_PREFIX + String(project.id),
    latitude: Number(project.lat),
    longitude: Number(project.lng),
    radius,
    notifyOnEntry: true,
    notifyOnExit: true,
    notifyOnDwell: false,
    extras: { projectId: String(project.id) }
  };
}

export function distanceMeters(point, project) {
  if (!hasProjectCoordinates(point) || !hasProjectCoordinates(project)) return Infinity;
  const lat1 = coordinate(point?.lat);
  const lng1 = coordinate(point?.lng);
  const lat2 = coordinate(project?.lat);
  const lng2 = coordinate(project?.lng);
  const toRad = (degrees) => (degrees * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findProjectAtPosition(point, projects = []) {
  return projects
    .map((project) => ({
      project,
      distance: distanceMeters(point, project),
      radius: getProjectAttendanceRadius(project)
    }))
    .filter((candidate) => candidate.radius > 0 && candidate.distance <= candidate.radius)
    .sort((a, b) => a.distance - b.distance)[0]?.project || null;
}

export function getGeolocationSchedule(projects = []) {
  return [...new Set(projects.map((project) => {
    const start = project.shiftStart || DEFAULT_SHIFT_START;
    const end = project.shiftEnd || DEFAULT_SHIFT_END;
    return start === end ? '1-7 00:00-23:59' : '1-7 ' + start + '-' + end;
  }))];
}

const MAX_OPEN_SHIFT_MS = 18 * 60 * 60 * 1000;

export function resolveOpenAttendanceSession(attendance = [], userId, nowMs = Date.now()) {
  if (!Array.isArray(attendance) || !userId) return null;
  const uid = String(userId);
  const cutoff = nowMs - MAX_OPEN_SHIFT_MS;
  const latest = attendance
    .filter((item) => {
      if (!item || String(item.userId) !== uid) return false;
      const ts = new Date(item.createdAt || item.checkIn || 0).getTime();
      return Number.isFinite(ts) && ts >= cutoff && ts <= nowMs + 5 * 60 * 1000;
    })
    .sort((a, b) => new Date(b.createdAt || b.checkIn || 0).getTime() - new Date(a.createdAt || a.checkIn || 0).getTime())[0];
  if (!latest || latest.type !== 'PRICHOD' || latest.status !== 'PRACE') return null;
  return latest;
}
