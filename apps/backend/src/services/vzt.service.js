import { vztRepo } from '../repositories/vzt.repo.js';
import { authoritativeComponentPayload } from '../../../../packages/engineering-core/src/index.js';

/**
 * P0 — serverová verifikace: backend už NIKDY neukládá kritické výpočtové hodnoty
 * (plocha, hmotnost, spotřební materiál) tak, jak je poslal klient. Vždy přepočítá
 * v jednotném engineering-core a použije autoritativní (deterministické) hodnoty.
 * Nesouhlas s klientem je zaznamenán v `_verification` pro audit log.
 */
export const vztService = {
  async create(user, payload) {
    const verified = authoritativeComponentPayload(payload || {});
    return vztRepo.createComponentAndUpdateConsumables({
      companyId: user.companyId,
      type: verified.type,
      width: verified.width,
      height: verified.height,
      width2: verified.width2,
      height2: verified.height2,
      length: verified.length,
      angle: verified.angle,
      offset: verified.offset,
      note: verified.note,
      surfaceArea: verified.surfaceArea,
      weight: verified.weight,
      estimatedScrews: verified.estimatedScrews,
      estimatedTapeM: verified.estimatedTapeM,
      estimatedRivets: verified.estimatedRivets,
      estimatedSealantKg: verified.estimatedSealantKg,
      requiresAccessDoor: verified.requiresAccessDoor
    });
  }
};
