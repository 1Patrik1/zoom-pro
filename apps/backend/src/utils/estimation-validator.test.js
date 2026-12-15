import { describe, expect, it } from 'vitest';
import {
  validateAiProposal, extractJsonBlocks, detectDuplicateGroups, PROPOSAL_TYPES
} from './estimation-validator.js';

describe('AI návrhy — whitelist validace (pravidlo odpovědnosti §6.2)', () => {
  it('úplný návrh projde a pole mimo whitelist se zahodí', () => {
    const r = validateAiProposal({
      title: 'Doplnit lopatku 250/150', type: 'MISSING_COMPONENT',
      justification: 'Výkaz nemá žádnou lopatku na větvi V2, ale končí volným koncem.',
      payload: { itemDescription: 'Lopatka 250/150', quantity: 1, normHours: 1.5, evilField: 'DROP ME' },
      assumptions: ['Koncová větev vyžaduje regulaci'], missingInfo: ['Chybí typ lopatky (manuální/motorová)'],
      uncertainty: 0.4, adminNote: 'Tohle nemá v návrhu co dělat'
    });
    expect(r.ok).toBe(true);
    expect(r.proposal.payload.itemDescription).toBe('Lopatka 250/150');
    expect(r.proposal.payload.evilField).toBeUndefined();
    expect(r.proposal.adminNote).toBeUndefined();
    expect(r.proposal.uncertainty).toBeCloseTo(0.4, 9);
    expect(r.proposal.assumptions).toHaveLength(1);
  });

  it('bez odůvodnění a s neznámým typem bezpečně odmítne', () => {
    const r = validateAiProposal({ title: 'Něco', type: 'NOT_A_TYPE' });
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.includes('justification'))).toBe(true);
    expect(r.errors.some((e) => e.includes('type musí být'))).toBe(true);
  });

  it('uncertainty mimo [0,1] se ořízne, ne-validní texty zahodí', () => {
    const r = validateAiProposal({
      title: 'X'.repeat(500), type: 'LABOR_NORM', justification: 'odůvodnění', uncertainty: 7,
      assumptions: [123, null, 'platný předpoklad']
    });
    expect(r.ok).toBe(true);
    expect(r.proposal.uncertainty).toBe(1);
    expect(r.proposal.assumptions).toEqual(['platný předpoklad']);
  });

  it('množství/normohodiny mimo rozsah se zahodí (negativní i obří)', () => {
    const r = validateAiProposal({
      title: 'Materiál', type: 'MATERIAL_SUGGESTION', justification: 'dle ceníku',
      payload: { quantity: -5, normHours: 1e12, priceHint: 129.9 }
    });
    expect(r.ok).toBe(true);
    expect(r.proposal.payload.quantity).toBeUndefined();
    expect(r.proposal.payload.normHours).toBeUndefined();
    expect(r.proposal.payload.priceHint).toBe(129.9);
  });
});

describe('extrakce JSON z odpovědi AI', () => {
  it('vytáhne objekt z ```json fence i z holého textu, odolá textovému smetí', () => {
    const fenced = 'Návrh:\n```json\n[{"title":"A","type":"DUPLICATE","justification":"x"}]\n```';
    expect(extractJsonBlocks(fenced)).toHaveLength(1);
    const plain = 'Front {"title":"B","type":"ANOMALY","justification":"y"} back';
    expect(extractJsonBlocks(plain)[0].title).toBe('B');
    expect(extractJsonBlocks('úplný nesmysl bez JSON')).toEqual([]);
    expect(extractJsonBlocks(null)).toEqual([]);
  });

  it('nevalidní JSON blok přeskočí (nikdy nehází výjimku)', () => {
    expect(extractJsonBlocks('```json\n{"title": broken\n```')).toEqual([]);
  });
});

describe('detekce duplicit — deterministická, bez AI', () => {
  it('seskupí položky se shodným podpisem rozměrů', () => {
    const items = [
      { kind: 'DUCT_SEGMENT', shape: 'ROUND', diameterMm: 200, lengthMm: 1000 },
      { kind: 'DUCT_SEGMENT', shape: 'ROUND', diameterMm: 200, lengthMm: 1000 },
      { kind: 'DUCT_SEGMENT', shape: 'ROUND', diameterMm: 250, lengthMm: 1000 },
      { kind: 'DUCT_FITTING', shape: 'RECT', widthMm: 500, heightMm: 300, lengthMm: 0 },
      { kind: 'DUCT_FITTING', shape: 'RECT', widthMm: 500, heightMm: 300, lengthMm: 0 }
    ];
    const groups = detectDuplicateGroups(items);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toEqual([0, 1]);
    expect(groups[1]).toEqual([3, 4]);
  });

  it('unikátní položky nedají žádnou skupinu', () => {
    expect(detectDuplicateGroups([{ kind: 'DUCT_SEGMENT', shape: 'ROUND', diameterMm: 200, lengthMm: 500 }])).toEqual([]);
    expect(detectDuplicateGroups([])).toEqual([]);
  });

  it('všechny podporované typy návrhů jsou definované', () => {
    expect(PROPOSAL_TYPES).toContain('PRICE_MATCH');
    expect(PROPOSAL_TYPES).toContain('HISTORY_COMPARISON');
  });
});
