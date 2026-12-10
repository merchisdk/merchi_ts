/**
 * Headless review of a preview glTF through the same fill rules as DraftProductPreview.
 * Bundle with esbuild and open in a page that has a #shots element.
 * Pass ?shot=<id>. The page sets document.body.dataset.ready when done.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  calibratedBodyUvs,
  cylindricalBodyUvs,
  fitAngularU,
  flipAngularFit,
  orderUvReferences,
  shouldGenerateCylindricalBodyUvs,
  unwrapTriangleU,
  wallFacing,
} from '../src/utils/bodyCylinderUv';
import { hasMultiColourBodyFill } from '../src/utils/draftTemplates';
import { bandFillMapping, printUvsAreCylindrical, type BandFillMapping } from '../src/utils/previewModelMapping';
import {
  PREVIEW_VIEW_OFFSET,
  legacyPreviewDistance,
  previewCameraDistance,
} from '../src/utils/previewFraming';
import { mirrorBodyFillOnSurface } from '../src/utils/previewSize';
import {
  bodyColourFromDesign,
  drawBodyFillTexture,
  drawPrintTexture,
  printAreaFrame,
  textureSize,
} from '../src/utils/printTexture';
import {
  drawPrintReliefBumpMap,
  FLAT_BUMP_SCALE,
  FLAT_PRINT_TEXTURE_MAX_EDGE,
  resolvePrintReliefSettings,
} from '../src/utils/printReliefBump';
import type { DraftCanvasState } from '../src/utils/types';

interface Art {
  state: DraftCanvasState;
  template: any;
  relief: boolean;
}

const WIDTH = 1800;
const HEIGHT = 260;

function artTemplate(relief: boolean) {
  return {
    width: WIDTH,
    height: HEIGHT,
    customisationMap: {
      regions: [
        { role: 'body_colour_fill', bbox: [0, 0, 1, 1] },
        { role: 'print_area', bbox: [0, 0, 1, 1] },
      ],
      knockoutDefaults: relief
        ? { engravedDepth: true, relief: 'deboss', whiteThreshold: 248, bumpScale: 10 }
        : { engravedDepth: false },
    },
  };
}

function message(text: string, fill: string, relief: boolean): DraftCanvasState['objects'][number] {
  return {
    id: 'message',
    type: 'text',
    x: 120,
    y: 36,
    width: 1560,
    height: 188,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    text,
    fontSize: 132,
    fontFamily: 'Arial',
    align: 'center',
    fill,
    engravedDepth: relief,
    knockoutRelief: relief ? 'deboss' : undefined,
  };
}

function solidArt(fill: string, text: string, ink: string, relief: boolean): Art {
  return {
    relief,
    template: artTemplate(relief),
    state: {
      width: WIDTH,
      height: HEIGHT,
      objects: [
        {
          id: 'fill',
          type: 'rect',
          artworkRole: 'body_colour_fill',
          x: 0,
          y: 0,
          width: WIDTH,
          height: HEIGHT,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          fill,
        },
        message(text, relief ? fill : ink, relief),
      ],
    },
  };
}

function swirlArt(fills: string[], text: string, ink: string, relief: boolean): Art {
  return {
    relief,
    template: artTemplate(relief),
    state: {
      width: WIDTH,
      height: HEIGHT,
      objects: [
        {
          id: 'swirl',
          type: 'rect',
          artworkRole: 'body_colour_fill',
          x: 0,
          y: 0,
          width: WIDTH,
          height: HEIGHT,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          fill: fills[0],
          fillStyle: 'swirl',
          fills,
        },
        message(text, relief ? fills[0] : ink, relief),
      ],
    },
  };
}

function segmentedArt(fills: string[], text: string, ink: string): Art {
  const slice = WIDTH / fills.length;
  return {
    relief: false,
    template: artTemplate(false),
    state: {
      width: WIDTH,
      height: HEIGHT,
      objects: [
        ...fills.map((fill, index) => ({
          id: `slice-${index}`,
          type: 'rect' as const,
          artworkRole: 'body_colour_fill' as const,
          x: slice * index,
          y: 0,
          width: slice,
          height: HEIGHT,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          fill,
        })),
        message(text, ink, false),
      ],
    },
  };
}

function makeTexture(canvas: HTMLCanvasElement, color = true) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

function paintFace(art: Art | null, inside: boolean, fallback: Art, mapping: BandFillMapping) {
  const source = art || fallback;
  const area = printAreaFrame(source.template, 0);
  const relief = art ? resolvePrintReliefSettings(source.template, source.state) : null;
  const maxEdge = relief?.hasRelief ? relief.textureMaxEdge : FLAT_PRINT_TEXTURE_MAX_EDGE;
  const size = textureSize(area, maxEdge);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2D context');
  const fill = bodyColourFromDesign(source.state);
  const mirror = inside && mapping.insideMirror;
  const transpose = inside && mapping.insideTranspose;
  if (art) {
    drawPrintTexture(ctx, art.state, area, new Map(), size.width, size.height, fill, {
      mirrorBodyFill: mirror,
      transposeBodyFill: transpose,
      bodyFillState: art.state,
      template: art.template,
    });
  } else {
    drawBodyFillTexture(ctx, fallback.state, area, size.width, size.height, fill, {
      mirrorBodyFill: mirror,
      transposeBodyFill: transpose,
    });
  }
  let bump: any = null;
  let bumpScale = FLAT_BUMP_SCALE;
  if (art && relief?.hasRelief) {
    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size.width;
    bumpCanvas.height = size.height;
    const bumpCtx = bumpCanvas.getContext('2d');
    if (bumpCtx) {
      drawPrintReliefBumpMap(bumpCtx, art.state, area, new Map(), size.width, size.height, {
        template: art.template,
        bumpBlur: relief.bumpBlur,
        reliefDepth: relief.reliefDepth,
      });
      bump = makeTexture(bumpCanvas, false);
      bumpScale = relief.bumpScale;
    }
  }
  return { map: makeTexture(canvas), bump, bumpScale };
}

function paintBody(art: Art, mapping: BandFillMapping) {
  const area = printAreaFrame(art.template, 0);
  const size = textureSize(area);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2D context');
  const fill = bodyColourFromDesign(art.state);
  if (hasMultiColourBodyFill(art.state)) {
    drawBodyFillTexture(ctx, art.state, area, size.width, size.height, fill, {
      mirrorBodyFill: mapping.bodyMirror,
    });
    return { map: makeTexture(canvas), color: '#ffffff' };
  }
  return { map: null as any, color: fill };
}

function applyArt(
  root: any,
  outside: Art,
  inside: Art | null,
  mapping: BandFillMapping,
  paintBareInside: boolean,
) {
  const body = paintBody(outside, mapping);
  const faces: Record<string, { map: any; bump: any; bumpScale: number }> = {
    Print_outside: paintFace(outside, false, outside, mapping),
  };
  // A closed band with no inside template keeps the material from the file.
  // A laid-out model shows the outside band color on that face instead.
  if (inside || paintBareInside) {
    faces.Print_inside = paintFace(inside, true, outside, mapping);
  }
  root.traverse((obj: any) => {
    if (!obj.isMesh) return;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    list.forEach((mat: any) => {
      if (!mat?.name) return;
      if (mat.name === 'Body') {
        mat.map = body.map;
        mat.color.set(body.color);
        mat.needsUpdate = true;
        return;
      }
      const face = faces[mat.name];
      if (!face) return;
      mat.map = face.map;
      mat.bumpMap = face.bump;
      mat.bumpScale = face.bumpScale;
      mat.color.set('#ffffff');
      mat.needsUpdate = true;
    });
  });
}

function readers(obj: any) {
  obj.updateMatrixWorld(true);
  const source = obj.geometry.attributes.position;
  const point = new THREE.Vector3();
  const flat = new Float32Array(source.count * 3);
  for (let index = 0; index < source.count; index += 1) {
    point.fromBufferAttribute(source, index).applyMatrix4(obj.matrixWorld);
    flat[index * 3] = point.x;
    flat[index * 3 + 1] = point.y;
    flat[index * 3 + 2] = point.z;
  }
  const uv = obj.geometry.attributes.uv;
  return {
    positions: {
      count: source.count,
      getX: (index: number) => flat[index * 3],
      getY: (index: number) => flat[index * 3 + 1],
      getZ: (index: number) => flat[index * 3 + 2],
    },
    uv: uv ? {
      count: uv.count,
      getX: (index: number) => uv.getX(index),
      getY: (index: number) => uv.getY(index),
    } : null,
  };
}

function prepareBodyUvs(root: any) {
  root.updateMatrixWorld(true);
  const references: Array<{ obj: any; inside: boolean }> = [];
  const degenerate: any[] = [];
  root.traverse((obj: any) => {
    if (!obj.isMesh || !obj.geometry?.attributes?.position) return;
    const read = readers(obj);
    if (shouldGenerateCylindricalBodyUvs(read.positions, read.uv)) {
      degenerate.push(obj);
      return;
    }
    const names = (Array.isArray(obj.material) ? obj.material : [obj.material])
      .map((mat: any) => mat?.name)
      .filter(Boolean);
    const name = names.find((item: string) => /print|outside|inside/i.test(item));
    if (name) references.push({ obj, inside: mirrorBodyFillOnSurface(name) });
  });
  degenerate.forEach((obj) => {
    const positions = readers(obj).positions;
    const normals = obj.geometry.attributes.normal;
    const facing = wallFacing(positions, normals ? {
      count: normals.count,
      getX: (index: number) => normals.getX(index),
      getY: (index: number) => normals.getY(index),
      getZ: (index: number) => normals.getZ(index),
    } : null);
    let fit = null;
    for (const { candidate, flipU } of orderUvReferences(references, facing)) {
      const found = fitAngularU(readers(candidate.obj).positions, readers(candidate.obj).uv!);
      if (found) {
        fit = flipU ? flipAngularFit(found) : found;
        break;
      }
    }
    const geometry = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    obj.geometry = geometry;
    obj.updateMatrixWorld(true);
    const flat = readers(obj).positions;
    const generated = fit ? calibratedBodyUvs(flat, fit) : cylindricalBodyUvs(flat);
    unwrapTriangleU(generated);
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(generated, 2));
  });
}

function modelIsCylindrical(root: any): boolean {
  let sawPrint = false;
  let cylindrical = false;
  root.traverse((obj: any) => {
    if (!obj.isMesh) return;
    const read = readers(obj);
    if (!read.uv) return;
    const names = (Array.isArray(obj.material) ? obj.material : [obj.material])
      .map((mat: any) => mat?.name)
      .filter(Boolean);
    if (!names.some((name: string) => /print|outside|inside|front|back/i.test(name))) return;
    sawPrint = true;
    if (printUvsAreCylindrical(read.positions, read.uv)) cylindrical = true;
  });
  return sawPrint ? cylindrical : true;
}

function fitCamera(root: any, camera: any, back = false, legacy = false) {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const points: Array<{ x: number; y: number; z: number }> = [];
  root.traverse((obj: any) => {
    const attr = obj?.isMesh ? obj.geometry?.attributes?.position : null;
    if (!attr?.count) return;
    const point = new THREE.Vector3();
    for (let index = 0; index < attr.count; index += 1) {
      point.fromBufferAttribute(attr, index).applyMatrix4(obj.matrixWorld);
      points.push({ x: point.x, y: point.y, z: point.z });
    }
  });
  const boxSize = { x: size.x, y: size.y, z: size.z };
  const boxCenter = { x: center.x, y: center.y, z: center.z };
  const distance = legacy
    ? legacyPreviewDistance(boxSize, camera.fov)
    : previewCameraDistance(points, boxCenter, boxSize, camera.fov, camera.aspect);
  const side = back ? -1 : 1;
  camera.position.set(
    center.x + distance * PREVIEW_VIEW_OFFSET.x * side,
    center.y + distance * PREVIEW_VIEW_OFFSET.y,
    center.z + distance * PREVIEW_VIEW_OFFSET.z * side,
  );
  camera.near = Math.max(distance / 100, 0.01);
  camera.far = distance * 100;
  camera.lookAt(center);
  camera.updateProjectionMatrix();
}

function stage(root: any, back = false, width = 960, height = 720, legacy = false) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f3f4f6');
  scene.add(root);
  scene.add(new THREE.AmbientLight(0xffffff, 0.82));
  const key = new THREE.DirectionalLight(0xffffff, 1.25);
  key.position.set(2.2, 3.4, 4);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.45);
  fill.position.set(-3, 1.4, 2);
  scene.add(fill);
  const camera = new THREE.PerspectiveCamera(35, width / height, 0.01, 100);
  fitCamera(root, camera, back, legacy);
  renderer.render(scene, camera);
  return renderer.domElement;
}

async function loadModel(url: string) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const defs: Array<{ name?: string }> = gltf.parser.json.materials || [];
  await Promise.all(defs.map(async (def, index) => {
    const material = await gltf.parser.getDependency('material', index);
    material.name = def?.name || `material_${index}`;
  }));
  prepareBodyUvs(gltf.scene);
  return gltf.scene;
}

interface Shot {
  id: string;
  title: string;
  note: string;
  url: string;
  back?: boolean;
  forceCylindrical?: boolean;
  legacyCamera?: boolean;
  width?: number;
  height?: number;
  outside: Art;
  inside: Art | null;
}

const RING = './band-fixed.glb';
const SLAP = './slap-band.glb';
const SEGMENTS = ['#2563eb', '#22c55e', '#84cc16'];

export const SHOTS: Shot[] = [
  {
    id: 'ring-before',
    title: 'Closed ring, previous fill',
    note: 'The wristband file with the cylindrical fill forced on, which is what shipped before this change.',
    url: RING,
    forceCylindrical: true,
    outside: solidArt('#d0122d', 'TEAM DAY', '#ffffff', false),
    inside: null,
  },
  {
    id: 'ring-after',
    title: 'Closed ring, detected fill',
    note: 'The same file. Print UVs wrap the band, so the fill stays the cylindrical one.',
    url: RING,
    outside: solidArt('#d0122d', 'TEAM DAY', '#ffffff', false),
    inside: null,
  },
  {
    id: 'slap-printed-red',
    title: 'Slap band, printed',
    note: 'Uploaded glTF. Solid red, white outside message.',
    url: SLAP,
    outside: solidArt('#d0122d', 'TEAM DAY', '#ffffff', false),
    inside: null,
  },
  {
    id: 'slap-printed-swirl',
    title: 'Slap band, swirl',
    note: 'Yellow, blue, and red swirl with a black outside message.',
    url: SLAP,
    outside: swirlArt(['#ffe14a', '#1d4ed8', '#e11d48'], 'SWIRL', '#111111', false),
    inside: null,
  },
  {
    id: 'slap-segmented',
    title: 'Slap band, segmented',
    note: 'Three band colors, black outside message.',
    url: SLAP,
    outside: segmentedArt(['#111111', '#f8fafc', '#f59e0b'], 'CAMP', '#111111'),
    inside: null,
  },
  {
    id: 'slap-debossed-navy',
    title: 'Slap band, debossed',
    note: 'Navy band. The outside message uses the existing deboss relief.',
    url: SLAP,
    outside: solidArt('#12315c', 'DEBOSS', '#12315c', true),
    inside: null,
  },
  {
    id: 'slap-debossed-inside',
    title: 'Slap band, inside message',
    note: 'Swirl on the outside, debossed outside message, and the inside face after orbiting.',
    url: SLAP,
    back: true,
    outside: swirlArt(['#0f766e', '#facc15', '#9f1239'], 'OUTSIDE', '#0f766e', true),
    inside: solidArt('#f8fafc', 'INSIDE', '#12315c', false),
  },
  {
    id: 'slap-frame-before',
    title: 'Tall pane, previous camera',
    note: 'Side-by-side aspect. The historical distance clips the strip.',
    url: SLAP,
    legacyCamera: true,
    width: 520,
    height: 780,
    outside: segmentedArt(SEGMENTS, 'THIS IS GOOD', '#ec4899'),
    inside: null,
  },
  {
    id: 'slap-frame-after',
    title: 'Tall pane, fitted camera',
    note: 'Same pane. The camera moves back until the mesh fits.',
    url: SLAP,
    width: 520,
    height: 780,
    outside: segmentedArt(SEGMENTS, 'THIS IS GOOD', '#ec4899'),
    inside: null,
  },
  {
    id: 'slap-segment-inside',
    title: 'Inside face, segmented',
    note: 'Turned over. The message reads, and the segments continue onto the rim.',
    url: SLAP,
    back: true,
    outside: segmentedArt(SEGMENTS, 'OUTSIDE', '#111111'),
    inside: segmentedArt(SEGMENTS, 'THIS IS GOOD', '#ec4899'),
    width: 960,
    height: 420,
  },
  {
    id: 'slap-glow',
    title: 'Slap band, glow',
    note: 'Glow green band with a dark printed message.',
    url: SLAP,
    outside: solidArt('#7CFF6B', 'GLOW', '#12315c', false),
    inside: null,
  },
];

export async function renderShot(shot: Shot): Promise<HTMLCanvasElement> {
  const root = await loadModel(shot.url);
  const cylindrical = shot.forceCylindrical ?? modelIsCylindrical(root);
  applyArt(root, shot.outside, shot.inside, bandFillMapping(cylindrical), !cylindrical);
  return stage(
    root,
    Boolean(shot.back),
    shot.width || 960,
    shot.height || 720,
    Boolean(shot.legacyCamera),
  );
}

async function main() {
  const params = new URLSearchParams(window.location.search);
  const only = params.get('shot');
  const bare = params.get('bare') === '1';
  const host = document.getElementById('shots');
  if (!host) return;
  const chosen = SHOTS.filter((shot) => !only || shot.id === only);
  for (const shot of chosen) {
    const card = document.createElement('figure');
    card.style.margin = '0';
    if (!bare) {
      const title = document.createElement('figcaption');
      title.textContent = `${shot.title}. ${shot.note}`;
      card.append(title);
    }
    const canvas = await renderShot(shot);
    card.append(canvas);
    host.append(card);
  }
  document.body.dataset.ready = '1';
}

void main().catch((error: unknown) => {
  document.body.textContent = error instanceof Error ? error.stack || error.message : String(error);
  document.body.dataset.ready = '1';
});
