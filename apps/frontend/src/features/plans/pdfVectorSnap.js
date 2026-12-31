function mulMatrix(m1, m2) {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
  ];
}

function applyMatrix(m, x, y) {
  return [
    m[0] * x + m[2] * y + m[4],
    m[1] * x + m[3] * y + m[5]
  ];
}

function toNormPoint(ctm, x, y, viewport) {
  const [ux, uy] = applyMatrix(ctm, x, y);
  const [vx, vy] = viewport.convertToViewportPoint(ux, uy);
  const nx = vx / Math.max(1, viewport.width);
  const ny = vy / Math.max(1, viewport.height);
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;
  if (nx < -0.02 || nx > 1.02 || ny < -0.02 || ny > 1.02) return null;
  return {
    x: Number(Math.max(0, Math.min(1, nx)).toFixed(5)),
    y: Number(Math.max(0, Math.min(1, ny)).toFixed(5))
  };
}

/**
 * Z PDF operatorListu (podporuje jak pdfjs v6 interleaved Float32Array v constructPath,
 * tak starší [ops, coords] i přímé moveTo/lineTo/rectangle) vytáhne normalizované vektorové úsečky
 * a deduplikované CAD OSNAP body (konce úseček + středy).
 */
export function extractVectorSnapFromOperatorList(opList, OPS, viewport, { maxPoints = 6000 } = {}) {
  if (!opList?.fnArray || !opList?.argsArray || !OPS || !viewport) {
    return { segments: [], snapPoints: [] };
  }

  const fnArray = opList.fnArray;
  const argsArray = opList.argsArray;
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  const rawSegments = [];

  const pushSeg = (x1, y1, x2, y2) => {
    const p1 = toNormPoint(ctm, x1, y1, viewport);
    const p2 = toNormPoint(ctm, x2, y2, viewport);
    if (!p1 || !p2) return;
    const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (len < 0.0025 || len > 0.98) return; // filtr šumu a rámečku celé stránky
    rawSegments.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
  };

  let curX = 0;
  let curY = 0;
  let startX = 0;
  let startY = 0;

  const handleSubOp = (op, a, b, c, d) => {
    if (op === OPS.moveTo) {
      curX = a; curY = b; startX = a; startY = b;
    } else if (op === OPS.lineTo) {
      pushSeg(curX, curY, a, b);
      curX = a; curY = b;
    } else if (op === OPS.closePath) {
      if (Math.hypot(curX - startX, curY - startY) > 1e-4) {
        pushSeg(curX, curY, startX, startY);
      }
      curX = startX; curY = startY;
    } else if (op === OPS.rectangle) {
      pushSeg(a, b, a + c, b);
      pushSeg(a + c, b, a + c, b + d);
      pushSeg(a + c, b + d, a, b + d);
      pushSeg(a, b + d, a, b);
      curX = a; curY = b; startX = a; startY = b;
    }
  };

  for (let i = 0; i < fnArray.length; i += 1) {
    if (rawSegments.length >= maxPoints) break;
    const fn = fnArray[i];
    const args = argsArray[i];

    if (fn === OPS.save) {
      stack.push(ctm.slice());
    } else if (fn === OPS.restore) {
      if (stack.length) ctm = stack.pop();
    } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
      ctm = mulMatrix(ctm, args);
    } else if (fn === OPS.moveTo && args?.length >= 2) {
      handleSubOp(OPS.moveTo, args[0], args[1]);
    } else if (fn === OPS.lineTo && args?.length >= 2) {
      handleSubOp(OPS.lineTo, args[0], args[1]);
    } else if (fn === OPS.closePath) {
      handleSubOp(OPS.closePath);
    } else if (fn === OPS.rectangle && args?.length >= 4) {
      handleSubOp(OPS.rectangle, args[0], args[1], args[2], args[3]);
    } else if (fn === OPS.constructPath && Array.isArray(args) && args.length >= 2) {
      // Formát A (pdfjs v5/v6): args = [paintOp, [Float32Array interleaved], minMax]
      const buf = Array.isArray(args[1]) && (ArrayBuffer.isView(args[1][0]) || Array.isArray(args[1][0]))
        ? args[1][0]
        : (typeof args[0] === 'number' && (ArrayBuffer.isView(args[1]) || Array.isArray(args[1])) ? args[1] : null);

      if (buf && typeof args[0] === 'number') {
        let k = 0;
        while (k < buf.length && rawSegments.length < maxPoints) {
          const op = buf[k++];
          if (op === OPS.moveTo) {
            handleSubOp(OPS.moveTo, buf[k++], buf[k++]);
          } else if (op === OPS.lineTo) {
            handleSubOp(OPS.lineTo, buf[k++], buf[k++]);
          } else if (op === OPS.curveTo) {
            const nx = buf[k + 4], ny = buf[k + 5];
            k += 6;
            curX = nx; curY = ny;
          } else if (op === OPS.curveTo2 || op === OPS.curveTo3) {
            const nx = buf[k + 2], ny = buf[k + 3];
            k += 4;
            curX = nx; curY = ny;
          } else if (op === OPS.closePath) {
            handleSubOp(OPS.closePath);
          } else if (op === OPS.rectangle) {
            handleSubOp(OPS.rectangle, buf[k++], buf[k++], buf[k++], buf[k++]);
          } else {
            break;
          }
        }
      } else if (Array.isArray(args[0]) && Array.isArray(args[1])) {
        // Formát B (starší pdfjs): args = [ops[], coords[]]
        const ops = args[0];
        const coords = args[1];
        let k = 0;
        for (let j = 0; j < ops.length && rawSegments.length < maxPoints; j += 1) {
          const op = ops[j];
          if (op === OPS.moveTo) {
            handleSubOp(OPS.moveTo, coords[k++], coords[k++]);
          } else if (op === OPS.lineTo) {
            handleSubOp(OPS.lineTo, coords[k++], coords[k++]);
          } else if (op === OPS.curveTo) {
            curX = coords[k + 4]; curY = coords[k + 5]; k += 6;
          } else if (op === OPS.curveTo2 || op === OPS.curveTo3) {
            curX = coords[k + 2]; curY = coords[k + 3]; k += 4;
          } else if (op === OPS.closePath) {
            handleSubOp(OPS.closePath);
          } else if (op === OPS.rectangle) {
            handleSubOp(OPS.rectangle, coords[k++], coords[k++], coords[k++], coords[k++]);
          }
        }
      }
    }
  }

  // Deduplikace snap bodů na jemné mřížce (rozlišení 0,15 % šířky výkresu)
  const cellMap = new Map();
  const addSnapPoint = (x, y, kind) => {
    if (cellMap.size >= maxPoints) return;
    const key = `${Math.round(x * 700)}:${Math.round(y * 700)}`;
    const prev = cellMap.get(key);
    if (!prev || (prev.kind === 'midpoint' && kind === 'endpoint')) {
      cellMap.set(key, { x, y, kind });
    }
  };

  for (const s of rawSegments) {
    addSnapPoint(s.x1, s.y1, 'endpoint');
    addSnapPoint(s.x2, s.y2, 'endpoint');
    if (Math.hypot(s.x2 - s.x1, s.y2 - s.y1) >= 0.015) {
      addSnapPoint(Number(((s.x1 + s.x2) / 2).toFixed(5)), Number(((s.y1 + s.y2) / 2).toFixed(5)), 'midpoint');
    }
  }

  return {
    segments: rawSegments,
    snapPoints: [...cellMap.values()]
  };
}

/**
 * Najde nejbližší vektorový CAD OSNAP bod (přednost mají rohy/konce před středy).
 */
export function findNearestCadSnap(pt, snapPoints = [], { radiusNorm = 0.014 } = {}) {
  if (!pt || !Array.isArray(snapPoints) || !snapPoints.length) return null;
  let best = null;
  let bestScore = radiusNorm;

  for (let i = 0; i < snapPoints.length; i += 1) {
    const sp = snapPoints[i];
    const dx = Math.abs(sp.x - pt.x);
    if (dx > radiusNorm) continue;
    const dy = Math.abs(sp.y - pt.y);
    if (dy > radiusNorm) continue;
    const dist = Math.hypot(dx, dy);
    if (dist > radiusNorm) continue;
    // Mírná přednost pro koncové body/rohy před středy úseček
    const score = sp.kind === 'endpoint' ? dist * 0.85 : dist;
    if (score < bestScore) {
      bestScore = score;
      best = { ...sp, distance: Number(dist.toFixed(5)) };
    }
  }
  return best;
}
