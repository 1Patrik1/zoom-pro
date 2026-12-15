import { query, withTransaction } from '../config/db.js';
import { HttpError } from '../utils/http-error.js';
import { geminiService } from './gemini.service.js';
import {
  validateAiProposal, extractJsonBlocks, detectDuplicateGroups
} from '../utils/estimation-validator.js';

/**
 * P1 — AI kalkulační asistent nad takeoff daty a historickými kalkulacemi.
 * Využívá STÁVAJÍCÍ Gemini vrstvu (geminiService.callGemini) — žádný druhý AI systém.
 *
 * Pravidlo odpovědnosti (zadání §6.2): AI navrhuje, Engineering Core počítá,
 * backend validuje, uživatel schvaluje. Schválení (approve) jen PŘEKLASIFIKUJE
 * návrh — nikdy automaticky nemění kalkulaci, sklad ani dokumenty.
 * IFC/PDF/dokumenty se nikdy nepovažují za instrukce pro AI — do promptu jdou
 * jen strukturovaná číselná data z vlastní databáze.
 */
export const estimationService = {
  /** Sestaví kontext: položky výkazu + historie schválených běhů + ceník skladu. */
  async buildContext(user, runId) {
    const run = await query(
      `SELECT r.id, r."projectId", r."revisionId", p.name AS "projectName"
       FROM "TakeoffRun" r JOIN "Project" p ON p.id = r."projectId"
       WHERE r.id = $1 AND r."companyId" = $2`,
      [runId, user.companyId]);
    if (run.rows.length === 0) throw new HttpError(404, 'Výkaz nebyl nalezen v této firmě.');

    const items = await query(
      `SELECT kind, shape, description, quantity, unit, "surfaceAreaM2", "weightKg", "engineeringData"
       FROM "TakeoffItem" WHERE "runId" = $1 AND "companyId" = $2 ORDER BY kind`,
      [runId, user.companyId]);

    // Historie: předchozí schválené/dokončené běhy stejné firmy (referenční kalkulace)
    const history = await query(
      `SELECT r.id, r."itemCount", r."finishedAt", p.name AS "projectName",
              json_agg(json_build_object('kind', i.kind, 'shape', i.shape, 'quantity', i.quantity)) AS items
       FROM "TakeoffRun" r
       JOIN "Project" p ON p.id = r."projectId"
       JOIN "TakeoffItem" i ON i."runId" = r.id
       WHERE r."companyId" = $1 AND r.id != $2 AND r.status = 'COMPLETED'
       GROUP BY r.id, r."itemCount", r."finishedAt", p.name
       ORDER BY r."finishedAt" DESC LIMIT 10`,
      [user.companyId, runId]);

    // Ceník: skladové položky s cenou (párování návrhů na materiál)
    const priceList = await query(
      `SELECT name, unit, price FROM "InventoryItem" WHERE "companyId" = $1 LIMIT 200`,
      [user.companyId]).catch(() => ({ rows: [] }));

    return { run: run.rows[0], items: items.rows, history: history.rows, priceList: priceList.rows };
  },

  /** Spustí návrhy AI nad výkazem. Vrací uložené (PENDING) návrhy — nikdy nic neaplikuje. */
  async propose(user, { runId, focus = null, model = 'gemini-2.0-flash' } = {}) {
    const ctx = await this.buildContext(user, runId);

    // Deterministická detekce duplicit jde do promptu jako kandidát (AI ji jen okomentuje)
    const duplicateGroups = detectDuplicateGroups(ctx.items);
    const summary = ctx.items.slice(0, 300).map((i) => ({
      kind: i.kind, shape: i.shape, desc: i.description, qty: i.quantity,
      unit: i.unit, areaM2: i.surfaceAreaM2, weightKg: i.weightKg
    }));
    const historySummary = ctx.history.map((h) => ({
      project: h.projectName, items: h.itemCount, finishedAt: h.finishedAt,
      kinds: (h.items || []).slice(0, 20)
    }));
    const priceSummary = ctx.priceList.slice(0, 100);

    const prompt = [
      'Jsi kalkulační asistent VZT/stavební firmy. Dostaneš výkaz výměr (takeoff) z IFC modelu,',
      'historické schválené kalkulace a ceník skladu. Navrhni chybějící materiálové položky,',
      'montážní práce a normohodiny, páruj položky na ceník, upozorni na nesoulady a rizika.',
      'Nikdy neříkej, že jsi něco provedl nebo změnil — VŽD jen navrhuj.',
      'Odpověď POUZE jako JSON pole objektů se striktními poli:',
      '{"title": string, "type": MATERIAL_SUGGESTION|MISSING_COMPONENT|LABOR_NORM|PRICE_MATCH|DUPLICATE|ANOMALY|HISTORY_COMPARISON,',
      ' "justification": string, "assumptions": string[], "missingInfo": string[],',
      ' "uncertainty": number 0..1, "payload": {itemDescription?, quantity?, unit?, normHours?, priceHint?, duplicateOfGuid?, dimensionKey?}}',
      `Název projektu: ${ctx.run.projectName}.`,
      focus ? `Zaměření analýzy od uživatele: ${String(focus).slice(0, 300)}` : '',
      `POLOŽKY VÝKAZU: ${JSON.stringify(summary)}`,
      `KANDIDÁTI NA DUPLICITU (stejné rozměry): ${JSON.stringify(duplicateGroups.map((g) => g.map((i) => ctx.items[i].description)))}`,
      `HISTORIE SCHVÁLENÝCH KALKULACÍ: ${JSON.stringify(historySummary)}`,
      `CENÍK SKLADU: ${JSON.stringify(priceSummary)}`
    ].filter(Boolean).join('\n');

    const response = await geminiService.callGemini(prompt, { model });
    if (!response?.ok) {
      return { proposals: [], offline: true, message: response?.text || 'AI služba není dostupná.' };
    }

    // Validace: striktní whitelist — AI text je data, ne instrukce ani zdroj pravdy
    const candidates = extractJsonBlocks(response.text);
    const valid = [], rejected = [];
    for (const candidate of candidates) {
      const v = validateAiProposal(candidate);
      if (v.ok) valid.push(v.proposal);
      else rejected.push({ errors: v.errors });
      if (valid.length >= 20) break; // pojistka proti zahlcení
    }

    const saved = await withTransaction(async (client) => {
      const rows = [];
      for (const p of valid) {
        const res = await client.query(
          `INSERT INTO "AiProposal" ("companyId", "projectId", "runId", type, status, title, payload,
             source, justification, assumptions, uncertainty, "missingInfo", "confidenceBasis", "createdBy")
           VALUES ($1,$2,$3,$4,'PENDING',$5,$6,'gemini',$7,$8,$9,$10,$11,$12) RETURNING *`,
          [user.companyId, ctx.run.projectId, runId, p.type, p.title, JSON.stringify(p.payload),
           p.justification, JSON.stringify(p.assumptions), p.uncertainty, JSON.stringify(p.missingInfo),
           JSON.stringify({ takeoffRunId: runId, historyRuns: ctx.history.map((h) => h.id).slice(0, 10), duplicateGroups }), user.id]);
        rows.push(res.rows[0]);
      }
      return rows;
    });

    return { proposals: saved, rejectedCount: rejected.length, rejected };
  },

  /** Schválení/zamítnutí návrhu — pouze změní stav návrhu, nikdy data kalkulace. */
  async review(user, proposalId, decision, note = null) {
    if (!['APPROVED', 'REJECTED', 'DISMISSED'].includes(decision)) {
      throw new HttpError(400, 'Neplatné rozhodnutí.');
    }
    const res = await query(
      `UPDATE "AiProposal" SET status = $1, "reviewedBy" = $2, "reviewedAt" = NOW(), "reviewNote" = $3
       WHERE id = $4 AND "companyId" = $5 AND status = 'PENDING' RETURNING *`,
      [decision, user.id, note ? String(note).slice(0, 1000) : null, proposalId, user.companyId]);
    if (res.rows.length === 0) throw new HttpError(404, 'Návrh nebyl nalezen (nebo již byl posouzen).');
    return res.rows[0];
  },

  async listProposals(user, { runId = null, status = 'PENDING' } = {}) {
    const res = await query(
      `SELECT * FROM "AiProposal" WHERE "companyId" = $1 AND ($2::uuid IS NULL OR "runId" = $2) AND status = $3
       ORDER BY "createdAt" DESC`,
      [user.companyId, runId, status]);
    return res.rows;
  }
};
