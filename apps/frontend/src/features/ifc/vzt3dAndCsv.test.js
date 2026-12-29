import { describe, it, expect } from 'vitest';
import { buildVztElementGroup, inferDuctType } from './vzt3dGeometry.js';
import { BUILTIN_OFFLINE_CSV_PRESETS, parseVztCsvTo3DElements } from './vztBomCsvImporter.js';
import { deleteOfflineScene, listOfflineScenes, loadActiveOfflineScene, saveActiveOfflineScene, saveNamedOfflineScene } from './ifcOfflineStore.js';

function countVertices(group) {
  let total = 0;
  group.traverse((obj) => {
    if (obj.isMesh && obj.geometry?.attributes?.position) {
      total += obj.geometry.attributes.position.count;
    }
  });
  return total;
}

describe('vzt3dGeometry — reálné tvary kolen, T-kusů, přechodů a armatur (žádné kostky)', () => {
  it('vykreslí hranaté i kruhové koleno 90°/45° jako zakřivenou geometrii s přírubami (ne 24-vrcholovou kostku)', () => {
    const rectElbow = buildVztElementGroup({
      guid: 'e1', discipline: 'VZT', ductType: 'ELBOW_90', shape: 'RECTANGULAR',
      widthMm: 150, heightMm: 200, bendRadiusMm: 150
    }, { baseColor: 0x38bdf8 });
    const roundElbow = buildVztElementGroup({
      guid: 'e2', discipline: 'VZT', ductType: 'ELBOW_90', shape: 'ROUND',
      diameterMm: 180, bendRadiusMm: 180
    }, { baseColor: 0x38bdf8 });

    expect(countVertices(rectElbow)).toBeGreaterThan(100);
    expect(countVertices(roundElbow)).toBeGreaterThan(200);
  });

  it('sestaví hranato-kulatý přechod (400×300 -> Ø315), T-kus s větví, klapku BSK, tlumič SD, výustku i etážku', () => {
    const types = [
      { ductType: 'REDUCER', shape: 'RECTANGULAR', widthMm: 400, heightMm: 300, targetShape: 'ROUND', targetDiameterMm: 315, lengthMm: 500 },
      { ductType: 'TEE', shape: 'RECTANGULAR', widthMm: 200, heightMm: 150, branchShape: 'RECTANGULAR', branchWidthMm: 200, branchHeightMm: 150, lengthMm: 400, branchOffsetMm: 200 },
      { ductType: 'TEE', shape: 'ROUND', diameterMm: 315, branchShape: 'ROUND', branchDiameterMm: 200, lengthMm: 600 },
      { ductType: 'DAMPER', shape: 'RECTANGULAR', widthMm: 600, heightMm: 400, lengthMm: 260 },
      { ductType: 'SILENCER', shape: 'ROUND', diameterMm: 160, lengthMm: 900 },
      { ductType: 'DIFFUSER', shape: 'ROUND', diameterMm: 160, lengthMm: 250 },
      { ductType: 'OFFSET', shape: 'RECTANGULAR', widthMm: 400, heightMm: 250, lengthMm: 700 },
      { ductType: 'END_CAP', shape: 'RECTANGULAR', widthMm: 300, heightMm: 200, lengthMm: 150 }
    ];
    for (const item of types) {
      const grp = buildVztElementGroup({ guid: item.ductType, discipline: 'VZT', ...item }, { baseColor: 0x0ea5e9 });
      expect(countVertices(grp)).toBeGreaterThan(24);
    }
    expect(inferDuctType({ name: 'Přívod V1 - Oblouk 90° 630x400' })).toBe('ELBOW_90');
    expect(inferDuctType({ name: 'Odtah V2 - Oblouk 45° d315' })).toBe('ELBOW_45');
  });
});

describe('vztBomCsvImporter — oba formáty CSV (4-sloupcový výkaz i 9-sloupcový BOM)', () => {
  it('načte výkaz z kalkulačky včetně poloměru kolena a rozměrů větve T-kusu', () => {
    const res = parseVztCsvTo3DElements(BUILTIN_OFFLINE_CSV_PRESETS[0].csv, { fileName: 'vzt-vykaz-materialu (1).csv' });
    expect(res.elements.length).toBe(11);
    const elbowRect = res.elements.find((e) => e.ductType === 'ELBOW_90' && e.shape === 'RECTANGULAR');
    const elbowRound = res.elements.find((e) => e.ductType === 'ELBOW_90' && e.shape === 'ROUND');
    const tee = res.elements.find((e) => e.ductType === 'TEE');

    expect(elbowRect.bendRadiusMm).toBe(150);
    expect(elbowRound.diameterMm).toBe(180);
    expect(elbowRound.bendRadiusMm).toBe(180);
    expect(tee).toMatchObject({ widthMm: 200, heightMm: 150, branchWidthMm: 200, branchHeightMm: 150, lengthMm: 400, branchOffsetMm: 200 });
  });

  it('načte 9-sloupcový BOM včetně přechodu 400×300 -> Ø315, T-kusu Ø315 -> Ø200 a oddělí montážní materiál', () => {
    const res = parseVztCsvTo3DElements(BUILTIN_OFFLINE_CSV_PRESETS[1].csv, { fileName: 'vzt-vypis-materialu.csv' });
    expect(res.elements.length).toBeGreaterThan(50);
    expect(res.mountingNotes.length).toBe(5);

    const reducer = res.elements.find((e) => e.ductType === 'REDUCER');
    expect(reducer).toMatchObject({ shape: 'RECTANGULAR', widthMm: 400, heightMm: 300, targetShape: 'ROUND', targetDiameterMm: 315 });

    const roundTee = res.elements.find((e) => e.ductType === 'TEE' && e.shape === 'ROUND');
    expect(roundTee).toMatchObject({ diameterMm: 315, branchShape: 'ROUND', branchDiameterMm: 200 });
  });

  it('uloží, načte a smaže offline 3D scénu v localStorage bez sítě', () => {
    const sample = parseVztCsvTo3DElements(BUILTIN_OFFLINE_CSV_PRESETS[0].csv);
    expect(saveActiveOfflineScene({ elements: sample.elements, name: 'Test offline' })).toBe(true);
    expect(loadActiveOfflineScene()?.elements?.length).toBe(sample.elements.length);

    const saved = saveNamedOfflineScene({ id: 'off-test', name: 'Scéna A', elements: sample.elements });
    expect(saved.some((s) => s.id === 'off-test')).toBe(true);
    expect(listOfflineScenes().some((s) => s.id === 'off-test')).toBe(true);
    expect(deleteOfflineScene('off-test').some((s) => s.id === 'off-test')).toBe(false);
  });
});
