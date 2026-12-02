/** Cylindrical UVs for the inward Body mesh on band-fixed preview models. */

export interface PositionAttribute {
  count: number;
  getX(index: number): number;
  getY(index: number): number;
  getZ(index: number): number;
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