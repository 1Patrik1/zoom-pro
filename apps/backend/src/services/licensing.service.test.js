import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../repositories/licensing.repo.js', () => ({
  licensingRepo: {
    listPlans: vi.fn(),
    getPlanByCode: vi.fn(),
    getCompany: vi.fn(),
    upsertPlan: vi.fn(),
    deletePlan: vi.fn(),
    getTenantLicense: vi.fn(),
    saveTenantLicense: vi.fn(),
    listPlatformSettings: vi.fn(),
    setPlatformSetting: vi.fn(),
    countActiveUsers: vi.fn(),
  },
}));

import { licensingRepo } from '../repositories/licensing.repo.js';
import { licensingService } from './licensing.service.js';

const SAMPLE_PLAN = {
  code: 'PRO',
  name: 'Zoom Pro',
  isPublic: true,
  basePricePerUserMonth: 250,
  flatPricePerMonth: 500,
  maxUsers: 25,
  includedModules: ['attendance', 'projects'],
  moduleAddons: { bim3d: 400, ai: 300 },
  periodDiscounts: { 1: 0, 3: 0.05, 6: 0.1, 12: 0.2 },
};

describe('licensingService (M02)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('unwraps pg { rows } in listPlans and filters private plans for non-SUPERADMIN', async () => {
    licensingRepo.listPlans.mockResolvedValue({
      rows: [SAMPLE_PLAN, { ...SAMPLE_PLAN, code: 'INTERNAL', isPublic: false }],
    });

    const tenantPlans = await licensingService.listPlans({ role: 'REDITEL' });
    const adminPlans = await licensingService.listPlans({ role: 'SUPERADMIN' });

    expect(tenantPlans).toHaveLength(1);
    expect(tenantPlans[0].code).toBe('PRO');
    expect(adminPlans).toHaveLength(2);
  });

  it('computes getMyLicense from pg { rows } and flags expired license', async () => {
    licensingRepo.getTenantLicense.mockResolvedValue({
      rows: [{ id: 'lic-1', planCode: 'PRO', validTo: '2020-01-01T00:00:00.000Z' }],
    });
    licensingRepo.countActiveUsers.mockResolvedValue({ rows: [{ count: 7 }] });

    const res = await licensingService.getMyLicense({ companyId: 'comp-1' });

    expect(res.license.id).toBe('lic-1');
    expect(res.activeUsers).toBe(7);
    expect(res.isExpired).toBe(true);
  });

  it('ignores prototype keys in quote and rejects invalid period/users', async () => {
    licensingRepo.getPlanByCode.mockResolvedValue({ rows: [SAMPLE_PLAN] });

    const res = await licensingService.quote(
      { role: 'REDITEL' },
      { planCode: 'PRO', users: 2, modules: ['bim3d', 'constructor', '__proto__', 'toString'], period: 12 }
    );
    // (2*250 + 500 + 400) = 1400 * 0.8 = 1120 / month * 12 = 13440
    expect(res.pricing.addons).toBe(400);
    expect(res.pricing.monthlyDiscounted).toBe(1120);
    expect(res.pricing.total).toBe(13440);

    await expect(
      licensingService.quote({ role: 'REDITEL' }, { planCode: 'PRO', users: 0, modules: [], period: 12 })
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      licensingService.quote({ role: 'REDITEL' }, { planCode: 'PRO', users: 2, modules: [], period: 5 })
    ).rejects.toMatchObject({ status: 400 });
  });

  it('assigns license for SUPERADMIN with pg { rows } and blocks non-SUPERADMIN', async () => {
    await expect(
      licensingService.assignToCompany({ role: 'REDITEL' }, { companyId: 'c1', planCode: 'PRO', users: 5, period: 12 })
    ).rejects.toMatchObject({ status: 403 });

    licensingRepo.getCompany.mockResolvedValue({ rows: [{ id: 'c1' }] });
    licensingRepo.getPlanByCode.mockResolvedValue({ rows: [SAMPLE_PLAN] });
    licensingRepo.saveTenantLicense.mockResolvedValue({ rows: [{ id: 'tl-1', status: 'active' }] });

    const res = await licensingService.assignToCompany(
      { role: 'SUPERADMIN' },
      { companyId: 'c1', planCode: 'PRO', users: 5, modules: ['bim3d'], period: 6 }
    );
    expect(res.license.id).toBe('tl-1');
    expect(res.companyId).toBe('c1');
  });
});
