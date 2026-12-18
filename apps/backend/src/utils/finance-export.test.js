import { describe, it, expect } from 'vitest';
import {
  computeProjectMargin,
  renderIsdocXml,
  renderPohodaXml,
  generatePortalToken,
  hashPortalToken,
  renderClientPortalHtml
} from './finance-export.js';

describe('finance-export (Sprint 4D)', () => {
  it('computes healthy project margin accurately', () => {
    const m = computeProjectMargin({ budget: 100000, invoicedRevenue: 120000, materialCost: 50000, laborCost: 30000 });
    expect(m.totalCost).toBe(80000);
    expect(m.grossProfit).toBe(40000);
    expect(m.marginPct).toBe(33.3);
    expect(m.health).toBe('HEALTHY');
  });

  it('renders valid ISDOC 6.0.2 XML and escapes special chars', () => {
    const xml = renderIsdocXml({ invoiceNumber: '2026-001', clientName: 'A & B', amount: 1000, amountVat: 210, amountTotal: 1210 });
    expect(xml).toContain('version="6.0.2"');
    expect(xml).toContain('A &amp; B');
    expect(xml).toContain('<PayableAmount>1210.00</PayableAmount>');
  });

  it('renders Pohoda XML datapack', () => {
    const xml = renderPohodaXml({ invoiceNumber: '2026-002', amount: 500, amountVat: 105, amountTotal: 605 });
    expect(xml).toContain('stormware.cz/schema/version_2/data.xsd');
    expect(xml).toContain('<typ:priceHighSum>605.00</typ:priceHighSum>');
  });

  it('generates and hashes portal tokens deterministically', () => {
    const t = generatePortalToken();
    expect(t.length).toBeGreaterThan(20);
    expect(hashPortalToken(t)).toHaveLength(64);
    expect(hashPortalToken(t)).toBe(hashPortalToken(t));
  });

  it('renders read-only client portal HTML safely without internal costs', () => {
    const html = renderClientPortalHtml({ project: { name: 'Hala <1>', status: 'OPEN' }, protocols: [], logsCount: 4 });
    expect(html).toContain('Hala &lt;1&gt;');
    expect(html).toContain('Read-Only');
  });
});
