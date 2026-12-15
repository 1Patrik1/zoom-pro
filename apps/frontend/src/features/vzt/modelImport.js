const UNIT_TO_M = { mm: 0.001, cm: 0.01, m: 1, inch: 0.0254, ft: 0.3048 };

export async function importEngineeringFile(file, units = 'mm') {
  const ext = file.name.split('.').pop()?.toLowerCase();
  let imported;

  if (ext === 'pdf') {
    const { parsePdf } = await import('./modelImportPdf.js');
    imported = await parsePdf(file);
  } else if (ext === 'dxf') {
    const { parseDxf } = await import('./modelImportDxf.js');
    imported = parseDxf(await file.text());
  } else if (['step', 'stp', 'iges', 'igs', 'brep'].includes(ext)) {
    const { parseCad } = await import('./modelImportCad.js');
    imported = await parseCad(file, ext, units);
  } else {
    const { parseMesh } = await import('./modelImportMesh.js');
    imported = await parseMesh(file, ext);
  }

  if (ext !== 'pdf') imported.object.scale.setScalar(ext === 'glb' || ext === 'gltf' ? 1 : (UNIT_TO_M[units] || UNIT_TO_M.mm));
  imported.object.name ||= file.name;
  imported.object.userData.importName = file.name;
  return imported;
}

export const ENGINEERING_UNITS = UNIT_TO_M;
