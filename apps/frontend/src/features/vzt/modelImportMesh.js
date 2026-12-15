import * as THREE from 'three';
import { ColladaLoader } from 'three/addons/loaders/ColladaLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';

export async function parseMesh(file, ext) {
  const buffer = await file.arrayBuffer();
  let object;
  if (ext === 'stl') object = new THREE.Mesh(new STLLoader().parse(buffer), new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.2, roughness: 0.55 }));
  else if (ext === 'obj') object = new OBJLoader().parse(await file.text());
  else if (ext === 'ply') {
    const geometry = new PLYLoader().parse(buffer);
    geometry.computeVertexNormals();
    object = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x94a3b8, vertexColors: Boolean(geometry.getAttribute('color')), metalness: 0.1, roughness: 0.6 }));
  } else if (ext === '3mf') object = new ThreeMFLoader().parse(buffer);
  else if (ext === 'dae') object = new ColladaLoader().parse(await file.text(), '').scene;
  else if (ext === 'fbx') object = new FBXLoader().parse(buffer, '');
  else if (ext === 'glb' || ext === 'gltf') {
    object = (await new Promise((resolve, reject) => new GLTFLoader().parse(buffer, '', resolve, reject))).scene;
  } else {
    throw new Error('Formát není podporován. Použijte PDF, DXF, STEP/STP, IGES/IGS, BREP, STL, OBJ, PLY, 3MF, DAE, FBX, GLB nebo GLTF.');
  }
  return { object, kind: ext.toUpperCase(), warning: '' };
}
