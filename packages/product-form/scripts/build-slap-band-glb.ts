import { writeFileSync } from 'fs';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// Node has Blob but not FileReader, which GLTFExporter uses to finish a binary glTF.
if (typeof FileReader === 'undefined') {
  (globalThis as { FileReader?: unknown }).FileReader = class {
    result: ArrayBuffer | string | null = null;
    onloadend: (() => void) | null = null;
    readAsArrayBuffer(blob: Blob) {
      blob.arrayBuffer().then((buffer) => {
        this.result = buffer;
        this.onloadend?.();
      });
    }
  };
}

/**
 * Writes a laid-out silicone slap band glTF for upload as a Merchi preview model.
 * Not part of the published package. Run from packages/product-form:
 *   pnpm exec esbuild scripts/build-slap-band-glb.ts --bundle --platform=node --format=cjs --outfile=/tmp/build-slap-band.cjs
 *   node /tmp/build-slap-band.cjs slap-band.glb
 *
 * 216 x 26 x 3.2 mm, rounded ends, a slight bow. Materials are Body,
 * Print_outside, and Print_inside. Outside faces +Z. Each print face's UV
 * matches its template when that face is toward you. Body follows the outside.
 */

export const SLAP_BAND_LENGTH_MM = 216;
export const SLAP_BAND_WIDTH_MM = 26;
export const SLAP_BAND_THICKNESS_MM = 3.2;
/** Rise of the center above the tips. Small enough that the strip still reads as flat. */
export const SLAP_BAND_BOW_MM = 8;

export const SLAP_BAND_MATERIALS = {
  body: 'Body',
  outside: 'Print_outside',
  inside: 'Print_inside',
} as const;

const MM = 0.001;
const SPINE_SEGMENTS = 80;
const CAP_SEGMENTS = 12;
const WIDTH_SEGMENTS = 8;
const RIM_SEGMENTS = 6;

