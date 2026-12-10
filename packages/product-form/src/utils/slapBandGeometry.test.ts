import {
  buildSlapBandGeometry,
  SLAP_BAND_BOW_MM,
  SLAP_BAND_LENGTH_MM,
  SLAP_BAND_THICKNESS_MM,
  SLAP_BAND_WIDTH_MM,
  type SlapBandMesh,
} from './slapBandGeometry';

const MM = 0.001;

function vertexCount(mesh: SlapBandMesh): number {
  return mesh.positions.length / 3;
}

function bounds(mesh: SlapBandMesh) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let index = 0; index < mesh.positions.length; index += 3) {
    const x = mesh.positions[index];
    const y = mesh.positions[index + 1];
    const z = mesh.positions[index + 2];
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

function ySpanNearU(mesh: SlapBandMesh, uMin: number, uMax: number): number {
  let minY = Infinity;
  let maxY = -Infinity;
  let seen = 0;
  for (let index = 0; index < mesh.uvs.length; index += 2) {
    const u = mesh.uvs[index];
    if (u < uMin || u > uMax) continue;
    const y = mesh.positions[(index / 2) * 3 + 1];
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    seen += 1;
  }
  if (!seen) return 0;
  return maxY - minY;
}

function meanNormal(mesh: SlapBandMesh) {
  let x = 0;
  let y = 0;
  let z = 0;
  const count = vertexCount(mesh);
  for (let index = 0; index < count; index += 1) {
    x += mesh.normals[index * 3];
    y += mesh.normals[index * 3 + 1];
    z += mesh.normals[index * 3 + 2];
  }
  return { x: x / count, y: y / count, z: z / count };
}

function closest(mesh: SlapBandMesh, u: number, v: number) {
  let best = 0;
  let bestDist = Infinity;
  for (let index = 0; index < mesh.uvs.length; index += 2) {
    const du = mesh.uvs[index] - u;
    const dv = mesh.uvs[index + 1] - v;
    const dist = du * du + dv * dv;
    if (dist < bestDist) {
      bestDist = dist;
      best = index / 2;
    }
  }
  return {
    x: mesh.positions[best * 3],
    y: mesh.positions[best * 3 + 1],
    z: mesh.positions[best * 3 + 2],
  };
}

test('slap band is a laid out strip with rounded ends', () => {
  const band = buildSlapBandGeometry();
  expect(band.lengthMm).toBe(SLAP_BAND_LENGTH_MM);
  expect(band.widthMm).toBe(SLAP_BAND_WIDTH_MM);
  expect(band.thicknessMm).toBe(SLAP_BAND_THICKNESS_MM);
  expect(band.bowMm).toBe(SLAP_BAND_BOW_MM);

  const box = bounds(band.body);
  const length = (box.maxX - box.minX) / MM;
  const width = (box.maxY - box.minY) / MM;
  const depth = (box.maxZ - box.minZ) / MM;
  expect(length).toBeGreaterThan(SLAP_BAND_LENGTH_MM - 6);
  expect(length).toBeLessThan(SLAP_BAND_LENGTH_MM + 2);
  expect(width).toBeCloseTo(SLAP_BAND_WIDTH_MM, 0);
  expect(depth).toBeGreaterThan(SLAP_BAND_THICKNESS_MM);
  expect(depth).toBeLessThan(SLAP_BAND_BOW_MM + SLAP_BAND_THICKNESS_MM + 4);
  expect(length).toBeGreaterThan(depth * 8);
  expect(box.maxY).toBeGreaterThan(0);
  expect(box.minY).toBeLessThan(0);

  const midSpan = ySpanNearU(band.outside, 0.42, 0.58);
  const tipSpan = Math.max(
    ySpanNearU(band.outside, 0.99, 1),
    ySpanNearU(band.outside, 0, 0.01),
  );
  expect(midSpan / MM).toBeGreaterThan(SLAP_BAND_WIDTH_MM * 0.7);
  expect(tipSpan).toBeLessThan(midSpan * 0.65);
  expect(ySpanNearU(band.outside, 0.999, 1)).toBeLessThan(midSpan * 0.15);

  const left = closest(band.outside, 0, 0.5);
  const right = closest(band.outside, 1, 0.5);
  const middle = closest(band.outside, 0.5, 0.5);
  expect((right.x - left.x) / MM).toBeGreaterThan(SLAP_BAND_LENGTH_MM * 0.85);
  expect((middle.z - left.z) / MM).toBeGreaterThan(SLAP_BAND_BOW_MM * 0.4);
  expect((middle.z - left.z) / MM).toBeLessThan(SLAP_BAND_BOW_MM + 2);

  const inner = closest(band.inside, 0.5, 0.5);
  expect(Math.hypot(middle.x - inner.x, middle.y - inner.y, middle.z - inner.z) / MM)
    .toBeCloseTo(SLAP_BAND_THICKNESS_MM, 0);
});

test('outside faces the preview camera and inside faces the other way', () => {
  const band = buildSlapBandGeometry();
  const outside = meanNormal(band.outside);
  const inside = meanNormal(band.inside);
  expect(outside.z).toBeGreaterThan(0.9);
  expect(outside.z).toBeGreaterThan(Math.abs(outside.x));
  expect(inside.z).toBeLessThan(-0.9);
});

test('print UVs run left to right on the outside and the other way on the inside', () => {
  const band = buildSlapBandGeometry();
  [band.outside, band.inside, band.body].forEach((mesh) => {
    expect(Math.min(...mesh.uvs)).toBeGreaterThanOrEqual(-1e-4);
    expect(Math.max(...mesh.uvs)).toBeLessThanOrEqual(1 + 1e-4);
    const maxIndex = mesh.indices.reduce((max, index) => Math.max(max, index), 0);
    expect(maxIndex).toBeLessThan(vertexCount(mesh));
  });

  const outsideLeft = closest(band.outside, 0, 0.5);
  const outsideRight = closest(band.outside, 1, 0.5);
  const insideAtOutsideLeft = closest(band.inside, 1, 0.5);
  const insideAtOutsideRight = closest(band.inside, 0, 0.5);
  expect(outsideRight.x).toBeGreaterThan(outsideLeft.x);
  expect(Math.hypot(outsideLeft.x - insideAtOutsideLeft.x, outsideLeft.z - insideAtOutsideLeft.z) / MM)
    .toBeLessThan(SLAP_BAND_THICKNESS_MM + 1);
  expect(Math.hypot(outsideRight.x - insideAtOutsideRight.x, outsideRight.z - insideAtOutsideRight.z) / MM)
    .toBeLessThan(SLAP_BAND_THICKNESS_MM + 1);
});
