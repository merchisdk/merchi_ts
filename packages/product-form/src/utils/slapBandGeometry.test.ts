import {
  buildSlapBandGeometry,
  SLAP_BAND_LENGTH_MM,
  SLAP_BAND_RADIAL_DROP_MM,
  SLAP_BAND_THICKNESS_MM,
  SLAP_BAND_TURNS,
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

function radialAlignment(mesh: SlapBandMesh): number {
  let total = 0;
  let count = 0;
  const { positions, indices } = mesh;
  for (let triangle = 0; triangle < indices.length; triangle += 3) {
    const a = indices[triangle] * 3;
    const b = indices[triangle + 1] * 3;
    const c = indices[triangle + 2] * 3;
    const abx = positions[b] - positions[a];
    const aby = positions[b + 1] - positions[a + 1];
    const abz = positions[b + 2] - positions[a + 2];
    const acx = positions[c] - positions[a];
    const acy = positions[c + 1] - positions[a + 1];
    const acz = positions[c + 2] - positions[a + 2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    const len = Math.hypot(nx, ny, nz);
    const cx = (positions[a] + positions[b] + positions[c]) / 3;
    const cz = (positions[a + 2] + positions[b + 2] + positions[c + 2]) / 3;
    const radius = Math.hypot(cx, cz);
    if (len < 1e-12 || radius < 1e-6) continue;
    total += (nx * cx + nz * cz) / (len * radius);
    count += 1;
  }
  return count ? total / count : 0;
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

test('slap band is an open coiled strip with rounded ends', () => {
  const band = buildSlapBandGeometry({ pose: false });
  expect(band.turns).toBeGreaterThan(1);
  expect(band.turns).toBeLessThan(1.5);
  expect(band.outerRadiusMm - band.innerRadiusMm).toBeCloseTo(SLAP_BAND_RADIAL_DROP_MM, 1);
  expect(band.spineLengthMm).toBe(SLAP_BAND_LENGTH_MM - SLAP_BAND_WIDTH_MM);

  const width = bounds(band.body);
  expect((width.maxY - width.minY) / MM).toBeCloseTo(SLAP_BAND_WIDTH_MM, 0);
  expect(width.maxY).toBeGreaterThan(0);
  expect(width.minY).toBeLessThan(0);

  const midSpan = ySpanNearU(band.outside, 0.42, 0.58);
  const tipSpan = Math.max(
    ySpanNearU(band.outside, 0.99, 1),
    ySpanNearU(band.outside, 0, 0.01),
  );
  expect(midSpan / MM).toBeGreaterThan(SLAP_BAND_WIDTH_MM * 0.7);
  expect(tipSpan).toBeLessThan(midSpan * 0.65);
  expect(ySpanNearU(band.outside, 0.999, 1)).toBeLessThan(midSpan * 0.15);

  const start = closest(band.outside, 1, 0.5);
  const end = closest(band.outside, 0, 0.5);
  const gap = Math.hypot(start.x - end.x, start.y - end.y, start.z - end.z);
  expect(gap / MM).toBeGreaterThan(SLAP_BAND_THICKNESS_MM);

  const outer = closest(band.outside, 0.5, 0.5);
  const inner = closest(band.inside, 0.5, 0.5);
  expect(Math.hypot(outer.x - inner.x, outer.y - inner.y, outer.z - inner.z) / MM)
    .toBeCloseTo(SLAP_BAND_THICKNESS_MM, 0);
});

test('outside faces away from the coil and inside faces toward it', () => {
  const band = buildSlapBandGeometry({ pose: false });
  expect(radialAlignment(band.outside)).toBeGreaterThan(0.65);
  expect(radialAlignment(band.inside)).toBeLessThan(-0.65);
});

test('print UVs cover each face once and run opposite ways', () => {
  const band = buildSlapBandGeometry({ pose: false });
  [band.outside, band.inside, band.body].forEach((mesh) => {
    expect(Math.min(...mesh.uvs)).toBeGreaterThanOrEqual(-1e-4);
    expect(Math.max(...mesh.uvs)).toBeLessThanOrEqual(1 + 1e-4);
    const maxIndex = mesh.indices.reduce((max, index) => Math.max(max, index), 0);
    expect(maxIndex).toBeLessThan(vertexCount(mesh));
  });

  const outsideStart = closest(band.outside, 1, 0.5);
  const outsideEnd = closest(band.outside, 0, 0.5);
  const insideStart = closest(band.inside, 0, 0.5);
  const insideEnd = closest(band.inside, 1, 0.5);
  expect(Math.hypot(outsideStart.x - insideStart.x, outsideStart.z - insideStart.z) / MM)
    .toBeLessThan(SLAP_BAND_THICKNESS_MM + 1);
  expect(Math.hypot(outsideEnd.x - insideEnd.x, outsideEnd.z - insideEnd.z) / MM)
    .toBeLessThan(SLAP_BAND_THICKNESS_MM + 1);
  expect(Math.hypot(outsideStart.x - outsideEnd.x, outsideStart.z - outsideEnd.z) / MM)
    .toBeGreaterThan(10);
});

function normalNear(mesh: SlapBandMesh, u: number, v: number) {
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
    x: mesh.normals[best * 3],
    y: mesh.normals[best * 3 + 1],
    z: mesh.normals[best * 3 + 2],
  };
}

test('posed slap band keeps an open curl and faces the preview camera', () => {
  const posed = buildSlapBandGeometry();
  const box = bounds(posed.outside);
  expect(box.maxY - box.minY).toBeGreaterThan(SLAP_BAND_WIDTH_MM * MM * 0.5);
  const start = closest(posed.outside, 1, 0.5);
  const end = closest(posed.outside, 0, 0.5);
  expect(Math.hypot(start.x - end.x, start.y - end.y, start.z - end.z) / MM)
    .toBeGreaterThan(SLAP_BAND_THICKNESS_MM);
  const facing = normalNear(posed.outside, 0.5, 0.5);
  expect(facing.z).toBeGreaterThan(0.45);
  expect(facing.z).toBeGreaterThan(Math.abs(facing.x));
});
