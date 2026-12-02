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

export function cylindricalBodyUvs(positions: PositionAttribute): Float32Array {
  let yMin = Infinity;
  let yMax = -Infinity;
  for (let index = 0; index < positions.count; index += 1) {
    const y = positions.getY(index);
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  }
  const ySpan = Math.max(yMax - yMin, 1e-6);
  const uvs = new Float32Array(positions.count * 2);
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const z = positions.getZ(index);
    const y = positions.getY(index);
    const angle = Math.atan2(z, x);
    uvs[index * 2] = angle / (2 * Math.PI) + 0.5;
    uvs[index * 2 + 1] = 1 - (y - yMin) / ySpan;
  }
  return uvs;
}