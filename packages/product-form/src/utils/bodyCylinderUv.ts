/** Cylindrical UVs for preview meshes whose authored UVs carry no usable span. */

export interface PositionAttribute {
  count: number;
  getX(index: number): number;
  getY(index: number): number;
  getZ(index: number): number;
}

export interface UvAttribute {
  count: number;
  getX(index: number): number;
  getY(index: number): number;
}

export interface NormalAttribute {
  count: number;
  getX(index: number): number;
  getY(index: number): number;
  getZ(index: number): number;
}

export function uvBoundsDegenerate(uv: UvAttribute, epsilon = 1e-6): boolean {
  if (!uv.count) return true;
  const u0 = uv.getX(0);
  const v0 = uv.getY(0);
  let allIdentical = true;
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (let index = 0; index < uv.count; index += 1) {
    const u = uv.getX(index);
    const v = uv.getY(index);
    if (Math.abs(u - u0) > epsilon || Math.abs(v - v0) > epsilon) {
      allIdentical = false;
    }
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    minV = Math.min(minV, v);
    maxV = Math.max(maxV, v);
  }
  if (allIdentical) return true;
  return (maxU - minU) < epsilon && (maxV - minV) < epsilon;
}

export function shouldGenerateCylindricalBodyUvs(
  positions: PositionAttribute,
  uv?: UvAttribute | null,
): boolean {
  if (!positions.count) return false;
  if (!uv || !uv.count) return true;
  return uvBoundsDegenerate(uv);
}

function cylindricalBodyV(positions: PositionAttribute): (index: number) => number {
  let yMin = Infinity;
  let yMax = -Infinity;
  for (let index = 0; index < positions.count; index += 1) {
    const y = positions.getY(index);
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  }
  const ySpan = Math.max(yMax - yMin, 1e-6);
  return (index: number) => 1 - (positions.getY(index) - yMin) / ySpan;
}

/** Turns around the Y axis, in [-0.5, 0.5], for a position. */
function turnsAroundY(positions: PositionAttribute, index: number): number {
  return Math.atan2(positions.getZ(index), positions.getX(index)) / (2 * Math.PI);
}

function fractionalPart(value: number): number {
  return value - Math.floor(value);
}

export function cylindricalBodyUvs(positions: PositionAttribute): Float32Array {
  const heightV = cylindricalBodyV(positions);
  const uvs = new Float32Array(positions.count * 2);
  for (let index = 0; index < positions.count; index += 1) {
    uvs[index * 2] = turnsAroundY(positions, index) + 0.5;
    uvs[index * 2 + 1] = heightV(index);
  }
  return uvs;
}

/**
 * How a print mesh's authored u follows the angle around Y: u = frac(offset + sign * turns).
 * `strength` is the circular fit quality in [0, 1]; 1 means every vertex agrees.
 */
export interface AngularFit {
  sign: 1 | -1;
  offset: number;
  strength: number;
}

export interface FitAngularOptions {
  /** Smallest accepted fit strength. Defaults to 0.95. */
  minStrength?: number;
  /** Vertices closer to the axis than this share of the widest radius are ignored. */
  minRadiusShare?: number;
}

/**
 * Reads the angular parameterisation of a mesh that already has real UVs, such as a
 * print face. Several authored models start u at different angles and run it in
 * opposite directions, so a generated Body UV set has to follow the print meshes
 * instead of picking its own seam. Returns null when u does not follow the angle.
 */
export function fitAngularU(
  positions: PositionAttribute,
  uv: UvAttribute,
  options: FitAngularOptions = {},
): AngularFit | null {
  const minStrength = options.minStrength ?? 0.95;
  const minRadiusShare = options.minRadiusShare ?? 0.5;
  if (!positions.count || uv.count !== positions.count || uvBoundsDegenerate(uv)) return null;
  let widest = 0;
  for (let index = 0; index < positions.count; index += 1) {
    widest = Math.max(widest, Math.hypot(positions.getX(index), positions.getZ(index)));
  }
  if (widest <= 0) return null;
  const sums = {
    1: { sin: 0, cos: 0 },
    '-1': { sin: 0, cos: 0 },
  };
  let used = 0;
  for (let index = 0; index < positions.count; index += 1) {
    const radius = Math.hypot(positions.getX(index), positions.getZ(index));
    if (radius < widest * minRadiusShare) continue;
    const turns = turnsAroundY(positions, index);
    const u = uv.getX(index);
    ([1, -1] as const).forEach((sign) => {
      const phase = 2 * Math.PI * (u - sign * turns);
      sums[sign === 1 ? 1 : '-1'].sin += Math.sin(phase);
      sums[sign === 1 ? 1 : '-1'].cos += Math.cos(phase);
    });
    used += 1;
  }
  if (!used) return null;
  let best: AngularFit | null = null;
  ([1, -1] as const).forEach((sign) => {
    const bucket = sums[sign === 1 ? 1 : '-1'];
    const strength = Math.hypot(bucket.sin, bucket.cos) / used;
    if (!best || strength > best.strength) {
      const phase = Math.atan2(bucket.sin, bucket.cos) / (2 * Math.PI);
      best = { sign, offset: fractionalPart(phase), strength };
    }
  });
  const fit = best as AngularFit | null;
  return fit && fit.strength >= minStrength ? fit : null;
}

