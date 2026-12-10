/**
 * The preview camera keeps one view direction. Distance starts at the
 * historical wristband fit. It moves back only when the mesh itself leaves
 * the frame, so a closed band that already fits stays put.
 */

export interface PreviewVec3 {
  x: number;
  y: number;
  z: number;
}

/** Same offset the wristband preview has always used, before normalisation. */
export const PREVIEW_VIEW_OFFSET: PreviewVec3 = { x: 0.35, y: 0.2, z: 1 };

export function legacyPreviewDistance(size: PreviewVec3, fovDeg: number): number {
  const radius = Math.max(size.x, size.y, size.z, 0.001) * 0.5;
  return radius / Math.sin((fovDeg * Math.PI) / 360);
}

function sub(a: PreviewVec3, b: PreviewVec3): PreviewVec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function dot(a: PreviewVec3, b: PreviewVec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: PreviewVec3, b: PreviewVec3): PreviewVec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function normalise(value: PreviewVec3): PreviewVec3 {
  const length = Math.hypot(value.x, value.y, value.z) || 1;
  return { x: value.x / length, y: value.y / length, z: value.z / length };
}

/** True when every point is inside the preview frustum at this distance. */
export function pointsFitPreview(
  points: PreviewVec3[],
  center: PreviewVec3,
  fovDeg: number,
  aspect: number,
  distance: number,
  limit = 1,
): boolean {
  if (!points.length) return true;
  const eye = {
    x: center.x + distance * PREVIEW_VIEW_OFFSET.x,
    y: center.y + distance * PREVIEW_VIEW_OFFSET.y,
    z: center.z + distance * PREVIEW_VIEW_OFFSET.z,
  };
  const back = normalise(sub(eye, center));
  const right = normalise(cross({ x: 0, y: 1, z: 0 }, back));
  const up = cross(back, right);
  const focal = 1 / Math.tan((fovDeg * Math.PI) / 360);
  const safeAspect = aspect > 0 ? aspect : 1;
  for (const point of points) {
    const relative = sub(point, eye);
    const x = dot(relative, right);
    const y = dot(relative, up);
    const z = dot(relative, back);
    if (z >= -1e-8) return false;
    const ndcX = (x / -z) * (focal / safeAspect);
    const ndcY = (y / -z) * focal;
    if (Math.abs(ndcX) > limit || Math.abs(ndcY) > limit) return false;
  }
  return true;
}

/**
 * Historical distance when the mesh already fits. Otherwise the nearest
 * greater distance that brings every point into frame, same view direction.
 */
export function previewCameraDistance(
  points: PreviewVec3[],
  center: PreviewVec3,
  size: PreviewVec3,
  fovDeg: number,
  aspect: number,
): number {
  const legacy = legacyPreviewDistance(size, fovDeg);
  if (pointsFitPreview(points, center, fovDeg, aspect, legacy)) return legacy;
  let low = legacy;
  let high = legacy;
  while (!pointsFitPreview(points, center, fovDeg, aspect, high) && high < legacy * 32) {
    high *= 1.5;
  }
  for (let step = 0; step < 22; step += 1) {
    const mid = (low + high) / 2;
    if (pointsFitPreview(points, center, fovDeg, aspect, mid)) high = mid;
    else low = mid;
  }
  return high;
}
