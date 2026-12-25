import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../repositories/attendance.repo.js', () => ({
  attendanceRepo: {
    getUserAssignments: vi.fn(),
    getProjectSnapshot: vi.fn(),
    create: vi.fn()
  }
}));

import { attendanceRepo } from '../repositories/attendance.repo.js';
import { attendanceService } from './attendance.service.js';

describe('attendanceService (M04)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('defaults missing status to PRACE and computes OK within project radius', async () => {
    attendanceRepo.getUserAssignments.mockResolvedValue({
      rows: [{ id: 'p1', status: 'ACTIVE' }]
    });
    attendanceRepo.getProjectSnapshot.mockResolvedValue({
      rows: [{ id: 'p1', lat: 50.7671, lng: 15.0562, radius: 100, address: 'Liberec' }]
    });
    attendanceRepo.create.mockImplementation(async (data) => ({ rows: [{ id: 'a1', ...data }] }));

    const res = await attendanceService.create(
      { id: 'u1', companyId: 'c1', role: 'MONTER' },
      { projectId: 'p1', type: 'PRICHOD', lat: 50.7671, lng: 15.0562 }
    );

    expect(res.status).toBe('PRACE');
    expect(res.withinProjectRadius).toBe(true);
    expect(res.geoStatus).toBe('OK');
  });

  it('blocks MONTER from logging attendance on unassigned project', async () => {
    attendanceRepo.getUserAssignments.mockResolvedValue({ rows: [{ id: 'p1', status: 'ACTIVE' }] });

    await expect(
      attendanceService.create(
        { id: 'u1', companyId: 'c1', role: 'MONTER' },
        { projectId: 'p-other', type: 'PRICHOD', status: 'PRACE', lat: 50, lng: 15 }
      )
    ).rejects.toMatchObject({ status: 403 });
  });

  it('rejects geofence:auto PRICHOD outside radius or when radius is 0', async () => {
    attendanceRepo.getUserAssignments.mockResolvedValue({ rows: [{ id: 'p1', status: 'ACTIVE' }] });
    attendanceRepo.getProjectSnapshot.mockResolvedValue({
      rows: [{ id: 'p1', lat: 50.7671, lng: 15.0562, radius: 0, address: 'Liberec' }]
    });

    await expect(
      attendanceService.create(
        { id: 'u1', companyId: 'c1', role: 'MONTER' },
        { projectId: 'p1', type: 'PRICHOD', status: 'PRACE', lat: 50.7671, lng: 15.0562, note: 'geofence:auto' }
      )
    ).rejects.toMatchObject({ status: 409 });
  });

  it('clears projectId for ABSENCE entries', async () => {
    attendanceRepo.create.mockImplementation(async (data) => ({ rows: [{ id: 'a2', ...data }] }));

    const res = await attendanceService.create(
      { id: 'u1', companyId: 'c1', role: 'MONTER' },
      { projectId: 'p1', type: 'ABSENCE', status: 'NEMOC' }
    );

    expect(res.projectId).toBeNull();
    expect(res.geoStatus).toBe('NO_PROJECT');
  });
});