/** The same angular mapping with u reversed, as seen from the other side of the band. */
export function flipAngularFit(fit: AngularFit): AngularFit {
  return {
    sign: fit.sign === 1 ? -1 : 1,
    offset: fractionalPart(1 - fit.offset),
    strength: fit.strength,
  };
}

/** Cylindrical UVs whose u follows a reference mesh's angular mapping. */
export function calibratedBodyUvs(
  positions: PositionAttribute,
  fit: Pick<AngularFit, 'sign' | 'offset'>,
): Float32Array {
  const heightV = cylindricalBodyV(positions);
  const uvs = new Float32Array(positions.count * 2);
  for (let index = 0; index < positions.count; index += 1) {
    uvs[index * 2] = fractionalPart(fit.offset + fit.sign * turnsAroundY(positions, index));
    uvs[index * 2 + 1] = heightV(index);
  }
  return uvs;
}

/**
 * Keeps u continuous across the seam of a non-indexed triangle list. Each triangle's
 * vertices are moved to within half a turn of its first vertex, so a triangle that
 * straddles the wrap runs 0.95 to 1.05 instead of 0.95 back to 0.05. The texture must
 * use repeat wrapping on S. Returns how many triangles were adjusted.
 */
export function unwrapTriangleU(uvs: Float32Array): number {
  let adjusted = 0;
  const triangles = Math.floor(uvs.length / 6);
  for (let tri = 0; tri < triangles; tri += 1) {
    const base = tri * 6;
    const first = uvs[base];
    let touched = false;
    for (let corner = 1; corner < 3; corner += 1) {
      const at = base + corner * 2;
      const delta = uvs[at] - first;
      const shifted = delta - Math.round(delta);
      if (shifted !== delta) {
        uvs[at] = first + shifted;
        touched = true;
      }
    }
    if (touched) adjusted += 1;
  }
  return adjusted;
}

export type WallFacing = 'inner' | 'outer' | 'unknown';

/**
 * Whether a cylinder-like mesh faces the axis (an inner wall) or away from it, from
 * the average of normal . radial direction. Meshes without normals are unknown.
 */
export function wallFacing(
  positions: PositionAttribute,
  normals?: NormalAttribute | null,
): WallFacing {
  if (!normals || normals.count !== positions.count || !positions.count) return 'unknown';
  let total = 0;
  let counted = 0;
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const z = positions.getZ(index);
    const radius = Math.hypot(x, z);
    if (radius <= 1e-9) continue;
    total += (normals.getX(index) * x + normals.getZ(index) * z) / radius;
    counted += 1;
  }
  if (!counted) return 'unknown';
  const mean = total / counted;
  if (mean < -0.2) return 'inner';
  if (mean > 0.2) return 'outer';
  return 'unknown';
}

export interface UvReferenceCandidate {
  /** True for a face that is authored for the inside of the band. */
  inside: boolean;
}

/**
 * Orders print meshes to calibrate a Body against. Body textures are always drawn in the
 * inside orientation, so an inside print mesh is used as authored and an outside print
 * mesh is flipped. The mesh on the same side the Body faces is tried first.
 */
export function orderUvReferences<T extends UvReferenceCandidate>(
  candidates: T[],
  facing: WallFacing,
): Array<{ candidate: T; flipU: boolean }> {
  const inside = candidates.filter((item) => item.inside)
    .map((candidate) => ({ candidate, flipU: false }));
  const outside = candidates.filter((item) => !item.inside)
    .map((candidate) => ({ candidate, flipU: true }));
  return facing === 'outer' ? [...outside, ...inside] : [...inside, ...outside];
}

/**
 * Slope of v against height measured from the top. Positive means v = 0 is the
 * top of the wall. Zero means v does not follow height.
 */
export function vSlopeOf(positions: PositionAttribute, uv: UvAttribute): number {
  const count = Math.min(positions.count, uv.count);
  if (count < 2) return 0;
  let yMin = Infinity;
  let yMax = -Infinity;
  for (let index = 0; index < count; index += 1) {
    const y = positions.getY(index);
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  }
  const span = yMax - yMin;
  if (span < 1e-8) return 0;
  let sumT = 0;
  let sumV = 0;
  let sumTT = 0;
  let sumTV = 0;
  for (let index = 0; index < count; index += 1) {
    const t = (yMax - positions.getY(index)) / span;
    const v = uv.getY(index);
    sumT += t;
    sumV += v;
    sumTT += t * t;
    sumTV += t * v;
  }
  const denom = count * sumTT - sumT * sumT;
  if (Math.abs(denom) < 1e-12) return 0;
  return (count * sumTV - sumT * sumV) / denom;
}

