import { describe, expect, it, vi } from 'vitest';
import { classifyAnnotationText } from './planAnnotations.js';
import { OCR_MIN_CONFIDENCE, extractAnnotationsViaOcr, mapOcrLinesToPlanHits, convertPlanMarkersTo3DElements, calibratePlanUnderlay } from './plan2dTo3d.js';

describe('OCR pipeline — klasifikace a mapování anotací rasterových výkresů', () => {
  it('klasifikuje texty anotací stejně jako vektorová cesta (DXF i OCR sdílí logiku)', () => {
    expect(classifyAnnotationText('VZT Ø400')).toMatchObject({ shape: 'round', diameterMm: 400 });
    expect(classifyAnnotationText('500 x 300')).toMatchObject({ shape: 'rect', widthMm: 500, heightMm: 300 });
    expect(classifyAnnotationText('VLH +2.800')).toMatchObject({ type: 'mounting', m: 2.8 });
    expect(classifyAnnotationText('VÝŠKA STROPU 3.50')).toMatchObject({ type: 'ceiling', m: 3.5 });
    expect(classifyAnnotationText('1. NP')).toMatchObject({ type: 'story', lvl: 1 });
    expect(classifyAnnotationText('SLoup Ø500')).toMatchObject({ type: 'column', num: 500 });
    expect(classifyAnnotationText('návrh: Ing. Novák')).toBeNull();
  });

  it('mapuje OCR řádky z pixelů obrazu na metráž plánu se shodnou orientací os', () => {
    const res = mapOcrLinesToPlanHits([
      { text: 'Ø400', px: 1200, py: 300 },   // vpravo nahoře
      { text: 'VLH +2.800', px: 400, py: 500 },
      { text: 'VÝŠKA STROPU 3.20', px: 200, py: 100 },
      { text: 'SLoup Ø500', px: 800, py: 800 },
      { text: 'SLoup Ø80', px: 900, py: 810 },  // pod 100 mm — není sloup
      { text: '2. NP', px: 1500, py: 900 },
    ], { widthM: 16, depthM: 10, imgW: 1600, imgH: 1000 });

    // střed obrazu (800,500) → plán (0,0); osa Z je negace Y
    const duct = res.ducts[0];
    expect(duct).toBeDefined();
    expect(duct.shape).toBe('round');
    expect(duct.diameterMm).toBe(400);
    expect(duct.x).toBeCloseTo(4, 6);
    expect(duct.z).toBeCloseTo(2, 6);
    expect(res.mounts[0].valueM).toBe(2.8);
    expect(res.mounts[0].x).toBeCloseTo(-4, 6);
    expect(res.mounts[0].z).toBeCloseTo(0, 6);
    expect(res.ceiling.valueM).toBe(3.2);
    expect(res.columns).toHaveLength(1);
    expect(res.columns[0].hit.num).toBe(500);
    expect(res.hits.find((h) => h.hit.type === 'story').hit.lvl).toBe(2);
  });

  it('předá OCR anotace markerové trase: rozměr od nejbližší, výšku montáže od začátku úseku', () => {
    const ctx = {
      ducts: [{ shape: 'round', diameterMm: 400, widthMm: null, heightMm: null, x: 1.5, z: 0.2 }],
      mounts: [{ valueM: 2.8, x: 0.1, z: 0.1 }],
      levels: [],
    };
    const elems = convertPlanMarkersTo3DElements([
      { positionX: 0.5, positionY: 0.5 },
      { positionX: 0.7, positionY: 0.5 },
    ], { widthM: 16, depthM: 10, discipline: 'VZT', elevationM: 2.5, annotationContext: ctx });

    expect(elems).toHaveLength(1);
    expect(elems[0].shape).toBe('ROUND');
    expect(elems[0].diameterMm).toBe(400);
    expect(elems[0].y).toBe(2.8);
  });

  it('bez OCR kontextu zachová původní chování (výchozí profil disciplíny a výška volby)', () => {
    const elems = convertPlanMarkersTo3DElements([
      { positionX: 0.2, positionY: 0.5 },
      { positionX: 0.5, positionY: 0.5 },
    ], { widthM: 16, depthM: 10, discipline: 'VZT', elevationM: 2.5, annotationContext: { ducts: [], mounts: [], levels: [] } });

    expect(elems).toHaveLength(1);
    expect(elems[0].shape).toBe('RECTANGULAR');
    expect(elems[0].widthMm).toBe(500);
    expect(elems[0].heightMm).toBe(300);
    expect(elems[0].y).toBe(2.5);
  });

  it('kalibruje měřítko podkladu podle úseku A–B a uloží calibratedPxPerM do planInfo', () => {
    const underlay = { pixelWidth: 1600, pixelHeight: 1000, widthM: 18, depthM: 11.25 };
    const out = calibratePlanUnderlay(underlay, {
      ptA: { x: 200, y: 500 },
      ptB: { x: 800, y: 500 }, // 600 px = 6 m => 100 px/m => 16×10 m
      realLengthM: 6,
      planInfo: { ocrApplied: true },
    });
    expect(out.calibratedPxPerM).toBe(100);
    expect(out.underlay.widthM).toBe(16);
    expect(out.underlay.depthM).toBe(10);
    expect(out.underlay.calibratedPxPerM).toBe(100);
    expect(out.planInfo.calibratedPxPerM).toBe(100);
    expect(out.planInfo.ocrApplied).toBe(true);
    expect(() => calibratePlanUnderlay(underlay, { ptA: { x: 10, y: 10 }, ptB: { x: 10, y: 10 }, realLengthM: 5 })).toThrow();
    expect(() => calibratePlanUnderlay(underlay, { ptA: { x: 0, y: 0 }, ptB: { x: 100, y: 0 }, realLengthM: 0 })).toThrow();
  });

  it('používá konstantu OCR_MIN_CONFIDENCE a podporuje volbu ces s fallbackem na eng', async () => {
    expect(OCR_MIN_CONFIDENCE).toBe(40);
    const recognize = vi.fn().mockResolvedValue({
      data: {
        words: [
          { text: 'SLoup', confidence: OCR_MIN_CONFIDENCE + 10, bbox: { x0: 10, y0: 10, x1: 60, y1: 30 } },
          { text: 'šum', confidence: OCR_MIN_CONFIDENCE - 5, bbox: { x0: 80, y0: 10, x1: 110, y1: 30 } },
        ],
      },
    });
    const terminate = vi.fn().mockResolvedValue(undefined);
    const createWorker = vi.fn()
      .mockRejectedValueOnce(new Error('ces traineddata offline'))
      .mockResolvedValueOnce({ recognize, terminate });

    const prevTesseract = window.Tesseract;
    window.Tesseract = { createWorker };
    try {
      const res = await extractAnnotationsViaOcr('data:image/png;base64,AA==', { includeCzech: true });
      expect(createWorker).toHaveBeenNthCalledWith(1, 'eng+ces', 1, expect.any(Object));
      expect(createWorker).toHaveBeenNthCalledWith(2, 'eng', 1, expect.any(Object));
      expect(res.wordCount).toBe(1);
      expect(res.lines[0].text).toBe('SLoup');
      expect(terminate).toHaveBeenCalledTimes(1);
    } finally {
      window.Tesseract = prevTesseract;
    }
  });
});