export interface SlapBandMesh {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

export interface SlapBandGeometry {
  outside: SlapBandMesh;
  inside: SlapBandMesh;
  body: SlapBandMesh;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  bowMm: number;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface Frame {
  px: number;
  py: number;
  pz: number;
  tx: number;
  ty: number;
  tz: number;
  ox: number;
  oy: number;
  oz: number;
}

type ColumnKind = 'start' | 'spine' | 'end';

interface Station {
  cx: number;
  cy: number;
  cz: number;
  ox: number;
  oy: number;
  oz: number;
  half: number;
  /** 0 at the start tip of the flat face, 1 at the other tip. */
  s: number;
  kind: ColumnKind;
  tip: boolean;
}

interface MeshArrays {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

/** s = 0 at the left cap center, s = 1 at the right. The center bows toward +Z. */
function frameAt(s: number): Frame {
  const spine = SLAP_BAND_LENGTH_MM - SLAP_BAND_WIDTH_MM;
  const x = -spine / 2 + s * spine;
  const z = SLAP_BAND_BOW_MM * Math.sin(Math.PI * s);
  let tx = spine;
  let tz = SLAP_BAND_BOW_MM * Math.PI * Math.cos(Math.PI * s);
  const tangentLen = Math.hypot(tx, tz) || 1;
  tx /= tangentLen;
  tz /= tangentLen;
  return {
    px: x,
    py: 0,
    pz: z,
    tx,
    ty: 0,
    tz,
    ox: -tz,
    oy: 0,
    oz: tx,
  };
}

function stations(): Station[] {
  const flatHalf = (SLAP_BAND_WIDTH_MM - SLAP_BAND_THICKNESS_MM) / 2;
  const spineMm = SLAP_BAND_LENGTH_MM - SLAP_BAND_WIDTH_MM;
  const flatLength = SLAP_BAND_LENGTH_MM - SLAP_BAND_THICKNESS_MM;
  const start = frameAt(0);
  const end = frameAt(1);
  const columns: Station[] = [];

  const push = (
    kind: ColumnKind,
    center: Vec3,
    frame: Frame,
    half: number,
    distanceFromStartTip: number,
    tip: boolean,
  ) => {
    columns.push({
      cx: center.x,
      cy: center.y,
      cz: center.z,
      ox: frame.ox,
      oy: frame.oy,
      oz: frame.oz,
      half,
      s: distanceFromStartTip / flatLength,
      kind,
      tip,
    });
  };

  push('start', {
    x: start.px - start.tx * flatHalf,
    y: 0,
    z: start.pz - start.tz * flatHalf,
  }, start, 0, 0, true);

  for (let step = CAP_SEGMENTS - 1; step >= 1; step -= 1) {
    const towardTip = flatHalf * (step / CAP_SEGMENTS);
    const half = Math.sqrt(Math.max(0, flatHalf * flatHalf - towardTip * towardTip));
    push('start', {
      x: start.px - start.tx * towardTip,
      y: 0,
      z: start.pz - start.tz * towardTip,
    }, start, half, flatHalf - towardTip, false);
  }

  for (let step = 0; step <= SPINE_SEGMENTS; step += 1) {
    const along = step / SPINE_SEGMENTS;
    const frame = frameAt(along);
    push('spine', { x: frame.px, y: 0, z: frame.pz }, frame, flatHalf, flatHalf + along * spineMm, false);
  }

  for (let step = 1; step <= CAP_SEGMENTS - 1; step += 1) {
    const towardTip = flatHalf * (step / CAP_SEGMENTS);
    const half = Math.sqrt(Math.max(0, flatHalf * flatHalf - towardTip * towardTip));
    push('end', {
      x: end.px + end.tx * towardTip,
      y: 0,
      z: end.pz + end.tz * towardTip,
    }, end, half, flatHalf + spineMm + towardTip, false);
  }

  push('end', {
    x: end.px + end.tx * flatHalf,
    y: 0,
    z: end.pz + end.tz * flatHalf,
  }, end, 0, flatLength, true);

  return columns;
}

function faceUv(kind: 'outside' | 'inside' | 'body', s: number, lateral: number, flatHalf: number): [number, number] {
  const v = flatHalf > 0 ? 0.5 - lateral / (2 * flatHalf) : 0.5;
  const clampedV = Math.min(1, Math.max(0, v));
  if (kind === 'inside') return [1 - s, clampedV];
  return [s, clampedV];
}

function addVertex(mesh: MeshArrays, point: Vec3, normal: Vec3, u: number, v: number): number {
  const index = mesh.positions.length / 3;
  mesh.positions.push(point.x * MM, point.y * MM, point.z * MM);
  const len = Math.hypot(normal.x, normal.y, normal.z) || 1;
  mesh.normals.push(normal.x / len, normal.y / len, normal.z / len);
  mesh.uvs.push(u, v);
  return index;
}

function vertexVec(mesh: MeshArrays, index: number): Vec3 {
  return {
    x: mesh.positions[index * 3],
    y: mesh.positions[index * 3 + 1],
    z: mesh.positions[index * 3 + 2],
  };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function addTriangle(mesh: MeshArrays, a: number, b: number, c: number, ref: Vec3) {
  const n = cross(sub(vertexVec(mesh, b), vertexVec(mesh, a)), sub(vertexVec(mesh, c), vertexVec(mesh, a)));
  if (n.x * ref.x + n.y * ref.y + n.z * ref.z >= 0) mesh.indices.push(a, b, c);
  else mesh.indices.push(a, c, b);
}

function addQuad(mesh: MeshArrays, a: number, b: number, c: number, d: number, ref: Vec3) {
  addTriangle(mesh, a, b, c, ref);
  addTriangle(mesh, a, c, d, ref);
}

function buildFace(
  columns: Station[],
  side: 1 | -1,
  kind: 'outside' | 'inside',
  flatHalf: number,
  thick: number,
): MeshArrays {
  const mesh: MeshArrays = { positions: [], normals: [], uvs: [], indices: [] };
  const columnVerts: number[][] = columns.map((station) => {
    const normal = { x: station.ox * side, y: station.oy * side, z: station.oz * side };
    if (station.tip) {
      const [u, v] = faceUv(kind, station.s, 0, flatHalf);
      return [addVertex(mesh, {
        x: station.cx + station.ox * side * (thick / 2),
        y: station.cy,
        z: station.cz + station.oz * side * (thick / 2),
      }, normal, u, v)];
    }
    const verts: number[] = [];
    for (let row = 0; row <= WIDTH_SEGMENTS; row += 1) {
      const lateral = -station.half + (2 * station.half * row) / WIDTH_SEGMENTS;
      const [u, v] = faceUv(kind, station.s, lateral, flatHalf);
      verts.push(addVertex(mesh, {
        x: station.cx + station.ox * side * (thick / 2),
        y: station.cy + lateral,
        z: station.cz + station.oz * side * (thick / 2),
      }, normal, u, v));
    }
    return verts;
  });

  for (let column = 0; column < columns.length - 1; column += 1) {
    const left = columnVerts[column];
    const right = columnVerts[column + 1];
    const ref = {
      x: columns[column].ox * side,
      y: 0,
      z: columns[column].oz * side,
    };
    if (left.length === 1) {
      for (let row = 0; row < right.length - 1; row += 1) {
        addTriangle(mesh, left[0], right[row], right[row + 1], ref);
      }
    } else if (right.length === 1) {
      for (let row = 0; row < left.length - 1; row += 1) {
        addTriangle(mesh, left[row], left[row + 1], right[0], ref);
      }
    } else {
      for (let row = 0; row < WIDTH_SEGMENTS; row += 1) {
        addQuad(mesh, left[row], right[row], right[row + 1], left[row + 1], ref);
      }
    }
  }
  return mesh;
}

function boundaryOutward(station: Station, lateral: number, start: Frame, end: Frame): Vec3 {
  if (station.kind === 'spine') {
    return { x: 0, y: lateral >= 0 ? 1 : -1, z: 0 };
  }
  const center = station.kind === 'start' ? start : end;
  const x = station.cx - center.px;
  const y = lateral - center.py;
  const z = station.cz - center.pz;
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}

function buildRim(
  columns: Station[],
  start: Frame,
  end: Frame,
  flatHalf: number,
  thick: number,
): MeshArrays {
  const mesh: MeshArrays = { positions: [], normals: [], uvs: [], indices: [] };
  const loop: Array<{ station: Station; lateral: number }> = [];
  columns.forEach((station) => {
    loop.push({ station, lateral: station.tip ? 0 : -station.half });
  });
  for (let index = columns.length - 2; index >= 1; index -= 1) {
    const station = columns[index];
    loop.push({ station, lateral: station.half });
  }

  const rings: number[][] = [];
  loop.forEach(({ station, lateral }) => {
    const edge = boundaryOutward(station, lateral, start, end);
    const face = { x: station.ox, y: station.oy, z: station.oz };
    const [u, v] = faceUv('body', station.s, lateral, flatHalf);
    const ring: number[] = [];
    for (let step = 0; step <= RIM_SEGMENTS; step += 1) {
      const phi = (Math.PI * step) / RIM_SEGMENTS;
      const cosine = Math.cos(phi);
      const sine = Math.sin(phi);
      const radius = thick / 2;
      ring.push(addVertex(
        mesh,
        {
          x: station.cx + face.x * cosine * radius + edge.x * sine * radius,
          y: station.cy + lateral + face.y * cosine * radius + edge.y * sine * radius,
          z: station.cz + face.z * cosine * radius + edge.z * sine * radius,
        },
        {
          x: face.x * cosine + edge.x * sine,
          y: face.y * cosine + edge.y * sine,
          z: face.z * cosine + edge.z * sine,
        },
        u,
        v,
      ));
    }
    rings.push(ring);
  });

  for (let index = 0; index < rings.length; index += 1) {
    const next = rings[(index + 1) % rings.length];
    const current = rings[index];
    for (let step = 0; step < RIM_SEGMENTS; step += 1) {
      const a = vertexVec(mesh, current[step]);
      const b = vertexVec(mesh, next[step]);
      const d = vertexVec(mesh, current[step + 1]);
      const ref = cross(sub(b, a), sub(d, a));
      const mid = {
        x: mesh.normals[current[step] * 3] + mesh.normals[next[step + 1] * 3],
        y: mesh.normals[current[step] * 3 + 1] + mesh.normals[next[step + 1] * 3 + 1],
        z: mesh.normals[current[step] * 3 + 2] + mesh.normals[next[step + 1] * 3 + 2],
      };
      const use = (ref.x * mid.x + ref.y * mid.y + ref.z * mid.z) >= 0 ? ref : {
        x: -ref.x,
        y: -ref.y,
        z: -ref.z,
      };
      addQuad(mesh, current[step], next[step], next[step + 1], current[step + 1], use);
    }
  }
  return mesh;
}

function pack(mesh: MeshArrays): SlapBandMesh {
  return {
    positions: Float32Array.from(mesh.positions),
    normals: Float32Array.from(mesh.normals),
    uvs: Float32Array.from(mesh.uvs),
    indices: Uint32Array.from(mesh.indices),
  };
}

export function buildSlapBandGeometry(): SlapBandGeometry {
  const flatHalf = (SLAP_BAND_WIDTH_MM - SLAP_BAND_THICKNESS_MM) / 2;
  const thick = SLAP_BAND_THICKNESS_MM;
  const columns = stations();
  const start = frameAt(0);
  const end = frameAt(1);
  const outside = buildFace(columns, 1, 'outside', flatHalf, thick);
  const inside = buildFace(columns, -1, 'inside', flatHalf, thick);
  const body = buildRim(columns, start, end, flatHalf, thick);
  return {
    outside: pack(outside),
    inside: pack(inside),
    body: pack(body),
    lengthMm: SLAP_BAND_LENGTH_MM,
    widthMm: SLAP_BAND_WIDTH_MM,
    thicknessMm: SLAP_BAND_THICKNESS_MM,
    bowMm: SLAP_BAND_BOW_MM,
  };
}

function meshFrom(data: SlapBandMesh, name: string, roughness: number) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
  const material = new THREE.MeshStandardMaterial({
    name,
    color: '#ececef',
    roughness,
    metalness: 0.02,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  return mesh;
}

async function writeGlb(path: string) {
  const data = buildSlapBandGeometry();
  const group = new THREE.Group();
  group.name = 'SlapBand';
  group.add(meshFrom(data.outside, 'Print_outside', 0.4));
  group.add(meshFrom(data.inside, 'Print_inside', 0.46));
  group.add(meshFrom(data.body, 'Body', 0.5));
  const exporter = new GLTFExporter();
  const glb = await exporter.parseAsync(group, { binary: true });
  writeFileSync(path, Buffer.from(glb as ArrayBuffer));
}

if (require.main === module) {
  const path = process.argv[2] || 'slap-band.glb';
  writeGlb(path).then(() => {
    process.stdout.write(`${path}\n`);
  }).catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.stack : error}\n`);
    process.exitCode = 1;
  });
}
