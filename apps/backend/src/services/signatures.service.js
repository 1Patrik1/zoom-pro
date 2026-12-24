import crypto from 'node:crypto';
import { signaturesRepo } from '../repositories/signatures.repo.js';
import { HttpError } from '../utils/http-error.js';
import { notificationsService } from './notifications.service.js';

export const signaturesService = {
  async listProviders(companyId) {
    const result = await signaturesRepo.listProviders(companyId);
    return result.rows;
  },
  async listRequests(companyId) {
    const result = await signaturesRepo.listRequests(companyId);
    return result.rows;
  },
  async createRequest(companyId, requesterUserId, payload) {
    const signerId = payload.signerId || requesterUserId;
    const references = await signaturesRepo.validateRequestReferences(companyId, {
      providerId: payload.providerId,
      documentId: payload.documentId || null,
      signerId: signerId || null
    });
    const valid = references.rows[0];
    if (!valid?.providerExists || !valid?.documentExists || !valid?.signerExists) {
      throw new HttpError(404, 'Poskytovatel, dokument nebo podepisující nebyl nalezen ve vaší firmě.');
    }
    const result = await signaturesRepo.createRequest({
      ...payload,
      companyId,
      signerId
    });
    const created = result.rows[0];
    if (created && signerId) {
      try {
        await notificationsService.createForUsers([signerId], {
          title: 'Nová žádost o podpis',
          body: `Byl vám přiřazen dokument k podpisu (${created.id}).`,
          type: 'SIGNATURE_REQUEST',
          data: { requestId: created.id, documentId: payload.documentId || null }
        });
      } catch {
        // Notifikace nesmí blokovat vytvoření podpisové žádosti
      }
    }
    return created;
  },
  async signRequest(companyId, requestId, actorUserId, payload = {}) {
    const signatureDataUrl = typeof payload.signatureDataUrl === 'string' ? payload.signatureDataUrl.trim() : '';
    if (!signatureDataUrl.startsWith('data:image/')) {
      throw new HttpError(400, 'Chybí platný grafický podpis (data:image/...).');
    }
    if (signatureDataUrl.length > 350000) {
      throw new HttpError(400, 'Obrázek podpisu je příliš velký.');
    }
    const signerName = typeof payload.signerName === 'string' ? payload.signerName.trim().slice(0, 120) : '';
    const signedAt = new Date().toISOString();
    const signatureHash = crypto
      .createHash('sha256')
      .update(JSON.stringify({ companyId, requestId, actorUserId, signerName, signatureDataUrl, signedAt }))
      .digest('hex');

    const result = await signaturesRepo.signRequest(companyId, requestId, {
      signatureDataUrl,
      signatureHash,
      signerName
    });
    const updated = result.rows[0];
    if (!updated) {
      throw new HttpError(404, 'Podpisová žádost nebyla nalezena.');
    }
    const notifyIds = [updated.signerId, actorUserId].filter(Boolean);
    if (notifyIds.length) {
      try {
        await notificationsService.createForUsers(notifyIds, {
          title: 'Dokument podepsán',
          body: `Podpisová žádost ${requestId} byla podepsána (${signerName || 'uživatel'}).`,
          type: 'SIGNATURE_COMPLETED',
          data: { requestId, signatureHash }
        });
      } catch {
        // Notifikace nesmí blokovat dokončení podpisu
      }
    }
    return updated;
  }
};
