import * as THREE from 'three';
import occtScriptUrl from 'occt-import-js/dist/occt-import-js.js?url';
import occtWasmUrl from 'occt-import-js/dist/occt-import-js.wasm?url';

let occtScriptPromise;

function loadOcctFactory() {
  if (typeof globalThis.occtimportjs === 'function') return Promise.resolve(globalThis.occtimportjs);
  if (occtScriptPromise) return occtScriptPromise;

  occtScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = occtScriptUrl;
    script.async = true;
    script.dataset.occtImport = 'true';
    script.onload = () => {
      if (typeof globalThis.occtimportjs === 'function') resolve(globalThis.occtimportjs);
      else reject(new Error('CAD převodník se nenačetl správně.'));
    };
    script.onerror = () => reject(new Error('CAD převodník se nepodařilo stáhnout.'));
    document.head.appendChild(script);
  }).catch((error) => {
    occtScriptPromise = undefined;
    throw error;
  });

  return occtScriptPromise;
}

export async function parseCad(file, ext, unit) {
  const factory = await loadOcctFactory();
  const occt = await factory({ locateFile: (path) => path.endsWith('.wasm') ? occtWasmUrl : path });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const linearUnit = { mm: 'millimeter', cm: 'centimeter', m: 'meter', inch: 'inch', ft: 'foot' }[unit] || 'millimeter';
  const options = { linearUnit, linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.001, angularDeflection: 0.5 };
  const result = ext === 'igs' || ext === 'iges'
    ? occt.ReadIgesFile(bytes, options)
    : ext === 'brep'
      ? occt.ReadBrepFile(bytes, options)
      : occt.ReadStepFile(bytes, options);

  if (!result?.success) throw new Error('CAD model se nepodařilo převést. Ověřte soubor STEP/IGES/BREP.');
  const root = new THREE.Group();
  for (const source of result.meshes || []) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(source.attributes.position.array, 3));
    if (source.attributes.normal?.array) geometry.setAttribute('normal', new THREE.Float32BufferAttribute(source.attributes.normal.array, 3));
    if (source.index?.array) geometry.setIndex(source.index.array);
    else geometry.computeVertexNormals();
    const color = source.color ? new THREE.Color(source.color[0], source.color[1], source.color[2]) : new THREE.Color(0x94a3b8);
    root.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, metalness: 0.15, roughness: 0.5 })));
  }
  if (!root.children.length) throw new Error('CAD soubor neobsahuje žádná převoditelná tělesa.');
  return {
    object: root,
    kind: ext.toUpperCase(),
    warning: 'STEP/IGES/BREP bylo převedeno na síť trojúhelníků; pro parametrické úpravy použijte zdrojový CAD software.'
  };
}
