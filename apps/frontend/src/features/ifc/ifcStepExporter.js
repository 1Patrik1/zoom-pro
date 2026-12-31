import { inferDuctType } from './vzt3dGeometry.js';

const IFC_B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

/** Deterministický validní 22-znakový IFC GlobalId z libovolného řetězce. */
export function makeIfcGlobalId(seed = '') {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const str = String(seed || Math.random());
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i += 1) {
    h1 = Math.imul(h1 ^ (i + 17), 0x27d4eb2d) >>> 0;
    h2 = Math.imul(h2 ^ h1, 0x165667b1) >>> 0;
    bytes[i] = (h1 ^ (h2 >>> (i % 8))) & 0xff;
  }
  // Převod 128 bitů na 22 base64 znaků dle specifikace buildingSMART
  let out = IFC_B64[(bytes[0] >> 2) & 0x03];
  let acc = bytes[0] & 0x03;
  let bits = 2;
  for (let i = 1; i < 16; i += 1) {
    acc = (acc << 8) | bytes[i];
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      out += IFC_B64[(acc >> bits) & 0x3f];
    }
  }
  if (bits > 0) out += IFC_B64[(acc << (6 - bits)) & 0x3f];
  return out.slice(0, 22).padEnd(22, '0');
}

function escStep(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "''")
    .trim();
}

function fmt(num, digits = 4) {
  const n = Number(num);
  if (!Number.isFinite(n)) return '0.';
  const s = n.toFixed(digits).replace(/\.?0+$/, '');
  return s.includes('.') ? s : `${s}.`;
}

function resolveIfcEntity(el, ductType) {
  const disc = String(el.discipline || 'VZT').toUpperCase();
  if (disc === 'STRUKTURA') return { entity: 'IFCWALL', predefined: '.NOTDEFINED.' };
  if (disc === 'VODA' || disc === 'TOPENI') {
    return ductType === 'STRAIGHT' || ductType === 'RISER'
      ? { entity: 'IFCPIPESEGMENT', predefined: '.RIGIDSEGMENT.' }
      : { entity: 'IFCPIPEFITTING', predefined: '.BEND.' };
  }
  if (disc === 'ELEKTRO') return { entity: 'IFCCABLECARRIERSEGMENT', predefined: '.CABLETRAYSEGMENT.' };

  if (ductType === 'DAMPER') return { entity: 'IFCDAMPER', predefined: '.BALANCINGDAMPER.' };
  if (ductType === 'SILENCER') return { entity: 'IFCDUCTSILENCER', predefined: '.FLATOVAL.' };
  if (ductType === 'DIFFUSER') return { entity: 'IFCAIRTERMINAL', predefined: '.DIFFUSER.' };
  if (ductType === 'STRAIGHT' || ductType === 'RISER') {
    return { entity: 'IFCDUCTSEGMENT', predefined: '.RIGIDSEGMENT.' };
  }
  const map = {
    ELBOW_90: '.BEND.',
    ELBOW_45: '.BEND.',
    ELBOW_90_UP: '.BEND.',
    ELBOW_90_DOWN: '.BEND.',
    ELBOW_45_UP: '.BEND.',
    ELBOW_45_DOWN: '.BEND.',
    TEE: '.JUNCTION.',
    REDUCER: '.TRANSITION.',
    OFFSET: '.BEND.',
    END_CAP: '.EXIT.'
  };
  return { entity: 'IFCDUCTFITTING', predefined: map[ductType] || '.NOTDEFINED.' };
}

/**
 * Vygeneruje validní IFC4 STEP soubor (ISO-10303-21) z pole 3D elementů Zoom-Pro.
 * Souřadnicová konverze: Three.js (X, Y-up, Z) -> BIM IFC (X, Y=-Z, Z=Y).
 */
