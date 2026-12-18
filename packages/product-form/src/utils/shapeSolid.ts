/** Outer contour stored with a shaped upload, in SVG pixel space (y grows downward). */
export interface ShapeContour {
  width: number;
  height: number;
  points: Array<[number, number]>;
}

export const DEFAULT_CHARM_WIDTH_MM = 50;
export const DEFAULT_ACRYLIC_MM = 3;

export function parseSvgContour(svg: string): ShapeContour | null {
  const view = String(svg).match(/viewBox=["']0 0 ([0-9.]+) ([0-9.]+)["']/);
  const path = String(svg).match(/\sd=["']([^"']+)["']/);
  if (!view || !path) return null;
  const width = Number(view[1]);
  const height = Number(view[2]);
  const points: Array<[number, number]> = [];
  const commands = /[ML]\s*([0-9.]+)\s+([0-9.]+)/g;
  let match = commands.exec(path[1]);
  while (match) {
    points.push([Number(match[1]), Number(match[2])]);
    match = commands.exec(path[1]);
  }
  if (points.length < 3 || !(width > 0) || !(height > 0)) return null;
  return { width, height, points };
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
