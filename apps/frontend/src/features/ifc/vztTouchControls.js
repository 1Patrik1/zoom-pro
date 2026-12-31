/**
 * Pomocné funkce pro jednotné dotykové (tablet/mobil) i myší ovládání 3D scény.
 */
export const TOUCH_TAP_THRESHOLD_PX = 14;
export const MOUSE_TAP_THRESHOLD_PX = 6;
export const MIN_CAMERA_RADIUS = 1.5;
export const MAX_CAMERA_RADIUS = 90;

export function getTapThreshold(pointerType = 'mouse') {
  return pointerType === 'touch' || pointerType === 'pen'
    ? TOUCH_TAP_THRESHOLD_PX
    : MOUSE_TAP_THRESHOLD_PX;
}

/** Spočítá střed a vzdálenost 2 aktivních dotykových bodů pro pinch-zoom + 2-finger pan. */
export function computeTwoPointerMetrics(p1, p2) {
  if (!p1 || !p2) return null;
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  return {
    distance: Math.max(1, Math.hypot(dx, dy)),
    midX: (p1.x + p2.x) / 2,
    midY: (p1.y + p2.y) / 2
  };
}

/** Vypočítá nový poloměr kamery a posun (dx, dy) ze změny 2 dotykových bodů. */
export function computePinchPanDelta(prevMetrics, nextMetrics, currentRadius) {
  if (!prevMetrics || !nextMetrics) {
    return { radius: currentRadius, panDx: 0, panDy: 0 };
  }
  const scale = prevMetrics.distance / Math.max(1, nextMetrics.distance);
  // Omezí extrémní skok při rychlém přiložení/zvednutí prstu
  const clampedScale = Math.max(0.7, Math.min(1.45, scale));
  const radius = Math.max(
    MIN_CAMERA_RADIUS,
    Math.min(MAX_CAMERA_RADIUS, Number(currentRadius || 12) * clampedScale)
  );
  return {
    radius: Number(radius.toFixed(4)),
    panDx: nextMetrics.midX - prevMetrics.midX,
    panDy: nextMetrics.midY - prevMetrics.midY
  };
}

export function clampCameraRadius(radius) {
  return Math.max(MIN_CAMERA_RADIUS, Math.min(MAX_CAMERA_RADIUS, Number(radius) || 12));
}
