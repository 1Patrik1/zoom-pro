import * as THREE from 'three';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export async function parsePdf(file) {
  const pdf = await getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 1 });
  const scale = Math.min(2, 2400 / Math.max(viewport.width, viewport.height));
  const renderViewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(renderViewport.width);
  canvas.height = Math.ceil(renderViewport.height);
  await page.render({ canvas, viewport: renderViewport }).promise;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const paperMetersPerPoint = 0.0254 / 72;
  const object = new THREE.Mesh(
    new THREE.PlaneGeometry(viewport.width * paperMetersPerPoint, viewport.height * paperMetersPerPoint),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide })
  );
  object.userData.pdfPageCount = pdf.numPages;
  object.name = `${file.name} (strana 1/${pdf.numPages})`;
  return {
    object,
    kind: `PDF – strana 1/${pdf.numPages}`,
    warning: 'PDF je vložen jako plocha podle velikosti papíru. Pro přesné měření v měřítku výkresu proveďte kalibraci známou vzdáleností.'
  };
}
