import { describe, it, expect } from 'vitest';
import { parseVoiceDailyLog, translateHvacCzToDe, renderBautagebuchHtml } from './bilingual-log-parser.js';

describe('bilingual-log-parser (Sprint 4B)', () => {
  it('translates key HVAC/TZB terms from CZ to DE', () => {
    const de = translateHvacCzToDe('Hala B, namontováno potrubí a koleno, chybí přechod');
    expect(de).toContain('Halle');
    expect(de).toContain('montiert');
    expect(de).toContain('Bogen');
    expect(de).toContain('fehlt');
  });

  it('parses voice dictation into work, missing material and collisions', () => {
    const res = parseVoiceDailyLog('Hala B, namontováno 18 m potrubí, chybí 2 přechody, kříží nás voda');
    expect(res.ok).toBe(true);
    expect(res.zones.length).toBeGreaterThan(0);
    expect(res.missingMaterial.length).toBe(1);
    expect(res.collisions.length).toBe(1);
  });

  it('renders bilingual Bautagebuch HTML report safely', () => {
    const html = renderBautagebuchHtml({
      companyName: 'Zoom Pro s.r.o.',
      projectName: 'Berlin <Hala 1>',
      logs: [{ logDate: '2026-12-18T10:00:00Z', weather: 'Jasno 5°C', content: 'Namontováno potrubí' }]
    });
    expect(html).toContain('Stavební deník / Bautagebuch');
    expect(html).toContain('Berlin &lt;Hala 1&gt;');
    expect(html).toContain('montiert');
  });
});
