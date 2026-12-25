import { attendanceRepo } from '../repositories/attendance.repo.js';
import { HttpError } from '../utils/http-error.js';

function toNumber(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function haversineDistanceMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const earthRadius = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadius * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export const attendanceService = {
  async create(user, payload) {
    let projectId = payload.projectId || null;
    if (user.role === 'MONTER' && payload.type !== 'ABSENCE') {
      const assignmentResult = await attendanceRepo.getUserAssignments(user.companyId, user.id);
      const assignments = assignmentResult.rows;
      if (projectId && !assignments.some((project) => project.id === projectId)) {
        throw new HttpError(403, 'Docházku lze zapsat pouze na přiřazený projekt');
      }
      if (!projectId) {
        const now = Date.now();
        const active = assignments.filter((project) => project.status === 'ACTIVE'
          && (!project.plannedStart || new Date(project.plannedStart).getTime() <= now)
          && (!project.plannedEnd || new Date(project.plannedEnd).getTime() >= now));
        const candidates = active.length ? active : assignments;
        if (candidates.length !== 1) {
          throw new HttpError(409, candidates.length
            ? 'Máte přiřazeno více projektů. Požádejte stavbyvedoucího o výběr aktuálního projektu.'
            : 'Nemáte přiřazený projekt. Požádejte stavbyvedoucího o jeho přiřazení.');
        }
        projectId = candidates[0].id;
      }
    }
    if (payload.type === 'ABSENCE') projectId = null;

    let distanceFromProjectM = null;
    let withinProjectRadius = null;
    let geoStatus = 'NO_PROJECT';
    let projectRadiusSnapshot = null;
    let projectAddressSnapshot = null;

    const lat = toNumber(payload.lat);
    const lng = toNumber(payload.lng);

    if (projectId) {
      const projectResult = await attendanceRepo.getProjectSnapshot(user.companyId, projectId);
      const project = projectResult.rows[0];
      if (!project) throw new HttpError(404, 'Projekt pro docházku nebyl nalezen');

      projectRadiusSnapshot = toNumber(project.radius) ?? 100;
      projectAddressSnapshot = project.address || null;

      const projectLat = toNumber(project.lat);
      const projectLng = toNumber(project.lng);
      if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        geoStatus = 'NO_GPS';
      } else if (projectLat === null || projectLng === null || Math.abs(projectLat) > 90 || Math.abs(projectLng) > 180) {
        geoStatus = 'PROJECT_WITHOUT_GPS';
      } else {
        const distance = haversineDistanceMeters(lat, lng, projectLat, projectLng);
        distanceFromProjectM = Number(distance.toFixed(2));
        withinProjectRadius = projectRadiusSnapshot === 0
          ? lat === projectLat && lng === projectLng
          : distance <= projectRadiusSnapshot;
        geoStatus = withinProjectRadius ? 'OK' : 'OUT_OF_RADIUS';
      }
    }

    const note = payload.note?.trim();
    // A queued/native arrival must still satisfy the currently saved radius.
    // Do not block exits or change the existing manual attendance flow.
    if (payload.type === 'PRICHOD' && note === 'geofence:auto'
      && (projectRadiusSnapshot === 0 || withinProjectRadius !== true)) {
      throw new HttpError(409, projectRadiusSnapshot === 0
        ? 'Automatická GPS docházka je pro projekt s poloměrem 0 m vypnutá.'
        : 'Automatický příchod vyžaduje GPS polohu v aktuálním poloměru projektu.');
    }
    const noteParts = [note].filter(Boolean);
    if (projectId && distanceFromProjectM !== null) noteParts.push(`Odchylka ${distanceFromProjectM} m`);

    const result = await attendanceRepo.create({
      userId: user.id,
      companyId: user.companyId,
      projectId,
      type: payload.type,
      status: payload.status || 'PRACE',
      lat,
      lng,
      note: noteParts.join(' | ') || null,
      distanceFromProjectM,
      withinProjectRadius,
      geoStatus,
      projectRadiusSnapshot,
      projectAddressSnapshot
    });
    return result.rows[0];
  }
};