export function exportElementsToIfcStep(elements = [], {
  projectName = 'Zoom-Pro VZT BIM Model',
  buildingName = 'Objekt VZT',
  storeyName = '1.NP',
  author = 'Zoom-Pro BIM'
} = {}) {
  const list = (Array.isArray(elements) ? elements : []).filter(Boolean);
  const nowIso = new Date().toISOString().replace(/\.\d+Z$/, '');
  const lines = [];
  let seq = 1;
  const add = (expr) => {
    const id = seq++;
    lines.push(`#${id}=${expr};`);
    return `#${id}`;
  };

  // Základní kontext, jednotky a prostorová hierarchie
  const person = add(`IFCPERSON($,'${escStep(author)}',$,$,$,$,$,$)`);
  const org = add(`IFCORGANIZATION($,'Zoom-Pro',$,$,$)`);
  const personOrg = add(`IFCPERSONANDORGANIZATION(${person},${org},$)`);
  const app = add(`IFCAPPLICATION(${org},'1.0','Zoom-Pro BIM','ZOOMPRO')`);
  const ownerHist = add(`IFCOWNERHISTORY(${personOrg},${app},$,.NOCHANGE.,$,$,$,${Math.floor(Date.now() / 1000)})`);

  const uLen = add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)');
  const uArea = add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)');
  const uVol = add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)');
  const uMass = add('IFCSIUNIT(*,.MASSUNIT.,.KILO.,.GRAM.)');
  const uAngle = add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)');
  const units = add(`IFCUNITASSIGNMENT((${uLen},${uArea},${uVol},${uMass},${uAngle}))`);

  const origin = add('IFCCARTESIANPOINT((0.,0.,0.))');
  const dirZ = add('IFCDIRECTION((0.,0.,1.))');
  const dirX = add('IFCDIRECTION((1.,0.,0.))');
  const worldPlacement = add(`IFCAXIS2PLACEMENT3D(${origin},${dirZ},${dirX})`);
  const geomCtx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${worldPlacement},$)`);
  const bodySubCtx = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${geomCtx},$,.MODEL_VIEW.,$)`);

  const project = add(`IFCPROJECT('${makeIfcGlobalId(`PRJ:${projectName}`)}',${ownerHist},'${escStep(projectName)}',$,$,$,$,(${geomCtx}),${units})`);
  const sitePlace = add(`IFCLOCALPLACEMENT($,${worldPlacement})`);
  const site = add(`IFCSITE('${makeIfcGlobalId(`SITE:${projectName}`)}',${ownerHist},'Staveniste',$,$,${sitePlace},$,$,.ELEMENT.,$,$,$,$,$)`);
  const bldgPlace = add(`IFCLOCALPLACEMENT(${sitePlace},${worldPlacement})`);
  const building = add(`IFCBUILDING('${makeIfcGlobalId(`BLDG:${buildingName}`)}',${ownerHist},'${escStep(buildingName)}',$,$,${bldgPlace},$,$,.ELEMENT.,$,$,$)`);
  const storeyPlace = add(`IFCLOCALPLACEMENT(${bldgPlace},${worldPlacement})`);
  const storey = add(`IFCBUILDINGSTOREY('${makeIfcGlobalId(`STOREY:${storeyName}`)}',${ownerHist},'${escStep(storeyName)}',$,$,${storeyPlace},$,$,.ELEMENT.,0.)`);

  add(`IFCRELAGGREGATES('${makeIfcGlobalId('REL:PRJ-SITE')}',${ownerHist},$,$,${project},(${site}))`);
  add(`IFCRELAGGREGATES('${makeIfcGlobalId('REL:SITE-BLDG')}',${ownerHist},$,$,${site},(${building}))`);
  add(`IFCRELAGGREGATES('${makeIfcGlobalId('REL:BLDG-STOREY')}',${ownerHist},$,$,${building},(${storey}))`);

  const productRefs = [];
  const profileOrigin2D = add('IFCCARTESIANPOINT((0.,0.))');
  const profilePlace2D = add(`IFCAXIS2PLACEMENT2D(${profileOrigin2D},$)`);

  list.forEach((el, idx) => {
    const ductType = inferDuctType(el);
    const isRound = Boolean(el.isRound || el.shape === 'ROUND' || (!el.heightMm && el.diameterMm));
    const wMm = Math.max(50, Math.round(Number(el.widthMm || el.diameterMm) || 300));
    const hMm = Math.max(50, Math.round(Number(el.heightMm || el.diameterMm) || 300));
    const lMm = Math.max(100, Math.round(Number(el.lengthMm) || 1500));

    const wM = wMm / 1000;
    const hM = hMm / 1000;
    const lM = lMm / 1000;

    // Three.js (x, y, z) -> IFC Z-up (x, -z, y)
    const cx = Number(el.x ?? el.pos?.[0]) || 0;
    const cy = Number(el.y ?? el.pos?.[1]) || 2.5;
    const cz = Number(el.z ?? el.pos?.[2]) || 0;
    const rotY = Number(el.rotationY) || 0;

    const isVertical = ductType === 'RISER' || ductType === 'DIFFUSER';
    let locPt;
    let axisDir;
    let refDir;

    if (isVertical) {
      // Svislá extruze podél IFC +Z od spodní hrany (cy - lM/2) nahoru
      const zBottom = Math.max(0, cy - lM / 2);
      locPt = add(`IFCCARTESIANPOINT((${fmt(cx)},${fmt(-cz)},${fmt(zBottom)}))`);
      axisDir = add('IFCDIRECTION((0.,0.,1.))');
      refDir = add(`IFCDIRECTION((${fmt(Math.cos(rotY))},${fmt(Math.sin(rotY))},0.))`);
    } else {
      // Vodorovná extruze podél směru rotY v rovině XY (od začátku -lM/2 po konec +lM/2)
      const ux = Math.cos(rotY);
      const uy = Math.sin(rotY); // Three.js -sin(rotY) v Z => IFC Y = -Z = +sin(rotY)
      const startX = cx - ux * (lM / 2);
      const startY = -cz - uy * (lM / 2);
      locPt = add(`IFCCARTESIANPOINT((${fmt(startX)},${fmt(startY)},${fmt(cy)}))`);
      axisDir = add(`IFCDIRECTION((${fmt(ux)},${fmt(uy)},0.))`);
      refDir = add(`IFCDIRECTION((${fmt(-uy)},${fmt(ux)},0.))`);
    }

    const elemAxis = add(`IFCAXIS2PLACEMENT3D(${locPt},${axisDir},${refDir})`);
    const elemPlacement = add(`IFCLOCALPLACEMENT(${storeyPlace},${elemAxis})`);

    const profile = isRound
      ? add(`IFCCIRCLEPROFILEDEF(.AREA.,'${escStep(`DN${wMm}`)}',${profilePlace2D},${fmt(wM / 2)})`)
      : add(`IFCRECTANGLEPROFILEDEF(.AREA.,'${escStep(`${wMm}x${hMm}`)}',${profilePlace2D},${fmt(wM)},${fmt(hM)})`);

    const extrudeDir = add('IFCDIRECTION((0.,0.,1.))');
    const solid = add(`IFCEXTRUDEDAREASOLID(${profile},${worldPlacement},${extrudeDir},${fmt(lM)})`);
    const shapeRep = add(`IFCSHAPEREPRESENTATION(${bodySubCtx},'Body','SweptSolid',(${solid}))`);
    const prodShape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${shapeRep}))`);

    const { entity, predefined } = resolveIfcEntity(el, ductType);
    const globalId = makeIfcGlobalId(el.guid || `${idx}-${el.name}`);
    const tag = escStep(el.code || el.guid || `P-${idx + 1}`);
    const name = escStep(el.name || `${ductType} ${isRound ? `DN${wMm}` : `${wMm}x${hMm}`}`);
    const desc = escStep(el.note || `${el.discipline || 'VZT'} / ${el.systemType || 'PRIVOD'}`);

    const product = add(
      `${entity}('${globalId}',${ownerHist},'${name}','${desc}','${escStep(ductType)}',${elemPlacement},${prodShape},'${tag}',${predefined})`
    );
    productRefs.push(product);

    // PropertySet s montážními a výrobními parametry Zoom-Pro
    const props = [
      add(`IFCPROPERTYSINGLEVALUE('Discipline',$,IFCLABEL('${escStep(el.discipline || 'VZT')}'),$)`),
      add(`IFCPROPERTYSINGLEVALUE('SystemType',$,IFCLABEL('${escStep(el.systemType || 'PRIVOD')}'),$)`),
      add(`IFCPROPERTYSINGLEVALUE('DuctType',$,IFCLABEL('${escStep(ductType)}'),$)`),
      add(`IFCPROPERTYSINGLEVALUE('Dimension',$,IFCLABEL('${isRound ? `DN${wMm}` : `${wMm}x${hMm}`}'),$)`),
      add(`IFCPROPERTYSINGLEVALUE('LengthMm',$,IFCLENGTHMEASURE(${fmt(lMm, 1)}),$)`),
      add(`IFCPROPERTYSINGLEVALUE('UK_mm',$,IFCLENGTHMEASURE(${fmt(el.ukMm ?? Math.round((cy - hM / 2) * 1000), 1)}),$)`),
      add(`IFCPROPERTYSINGLEVALUE('OK_mm',$,IFCLENGTHMEASURE(${fmt(el.okMm ?? Math.round((cy + hM / 2) * 1000), 1)}),$)`),
      add(`IFCPROPERTYSINGLEVALUE('SurfaceArea_m2',$,IFCAREAMEASURE(${fmt(el.surfaceAreaM2 || 0, 2)}),$)`),
      add(`IFCPROPERTYSINGLEVALUE('Weight_kg',$,IFCMASSMEASURE(${fmt(el.weightKg || 0, 1)}),$)`)
    ];
    const pset = add(`IFCPROPERTYSET('${makeIfcGlobalId(`PSET:${globalId}`)}',${ownerHist},'Pset_ZoomProVzt',$,(${props.join(',')}))`);
    add(`IFCRELDEFINESBYPROPERTIES('${makeIfcGlobalId(`RELP:${globalId}`)}',${ownerHist},$,$,(${product}),${pset})`);
  });

  if (productRefs.length > 0) {
    add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${makeIfcGlobalId('REL:STOREY-EL')}',${ownerHist},'VZT prvky',$,(${productRefs.join(',')}),${storey})`);
  }

  return [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('ViewDefinition [CoordinationView_V2.0]','Zoom-Pro BIM VZT Export'),'2;1');`,
    `FILE_NAME('${escStep(projectName)}.ifc','${nowIso}',('${escStep(author)}'),('Zoom-Pro'),'Zoom-Pro IFC4 Exporter','Zoom-Pro PWA','');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
    ...lines,
    'ENDSEC;',
    'END-ISO-10303-21;',
    ''
  ].join('\n');
}
