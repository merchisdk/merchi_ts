/**
 * Headless review renders for the slap band preview.
 * Bundle with esbuild and open in a page that has a #shots element.
 * Pass ?shot=<id> to render one frame. The page sets document.body.dataset.ready when done.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { hasMultiColourBodyFill } from '../utils/draftTemplates';
import {
  bodyColourFromDesign,
  drawBodyFillTexture,
  drawPrintTexture,
  printAreaFrame,
  textureSize,
} from '../utils/printTexture';
import {
  drawPrintReliefBumpMap,
  FLAT_BUMP_SCALE,
  FLAT_PRINT_TEXTURE_MAX_EDGE,
  resolvePrintReliefSettings,
} from '../utils/printReliefBump';
import { createSlapBandObject, slapBandCameraDirection } from '../utils/slapBandPreview';
import type { DraftCanvasState } from '../utils/types';

type Face = 'outside' | 'inside';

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

function base(fill: string, extra: DraftCanvasState['objects'] = []): DraftCanvasState['objects'][number] {
  return {
    id: `fill-${fill}`,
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
    ...extra[0],
  } as DraftCanvasState['objects'][number];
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
      objects: [base(fill), message(text, relief ? fill : ink, relief)],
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

function paintFace(
  art: Art | null,
  inside: boolean,
  fallback: Art,
): { map: any; bump: any; bumpScale: number } {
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
  if (art) {
    drawPrintTexture(ctx, art.state, area, new Map(), size.width, size.height, fill, {
      mirrorBodyFill: inside,
      transposeBodyFill: inside,
      bodyFillState: art.state,
      template: art.template,
    });
  } else {
    drawBodyFillTexture(ctx, fallback.state, area, size.width, size.height, fill, {
      mirrorBodyFill: inside,
      transposeBodyFill: inside,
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

function paintBody(art: Art) {
  const area = printAreaFrame(art.template, 0);
  const size = textureSize(area);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2D context');
  const fill = bodyColourFromDesign(art.state);
  if (hasMultiColourBodyFill(art.state)) {
    drawBodyFillTexture(ctx, art.state, area, size.width, size.height, fill, { mirrorBodyFill: true });
    return { map: makeTexture(canvas), color: '#ffffff' };
  }
  return { map: null, color: fill };
}

function applyArt(root: any, outside: Art, inside: Art | null) {
  const body = paintBody(outside);
  const faces = {
    [ 'Print_outside' ]: paintFace(outside, false, outside),
    [ 'Print_inside' ]: paintFace(inside, true, outside),
  };
  root.traverse((obj) => {
    const mesh = obj as any;
    if (!mesh.isMesh) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    list.forEach((material) => {
      const mat = material as any;
      if (!mat?.name) return;
      if (mat.name === 'Body') {
        mat.map = body.map;
        mat.color.set(body.color);
        mat.needsUpdate = true;
        return;
      }
      const face = faces[mat.name as 'Print_outside' | 'Print_inside'];
      if (!face) return;
      mat.map = face.map;
      mat.bumpMap = face.bump;
      mat.bumpScale = face.bumpScale;
      mat.color.set('#ffffff');
      mat.needsUpdate = true;
    });
  });
}

function fitRing(root: any, camera: any) {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(size.x, size.y, size.z, 0.001) * 0.55;
  const distance = radius / Math.sin((camera.fov * Math.PI) / 360);
  camera.position.set(center.x + distance * 0.35, center.y + distance * 0.2, center.z + distance);
  camera.near = Math.max(distance / 100, 0.001);
  camera.far = distance * 100;
  camera.lookAt(center);
  camera.updateProjectionMatrix();
}

function fitSlap(root: any, camera: any, showInside: boolean) {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const fov = (camera.fov * Math.PI) / 180;
  const aspect = camera.aspect > 0 ? camera.aspect : 1;
  const halfAlong = Math.max(size.x, size.z, 0.001) / 2;
  const halfAcross = Math.max(size.y, 0.001) / 2;
  const distance = Math.max(
    halfAlong / (Math.tan(fov / 2) * aspect),
    halfAcross / Math.tan(fov / 2),
  ) * 1.28;
  const dir = slapBandCameraDirection(showInside);
  camera.position.set(
    center.x + dir.x * distance,
    center.y + dir.y * distance,
    center.z + dir.z * distance,
  );
  camera.near = Math.max(distance / 100, 0.001);
  camera.far = distance * 100;
  camera.lookAt(center);
  camera.updateProjectionMatrix();
}

function stage(root: any, showInside = false, ring = false) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(960, 720, false);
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
  const camera = new THREE.PerspectiveCamera(32, 960 / 720, 0.01, 100);
  if (ring) fitRing(root, camera);
  else fitSlap(root, camera, showInside);
  renderer.render(scene, camera);
  return renderer.domElement;
}

async function closedRing(): Promise<any> {
  const loader = new GLTFLoader() as any;
  const gltf = await loader.loadAsync('./band-fixed.glb');
  const defs: Array<{ name?: string }> = gltf.parser.json.materials || [];
  await Promise.all(defs.map(async (def, index) => {
    const material = await gltf.parser.getDependency('material', index);
    material.name = def?.name || `material_${index}`;
  }));
  return gltf.scene;
}

export interface Shot {
  id: string;
  title: string;
  note: string;
  inside?: boolean;
  ring?: boolean;
  build: () => Promise<any>;
}

export const SHOTS: Shot[] = [
  {
    id: 'before-printed-ring',
    title: 'Before: closed ring',
    note: 'The existing wristband preview is a closed ring. The same printed artwork sits on that ring.',
    ring: true,
    build: async () => {
      const root = await closedRing();
      applyArt(root, solidArt('#d0122d', 'TEAM DAY', '#ffffff', false), null);
      return root;
    },
  },
  {
    id: 'after-printed-red',
    title: 'After: printed slap band',
    note: 'Solid red, white outside message, laid out flat.',
    build: async () => {
      const { root } = createSlapBandObject(THREE);
      applyArt(root, solidArt('#d0122d', 'TEAM DAY', '#ffffff', false), null);
      return root;
    },
  },
  {
    id: 'after-printed-swirl',
    title: 'After: printed swirl',
    note: 'Yellow, blue, and red swirl with a black outside message.',
    build: async () => {
      const { root } = createSlapBandObject(THREE);
      applyArt(root, swirlArt(['#ffe14a', '#1d4ed8', '#e11d48'], 'SWIRL', '#111111', false), null);
      return root;
    },
  },
  {
    id: 'after-printed-segmented',
    title: 'After: printed segmented',
    note: 'Three band colors, black outside message.',
    build: async () => {
      const { root } = createSlapBandObject(THREE);
      applyArt(root, segmentedArt(['#111111', '#f8fafc', '#f59e0b'], 'CAMP', '#111111'), null);
      return root;
    },
  },
  {
    id: 'after-debossed-navy',
    title: 'After: debossed slap band',
    note: 'Navy band. The outside message is recessed with the existing deboss relief.',
    build: async () => {
      const { root } = createSlapBandObject(THREE);
      applyArt(root, solidArt('#12315c', 'DEBOSS', '#12315c', true), null);
      return root;
    },
  },
  {
    id: 'after-debossed-swirl-inside',
    title: 'After: debossed swirl and inside message',
    note: 'Inside face, with the inside message. The camera turns over when the Inside template is selected.',
    inside: true,
    build: async () => {
      const { root } = createSlapBandObject(THREE);
      applyArt(
        root,
        swirlArt(['#0f766e', '#facc15', '#9f1239'], 'OUTSIDE', '#0f766e', true),
        solidArt('#f8fafc', 'INSIDE', '#12315c', false),
      );
      return root;
    },
  },
  {
    id: 'after-glow',
    title: 'After: glow in the dark',
    note: 'Glow green band with a dark printed message.',
    build: async () => {
      const { root } = createSlapBandObject(THREE);
      applyArt(root, solidArt('#7CFF6B', 'GLOW', '#12315c', false), null);
      return root;
    },
  },
];

export async function renderShot(shot: Shot): Promise<HTMLCanvasElement> {
  const root = await shot.build();
  return stage(root, Boolean(shot.inside), Boolean(shot.ring));
}

async function main() {
  const params = new URLSearchParams(window.location.search);
  const only = params.get('shot');
  const host = document.getElementById('shots');
  if (!host) return;
  const chosen = SHOTS.filter((shot) => !only || shot.id === only);
  for (const shot of chosen) {
    const card = document.createElement('figure');
    const title = document.createElement('figcaption');
    title.textContent = `${shot.title}. ${shot.note}`;
    const canvas = await renderShot(shot);
    card.append(title, canvas);
    host.append(card);
  }
  document.body.dataset.ready = '1';
}

void main();
