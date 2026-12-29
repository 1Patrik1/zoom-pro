import { describe, it, expect } from 'vitest';
import { validators } from './request-validators.js';

describe('tools & compliance fail-closed validators', () => {
  it('povolí platné vytvoření nářadí a zamítne neplatný stav', () => {
    expect(validators.toolCreate({ name: 'Hilti TE 6', serialNumber: 'SN-123', status: 'OK' })).toEqual([]);
    expect(validators.toolCreate({ name: '', serialNumber: 'SN-123', status: 'BAD' }).length).toBeGreaterThanOrEqual(2);
  });

  it('vyžaduje assignedUser nebo assignedUserId a newProject při Auto-Sync', () => {
    expect(validators.toolSyncUserProject({ assignedUser: 'Jan Černý', newProject: 'Berlín' })).toEqual([]);
    expect(validators.toolSyncUserProject({ newProject: 'Berlín' }).length).toBe(1);
  });

  it('validuje compliance dokument včetně povinného data expirace', () => {
    expect(validators.complianceDocCreate({
      title: 'A1 formulář',
      category: 'FIREMNI',
      ownerName: 'Patrik Smialek',
      expiresAt: '2027-06-01'
    })).toEqual([]);
    expect(validators.complianceDocCreate({
      title: 'A1',
      category: 'NEPLATNA',
      ownerName: 'Jan',
      expiresAt: 'neplatne-datum'
    }).length).toBe(2);
  });
});
