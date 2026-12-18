/** Outer contour stored with a shaped upload, in SVG pixel space (y grows downward). */
export interface ShapeContour {
  width: number;
  height: number;
  points: Array<[number, number]>;
  holes?: Array<Array<[number, number]>>;
}

export const DEFAULT_CHARM_WIDTH_MM = 50;
export const DEFAULT_ACRYLIC_MM = 3;

export function parseSvgContour(svg: string): ShapeContour | null {
  const view = String(svg).match(/viewBox=["']0 0 ([0-9.]+) ([0-9.]+)["']/);
  const path = String(svg).match(/\sd=["']([^"']+)["']/);
  if (!view || !path) return null;
  const width = Number(view[1]);
  const height = Number(view[2]);
  const rings: Array<Array<[number, number]>> = [];
  const commands = /[ML]\s*([0-9.]+)\s+([0-9.]+)/g;
  let match = commands.exec(path[1]);
  let ring: Array<[number, number]> | null = null;
  while (match) {
    const command = path[1][match.index];
    const point: [number, number] = [Number(match[1]), Number(match[2])];
    if (command === 'M' || !ring) {
      ring = [];
      rings.push(ring);
    }
    ring.push(point);
    match = commands.exec(path[1]);
  }
  const points = rings[0];
  if (!points || points.length < 3 || !(width > 0) || !(height > 0)) return null;
  const holes = rings.slice(1).filter((item) => item.length >= 3);
  return holes.length ? { width, height, points, holes } : { width, height, points };
}

/** Extrusion depth in the same pixel space as the contour. */
export function acrylicDepthPixels(
  width: number,
  widthMm?: number | null,
  depthMm?: number | null,
): number {
  const span = widthMm != null && widthMm > 0 ? widthMm : DEFAULT_CHARM_WIDTH_MM;
  const thick = depthMm != null && depthMm > 0 ? depthMm : DEFAULT_ACRYLIC_MM;
  return width * (thick / span);
}

/** Round off the pixel stairs so the extruded rim does not catch the light. */
export function smoothClosed(points: Array<[number, number]>): Array<[number, number]> {
  if (points.length < 3) return points;
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const span = Math.max(
    Math.max(...xs) - Math.min(...xs),
    Math.max(...ys) - Math.min(...ys),
    1,
  );
  const radius = Math.max(4, span * 0.03);
  const measured = closedLengths(points);
  if (measured.total < 8) return points;
  const samples = Math.min(1600, Math.max(48, Math.round(measured.total / 2)));
  const sampled = resampleClosed(points, samples);
  const spacing = closedLengths(sampled);
  const window = Math.max(1, Math.round(radius / (spacing.total / samples)));
  const smoothed: Array<[number, number]> = [];
  for (let index = 0; index < samples; index += 1) {
    let weightSum = 0;
    let x = 0;
    let y = 0;
    for (let offset = -window; offset <= window; offset += 1) {
      const weight = window + 1 - Math.abs(offset);
      const [px, py] = sampled[(index + offset + samples) % samples];
      x += px * weight;
      y += py * weight;
      weightSum += weight;
    }
    smoothed.push([x / weightSum, y / weightSum]);
  }
  const simplified = rdpClosed(smoothed, 0.2);
  if (simplified.length <= 480) return simplified;
  return resampleClosed(simplified, 480).map(([x, y]) => [
    Math.round(x * 10) / 10,
    Math.round(y * 10) / 10,
  ]);
}

function closedLengths(points: Array<[number, number]>) {
  const lengths: number[] = [];
  let total = 0;
  points.forEach(([x1, y1], index) => {
    const [x2, y2] = points[(index + 1) % points.length];
    const step = Math.hypot(x2 - x1, y2 - y1);
    lengths.push(step);
    total += step;
  });
  return { lengths, total };
}

function pointAt(
  points: Array<[number, number]>,
  lengths: number[],
  distance: number,
): [number, number] {
  let travelled = 0;
  for (let index = 0; index < lengths.length; index += 1) {
    const step = lengths[index];
    if (travelled + step >= distance || index === lengths.length - 1) {
      const span = step || 1;
      const mix = Math.min(1, Math.max(0, (distance - travelled) / span));
      const [x1, y1] = points[index];
      const [x2, y2] = points[(index + 1) % points.length];
      return [x1 + (x2 - x1) * mix, y1 + (y2 - y1) * mix];
    }
    travelled += step;
  }
  return points[0];
}

function resampleClosed(points: Array<[number, number]>, count: number) {
  const { lengths, total } = closedLengths(points);
  if (total <= 0 || count < 3) return points.slice();
  return Array.from({ length: count }, (_, index) => (
    pointAt(points, lengths, (total * index) / count)
  ));
}

function rdpClosed(points: Array<[number, number]>, epsilon: number) {
  const round = (value: number) => Math.round(value * 10) / 10;
  if (points.length < 4) {
    return points.map(([x, y]) => [round(x), round(y)] as [number, number]);
  }
  const origin = points[0];
  let far = 1;
  let farDistance = 0;
  points.forEach((point, index) => {
    if (!index) return;
    const distance = (point[0] - origin[0]) ** 2 + (point[1] - origin[1]) ** 2;
    if (distance > farDistance) {
      farDistance = distance;
      far = index;
    }
  });
  const kept: Array<[number, number]> = [points[0]];
  const walk = (start: number, end: number) => {
    const [ax, ay] = points[start];
    const [bx, by] = points[end];
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy) || 1;
    let worst = 0;
    let pivot = -1;
    for (let index = start + 1; index < end; index += 1) {
      const [px, py] = points[index];
      const dist = Math.abs(dy * px - dx * py + bx * ay - by * ax) / length;
      if (dist > worst) {
        worst = dist;
        pivot = index;
      }
    }
    if (pivot >= 0 && worst > epsilon) {
      walk(start, pivot);
      kept.push(points[pivot]);
      walk(pivot, end);
    }
  };
  walk(0, far);
  kept.push(points[far]);
  walk(far, points.length - 1);
  return kept.map(([x, y]) => [round(x), round(y)] as [number, number]);
}
