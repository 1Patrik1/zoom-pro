import { Geolocation } from '@capacitor/geolocation';
import { LocalNotifications } from '@capacitor/local-notifications';
import { api } from './api.js';
import { queue, store } from './storage.js';
import {
  findProjectAtPosition,
  getAutoAttendanceCandidates,
  getProjectAttendanceRadius,
  isWithinProjectShift
} from './geofence-policy.js';

let watchId = null;
let shiftTimer = null;
let projectsById = new Map();
let currentUserId = null;
let currentToken = null;
let activeSession = null;
let lastPosition = null;
let transitionQueue = Promise.resolve();
let running = false;

function toPoint(location) {
  const coords = location?.coords || location || {};
  const lat = Number(coords.latitude ?? coords.lat);
  const lng = Number(coords.longitude ?? coords.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return {
    lat,
    lng,
    accuracy: Number(coords.accuracy) || null,
    timestamp: location?.timestamp ? new Date(location.timestamp).toISOString() : new Date().toISOString()
  };
}

function attendanceFromSync(attendance = [], userId) {
  const today = new Date().toLocaleDateString('sv-SE');
  const latest = attendance
    .filter((item) => String(item.userId) === String(userId)
      && new Date(item.createdAt || item.checkIn || 0).toLocaleDateString('sv-SE') === today)
    .sort((a, b) => new Date(b.createdAt || b.checkIn || 0) - new Date(a.createdAt || a.checkIn || 0))[0];
  if (latest?.type !== 'PRICHOD' || latest.status !== 'PRACE' || !latest.projectId) return null;
  return { projectId: String(latest.projectId), userId: String(userId), source: 'attendance-sync' };
}

async function notifyAttendance(project, type) {
  await LocalNotifications.schedule({
    notifications: [{
      id: Math.floor(Date.now() % 2147483000),
      title: type === 'PRICHOD' ? 'Příchod zaznamenán' : 'Odchod zaznamenán',
      body: project?.name || 'Docházka byla automaticky uložena.',
      channelId: 'zoom-pro-alerts',
      extra: { projectId: project?.id, type }
    }]
  }).catch(() => {});
}

async function submitAttendance(project, type, point) {
  const body = {
    projectId: project.id,
    type,
    status: 'PRACE',
    lat: point?.lat,
    lng: point?.lng,
    note: 'geofence:auto'
  };
  try {
    return await api.requestOrQueue('/api/attendance', {
      method: 'POST',
      token: currentToken,
      body
    });
  } catch (error) {
    const user = await store.getUser().catch(() => null);
    if (Number(error?.status) >= 400 && Number(error?.status) < 500) throw error;
    if (!user?.id || String(user.id) !== String(currentUserId)) throw error;
    await queue.push({
      path: '/api/attendance',
      opts: { method: 'POST', body },
      ownerUserId: String(user.id)
    });
    return { queued: true };
  }
}

async function closeSession(point) {
  if (!activeSession || String(activeSession.userId) !== String(currentUserId)) return;
  const project = projectsById.get(String(activeSession.projectId));
  if (project) {
    await submitAttendance(project, 'ODCHOD', point || lastPosition || {});
    await notifyAttendance(project, 'ODCHOD');
  }
  activeSession = null;
  await store.setGeofenceSession(null).catch(() => {});
}

async function openSession(project, point) {
  if (activeSession?.projectId === String(project.id)) return;
  if (activeSession) await closeSession(point);
  await submitAttendance(project, 'PRICHOD', point);
  activeSession = { projectId: String(project.id), userId: String(currentUserId), source: 'geofence' };
  await store.setGeofenceSession(activeSession).catch(() => {});
  await notifyAttendance(project, 'PRICHOD');
}

async function applyPosition(point) {
  if (!point || !currentUserId) return;
  lastPosition = point;
  const now = new Date(point.timestamp || Date.now());
  const hit = findProjectAtPosition(point, [...projectsById.values()]);
  if (hit && isWithinProjectShift(hit, now)) {
    await openSession(hit, point);
    return;
  }
  if (activeSession) {
    const sessionProject = projectsById.get(String(activeSession.projectId));
    const outside = !sessionProject || !findProjectAtPosition(point, [sessionProject]);
    const shiftEnded = sessionProject && !isWithinProjectShift(sessionProject, now);
    if (outside || shiftEnded) await closeSession(point);
  }
}

function enqueuePosition(point) {
  transitionQueue = transitionQueue
    .then(() => applyPosition(point))
    .catch((error) => console.warn('[geofence] Attendance transition failed:', error?.message || error));
  return transitionQueue;
}

export async function startGeofence(projects, { assignments = [], attendance = [], user, token } = {}) {
  await stopGeofence({ disable: false });
  if (!user?.id || user.role !== 'MONTER') return { ok: false, reason: 'only-monter' };

  const candidates = getAutoAttendanceCandidates(projects, assignments, user.id);
  const zeroRadiusCount = candidates.filter((project) => getProjectAttendanceRadius(project) === 0).length;
  const eligible = candidates.filter((project) => getProjectAttendanceRadius(project) > 0);
  if (!eligible.length) {
    await store.setGeofenceConfig(null).catch(() => {});
    activeSession = null;
    await store.setGeofenceSession(null).catch(() => {});
    return { ok: false, reason: zeroRadiusCount ? 'zero-radius' : 'no-assigned-auto-projects' };
  }

  await store.setGeofenceConfig({ userId: String(user.id), projects: candidates, assignments }).catch(() => {});
  currentUserId = String(user.id);
  currentToken = token || await store.getToken().catch(() => null);
  projectsById = new Map(eligible.map((project) => [String(project.id), project]));
  activeSession = await store.getGeofenceSession().catch(() => null);
  if (activeSession && String(activeSession.userId) !== currentUserId) activeSession = null;
  if (!activeSession) activeSession = attendanceFromSync(attendance, currentUserId);
  if (activeSession && !projectsById.has(activeSession.projectId)) activeSession = null;

  try {
    const perm = await Geolocation.requestPermissions();
    if (perm?.location === 'denied' && perm?.coarseLocation === 'denied') {
      throw new Error('Povolte přístup k poloze GPS pro automatickou docházku.');
    }

    watchId = await Geolocation.watchPosition(
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
      (position, err) => {
        if (err || !position) return;
        const point = toPoint(position);
        if (point) enqueuePosition(point);
      }
    );

    shiftTimer = setInterval(() => {
      if (!activeSession) return;
      const sessionProject = projectsById.get(String(activeSession.projectId));
      if (sessionProject && !isWithinProjectShift(sessionProject, new Date())) {
        transitionQueue = transitionQueue
          .then(() => closeSession(lastPosition))
          .catch(() => {});
      }
    }, 60000);

    await store.setGpsAttendanceEnabled(true).catch(() => {});
    await store.setGeofenceSession(activeSession).catch(() => {});
    running = true;

    Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10000 })
      .then((loc) => { const pt = toPoint(loc); if (pt) enqueuePosition(pt); })
      .catch(() => {});

    return { ok: true, projectCount: eligible.length, zeroRadiusCount };
  } catch (error) {
    await stopGeofence({ disable: true });
    return { ok: false, reason: error?.message || 'gps-start-failed' };
  }
}

export async function stopGeofence({ disable = true } = {}) {
  const wasRunning = running;
  if (disable && activeSession && currentUserId) {
    await closeSession(lastPosition).catch((error) => console.warn('[geofence] Could not close attendance on stop:', error?.message || error));
  }
  if (shiftTimer) { clearInterval(shiftTimer); shiftTimer = null; }
  if (wasRunning && watchId !== null) {
    const idToClear = watchId;
    watchId = null;
    await Geolocation.clearWatch({ id: idToClear }).catch(() => {});
  } else {
    watchId = null;
  }
  running = false;
  projectsById = new Map();
  currentUserId = null;
  currentToken = null;
  lastPosition = null;
  if (disable) {
    activeSession = null;
    await store.setGpsAttendanceEnabled(false).catch(() => {});
    await store.setGeofenceSession(null).catch(() => {});
    await store.setGeofenceConfig(null).catch(() => {});
  }
}

export async function isGeofenceRunning() {
  return Boolean(running);
}

export const geofence = { start: startGeofence, stop: stopGeofence, isRunning: isGeofenceRunning };
