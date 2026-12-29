import { describe, it, expect } from 'vitest';
import { validators } from './request-validators.js';
import { classifyGeminiHttpError } from '../services/plan-zone-ai.service.js';

describe('plan zone AI validator & error classification', () => {
  it('validuje data:image payload a zamítne neplatný vstup', () => {
    expect(validators.planZoneAnalyze({
      imageDataUrl: 'data:image/jpeg;base64,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      scaleDenom: 100,
      zoneWidthM: 4.5,
      zoneHeightM: 3.2,
      vectorTexts: ['ZUL 500x300']
    })).toEqual([]);

    expect(validators.planZoneAnalyze({ imageDataUrl: 'https://evil.example/img.png' }).length).toBeGreaterThan(0);
  });

  it('správně rozliší HTTP chyby Gemini API bez úniku klíče', () => {
    expect(classifyGeminiHttpError(401).code).toBe('INVALID_API_KEY');
    expect(classifyGeminiHttpError(403).code).toBe('INVALID_API_KEY');
    expect(classifyGeminiHttpError(402).code).toBe('BILLING_EXHAUSTED');
    expect(classifyGeminiHttpError(429).code).toBe('QUOTA_EXCEEDED');
  });
});