/** Angular u plus the vertical direction of one cylinder-like surface. */
export interface WallLayout {
  sign: 1 | -1;
  offset: number;
  /** +1 when v = 0 is the top of the wall. */
  vSign: 1 | -1;
  yMin: number;
  yMax: number;
  strength: number;
}

/**
 * Reads how a mesh's existing UVs run around the band and up the wall.
 * Returns null when u does not follow the angle or v does not follow height.
 */
export function wallLayoutOf(
  positions: PositionAttribute,
  uv: UvAttribute,
  options: FitAngularOptions = {},
): WallLayout | null {
  const fit = fitAngularU(positions, uv, options);
  if (!fit) return null;
  const slope = vSlopeOf(positions, uv);
  if (Math.abs(slope) < 0.2) return null;
  let yMin = Infinity;
  let yMax = -Infinity;
  const count = Math.min(positions.count, uv.count);
  for (let index = 0; index < count; index += 1) {
    const y = positions.getY(index);
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  }
  if (yMax - yMin < 1e-8) return null;
  return {
    sign: fit.sign,
    offset: fit.offset,
    vSign: slope > 0 ? 1 : -1,
    yMin,
    yMax,
    strength: fit.strength,
  };
}

/**
 * How to draw a band fill, authored in the reference surface's texture, onto
 * another surface. `flipX` mirrors along the band when u runs the other way.
 * Otherwise `shiftU` is the fractional offset difference. `rowStart` is the
 * pattern row at this surface's v = 0 and `rowEnd` is the row at v = 1.
 */
export interface BodyFillLayout {
  flipX: boolean;
  shiftU: number;
  rowStart: number;
  rowEnd: number;
}

function fracUnit(value: number): number {
  const wrapped = value - Math.floor(value);
  if (wrapped < 1e-8 || wrapped > 1 - 1e-8) return 0;
  return wrapped;
}

/**
 * Aligns `surface` with `reference` around the band. `heightWall` is the full
 * wall the pattern covers, so a shorter surface (an inside print strip) only
 * receives its own window of rows. When omitted, the reference wall is used.
 */
export function bodyFillLayoutFor(
  reference: WallLayout,
  surface: WallLayout,
  heightWall: Pick<WallLayout, 'vSign' | 'yMin' | 'yMax'> = reference,
): BodyFillLayout {
  const span = Math.max(heightWall.yMax - heightWall.yMin, 1e-9);
  const rowForY = (y: number) => {
    const fromTop = (heightWall.yMax - y) / span;
    return heightWall.vSign === 1 ? fromTop : 1 - fromTop;
  };
  const yAtV0 = surface.vSign === 1 ? surface.yMax : surface.yMin;
  const yAtV1 = surface.vSign === 1 ? surface.yMin : surface.yMax;
  const flipX = reference.sign !== surface.sign;
  return {
    flipX,
    shiftU: fracUnit(flipX
      ? reference.offset + surface.offset
      : reference.offset - surface.offset),
    rowStart: rowForY(yAtV0),
    rowEnd: rowForY(yAtV1),
  };
}

export interface BodyFillSurface {
  id: string;
  /** Print face authored for the inside of the band. */
  inside?: boolean;
  /** Full wall the band colour is painted on. Its height is the row window. */
  body?: boolean;
  positions: PositionAttribute;
  uv: UvAttribute;
}

/**
 * Layout for every inside print and body wall, measured from the meshes.
 * The outside print is the reference the fill is drawn for. A body wall that
 * is at least half as tall as that reference supplies the row window, so a
 * degenerate stand-in does not squash the pattern.
 */
export function measureBodyFillLayouts(
  surfaces: BodyFillSurface[],
): Map<string, BodyFillLayout> {
  const measured = surfaces.flatMap((surface) => {
    const layout = wallLayoutOf(surface.positions, surface.uv);
    return layout ? [{ surface, layout }] : [];
  });
  const references = measured.filter((item) => !item.surface.body && !item.surface.inside);
  const reference = references.reduce<{ surface: BodyFillSurface; layout: WallLayout } | null>(
    (best, item) => (!best || item.layout.strength > best.layout.strength ? item : best),
    null,
  ) || measured.find((item) => !item.surface.body) || null;
  if (!reference) return new Map();
  const refSpan = reference.layout.yMax - reference.layout.yMin;
  const bodies = measured
    .filter((item) => item.surface.body)
    .filter((item) => item.layout.yMax - item.layout.yMin >= refSpan * 0.5)
    .sort((a, b) => (b.layout.yMax - b.layout.yMin) - (a.layout.yMax - a.layout.yMin));
  const height = bodies[0] || reference;
  const result = new Map<string, BodyFillLayout>();
  measured.forEach((item) => {
    if (item.surface.id === reference.surface.id) return;
    if (!item.surface.inside && !item.surface.body) return;
    result.set(
      item.surface.id,
      bodyFillLayoutFor(reference.layout, item.layout, height.layout),
    );
  });
  return result;
}
