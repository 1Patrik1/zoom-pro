import { beforeEach, describe, expect, it, vi } from 'vitest';
import { query } from '../config/db.js';
import { validators } from '../validators/request-validators.js';
import { attendanceService } from './attendance.service.js';
import { projectsService } from './projects.service.js';

vi.mock('../config/db.js', () => ({ query: vi.fn() }));
vi.mock('./notifications.service.js', () => ({ notificationsService: {} }));

const manager = { id: 'user-one', role: 'REDITEL', companyId: 'company-one' };
const project = { name: 'Projekt', projectId: 'project-one' };

beforeEach(() => query.mockReset());

describe('project GPS radius writes', () => {
  it.each([[0, 0], ['0', 0], [0.25, 0.25], [1000, 1000], ['1000', 1000]])('accepts and binds %s on create and update', async (radius, stored) => {
    const body = { ...project, radius };
    expect(validators.projectCreate(body)).toEqual([]);
    expect(validators.projectUpdate(body)).toEqual([]);
    query.mockResolvedValue({ rows: [{ radius: stored }] });
    await expect(projectsService.create(manager, body)).resolves.toEqual({ radius: stored });
    await expect(projectsService.update(manager, body)).resolves.toEqual({ radius: stored });
    expect(query.mock.calls[0][1][4]).toBe(stored);
    expect(query.mock.calls[1][1][5]).toBe(stored);
  });

  it.each([
    [-0.001], [1000.001], [1250], [NaN], [Infinity], ['Infinity'], ['text'], [''], [' '], [null], [false], [[]], [{}], ['0x10']
  ])('rejects invalid explicit radius %j before persistence', async (radius) => {
    const body = { ...project, radius };
    expect(validators.projectCreate(body)).toHaveLength(1);
    expect(validators.projectUpdate(body)).toHaveLength(1);
    await expect(projectsService.create(manager, body)).rejects.toMatchObject({ status: 400 });
    await expect(projectsService.update(manager, body)).rejects.toMatchObject({ status: 400 });
    expect(query).not.toHaveBeenCalled();
  });

  it('defaults only a missing create radius and leaves an omitted update radius untouched in SQL', async () => {
    query.mockResolvedValueOnce({ rows: [{ radius: 100 }] }).mockResolvedValueOnce({ rows: [{ radius: 1250 }] });
    expect(validators.projectUpdate(project)).toEqual([]);
    await projectsService.create(manager, project);
    await expect(projectsService.update(manager, project)).resolves.toEqual({ radius: 1250 });
    expect(query.mock.calls[0][1][4]).toBe(100);
    expect(query.mock.calls[1][0]).toContain('radius = COALESCE($6, radius)');
    expect(query.mock.calls[1][1][5]).toBeNull();
  });
});

describe('attendance GPS verification', () => {
  const base = { projectId: project.projectId, type: 'PRICHOD', status: 'PRACE', lat: 0, lng: 0 };
  const atDistance = (m) => (m / 6371000) * (180 / Math.PI);
  function snapshot(radius) {
    query.mockResolvedValueOnce({ rows: [{ lat: 0, lng: 0, radius }] }).mockResolvedValueOnce({ rows: [{}] });
  }

  it.each([[0, true], [0.001, false]])('records exact-match status at zero radius for a %s m offset', async (distance, expected) => {
    snapshot(0);
    await attendanceService.create(manager, { ...base, lng: atDistance(distance) });
    expect(query.mock.calls[1][1].slice(8, 12)).toEqual([0, expected, expected ? 'OK' : 'OUT_OF_RADIUS', 0]);
  });

  it.each([[999.999, true], [1000.001, false]])('compares %s m to 1000 m without rounding first', async (distance, expected) => {
    snapshot(1000);
    await attendanceService.create(manager, { ...base, lng: atDistance(distance) });
    expect(query.mock.calls[1][1].slice(8, 12)).toEqual([1000, expected, expected ? 'OK' : 'OUT_OF_RADIUS', 1000]);
  });

  it.each([[0, 0], [1000, 1000.001], [1000, null]])('rejects stale or unverified automatic arrivals (radius %s, distance %s)', async (radius, distance) => {
    snapshot(radius);
    await expect(attendanceService.create(manager, { ...base, lng: distance === null ? null : atDistance(distance), note: 'geofence:auto' }))
      .rejects.toMatchObject({ status: 409 });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('rejects out-of-range GPS coordinates even when the distance formula would wrap them near the center', async () => {
    snapshot(1000);
    await expect(attendanceService.create(manager, { ...base, lng: 360, note: 'geofence:auto' })).rejects.toMatchObject({ status: 409 });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('accepts an automatic arrival inside a legacy radius and does not block exits when radius changes to zero', async () => {
    snapshot(1250);
    await attendanceService.create(manager, { ...base, lng: atDistance(1100), note: 'geofence:auto' });
    expect(query.mock.calls[1][1].slice(8, 12)).toEqual([1100, true, 'OK', 1250]);
    snapshot(0);
    await attendanceService.create(manager, { ...base, type: 'ODCHOD', lng: atDistance(10), note: 'geofence:auto' });
    expect(query.mock.calls[3][1].slice(8, 12)).toEqual([10, false, 'OUT_OF_RADIUS', 0]);
  });
});
