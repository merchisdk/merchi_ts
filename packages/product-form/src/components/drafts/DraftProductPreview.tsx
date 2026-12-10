'use client';
import * as React from 'react';
import { useEffect, useMemo, useRef } from 'react';
import { ensureDraftFonts } from '../../utils/draftFonts';
import {
  calibratedBodyUvs,
  cylindricalBodyUvs,
  fitAngularU,
  flipAngularFit,
  orderUvReferences,
  shouldGenerateCylindricalBodyUvs,
  unwrapTriangleU,
  wallFacing,
} from '../../utils/bodyCylinderUv';
import {
  bodyFillModeForSurface,
  bodyFillRenderPlan,
  multiColourBodyFillStateForPrint,
  printFaceSource,
  sharedMultiColourFill,
  type PreviewSurfaceBinding,
} from '../../utils/previewBandFill';
import { hasMultiColourBodyFill } from '../../utils/draftTemplates';
import { bandFillMapping, printUvsAreCylindrical } from '../../utils/previewModelMapping';
import { PREVIEW_VIEW_OFFSET, previewCameraDistance } from '../../utils/previewFraming';
import {
  bodyColourFromDesign,
  drawBodyFillTexture,
  drawPrintTexture,
  printAreaFrame,
  printImageSources,
  textureSize,
} from '../../utils/printTexture';
import {
  drawPrintReliefBumpMap,
  FLAT_BUMP_SCALE,
  FLAT_PRINT_TEXTURE_MAX_EDGE,
  resolvePrintReliefSettings,
} from '../../utils/printReliefBump';
import { mirrorBodyFillOnSurface, previewScaleY, templateForSurface } from '../../utils/previewSize';
import type { DraftCanvasState } from '../../utils/types';

export type { PreviewSurfaceBinding };

interface Props {
  modelUrl: string;
  surfaces: PreviewSurfaceBinding[];
  templates: any[];
  /** Every draft template, including sizes that are not selected. */
  sizeTemplates?: any[];
  states: Record<string, DraftCanvasState | undefined>;
  variations?: any[];
  activeTemplateId?: number | null;
  active?: boolean;
}

interface TextureEntry {
  canvas: HTMLCanvasElement;
  texture: { dispose: () => void; needsUpdate: boolean };
}

export default function DraftProductPreview({
  modelUrl,
  surfaces,
  templates,
  sizeTemplates,
  states,
  variations,
  activeTemplateId,
  active = true,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const redrawRef = useRef<() => void>(() => {});
  const resizeRef = useRef<() => void>(() => {});
  const [error, setError] = React.useState<string | null>(null);
  const latest = useRef({
    surfaces, templates, sizeTemplates, states, variations, activeTemplateId, active,
  });
  latest.current = {
    surfaces, templates, sizeTemplates, states, variations, activeTemplateId, active,
  };

  const signature = useMemo(() => JSON.stringify({
    surfaces,
    states,
    activeTemplateId,
    variations: (variations || []).map((variation) => variation?.value),
  }), [surfaces, states, activeTemplateId, variations]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !modelUrl) return undefined;
    let cancelled = false;
    let dispose = () => {};
    setError(null);
    ensureDraftFonts();
    mountPreview(host, modelUrl, () => latest.current).then((view) => {
      if (cancelled) {
        view.dispose();
        return;
      }
      dispose = view.dispose;
      redrawRef.current = view.redraw;
      resizeRef.current = view.resize;
      view.redraw();
    }).catch((err: unknown) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : 'Could not show the product');
      }
    });
    return () => {
      cancelled = true;
      redrawRef.current = () => {};
      resizeRef.current = () => {};
      dispose();
    };
  }, [modelUrl]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => redrawRef.current());
    return () => cancelAnimationFrame(frame);
  }, [signature, templates, sizeTemplates]);

  useEffect(() => {
    if (!active) return undefined;
    const frame = requestAnimationFrame(() => {
      resizeRef.current();
      redrawRef.current();
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);

  return (
    <div className='merchi-product-draft-preview3d' ref={hostRef}>
      {error ? <p className='merchi-product-draft-canvas-fallback'>{error}</p> : null}
    </div>
  );
}

function activeState(props: {
  states: Record<string, DraftCanvasState | undefined>;
  activeTemplateId?: number | null;
}): DraftCanvasState | null {
  const id = props.activeTemplateId;
  if (id != null) {
    return props.states[id] || props.states[String(id)] || null;
  }
  const first = Object.values(props.states)[0];
  return first || null;
}

function previewStageColour(host: HTMLElement, THREE: typeof import('three')) {
  const stage = getComputedStyle(host).getPropertyValue('--merchi-draft-stage').trim();
  const page = getComputedStyle(document.documentElement).getPropertyValue('--background').trim();
  for (const candidate of [stage, page, '#ffffff']) {
    if (!candidate) continue;
    try {
      return new THREE.Color(candidate);
    } catch {
      continue;
    }
  }
  return new THREE.Color('#ffffff');
}

async function mountPreview(
  host: HTMLDivElement,
  url: string,
  getProps: () => Omit<Props, 'modelUrl'>,
) {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');

  let disposed = false;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = previewStageColour(host, THREE);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  scene.add(new THREE.AmbientLight(0xffffff, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 1.15);
  key.position.set(2, 3, 4);
  scene.add(key);

  const textures = new Map<string, TextureEntry>();
  const images = new Map<string, HTMLImageElement>();
  const pending = new Set<string>();
  let materials = new Map<string, any[]>();
  let root: { scale: { y: number } } = { scale: { y: 1 } };
  let frameId = 0;
  // Closed bands keep the wristband fill until a loaded print mesh says otherwise.
  let cylindricalPrints = true;
  let previewRoot: any = null;
  let framedAspect = -1;

  function resize() {
    const width = Math.max(host.clientWidth, 1);
    const height = Math.max(host.clientHeight, 1);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    if (previewRoot && Math.abs(camera.aspect - framedAspect) > 0.001) {
      fitCamera(THREE, previewRoot, camera, controls);
      framedAspect = camera.aspect;
    }
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  function frame() {
    if (disposed) return;
    frameId = requestAnimationFrame(frame);
    if (getProps().active === false) return;
    controls.update();
    renderer.render(scene, camera);
  }
  frame();

  function surfaceNamed(name: string) {
    return (getProps().surfaces || []).find((surface) => surface.materialName === name);
  }

  function ensureTexture(name: string, width: number, height: number) {
    const current = textures.get(name);
    if (current && current.canvas.width === width && current.canvas.height === height) {
      return current;
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const texture = new THREE.CanvasTexture(canvas);
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    // Cylindrical band UVs need repeat wrapping across the seam.
    texture.wrapS = THREE.RepeatWrapping;
    if (current) current.texture.dispose();
    const entry = { canvas, texture };
    textures.set(name, entry);
    return entry;
  }

  function redraw() {
    if (disposed) return;
    const props = getProps();
    const catalog = props.sizeTemplates?.length ? props.sizeTemplates : props.templates;
    root.scale.y = previewScaleY(catalog, props.activeTemplateId, props.surfaces);
    const fillMapping = bandFillMapping(cylindricalPrints);
    const sharedFill = cylindricalPrints ? null : sharedMultiColourFill(
      props.surfaces,
      props.templates,
      catalog,
      props.states,
      props.activeTemplateId,
    );
    materials.forEach((mats, name) => {
      const surface = surfaceNamed(name);
      if (surface?.role !== 'body') return;
      const plan = bodyFillRenderPlan(
        bodyFillModeForSurface(surface),
        props.surfaces,
        props.templates,
        catalog,
        props.states,
        props.activeTemplateId,
        props.variations,
        activeState(props),
      );
      const textureKey = `__body__${name}`;
      const bodyPattern = plan.kind === 'texture'
        ? plan
        : (!cylindricalPrints && sharedFill ? { ...sharedFill, mirror: false } : null);
      mats.forEach((mat) => {
        if (bodyPattern) {
          const area = printAreaFrame(bodyPattern.template, 0);
          const size = textureSize(area);
          const entry = ensureTexture(textureKey, size.width, size.height);
          const ctx = entry.canvas.getContext('2d');
          if (ctx) {
            drawBodyFillTexture(
              ctx,
              bodyPattern.state,
              area,
              size.width,
              size.height,
              bodyColourFromDesign(bodyPattern.state, props.variations),
              {
                mirrorBodyFill: plan.kind === 'texture'
                  ? plan.mirror && fillMapping.bodyMirror
                  : false,
              },
            );
            entry.texture.needsUpdate = true;
            mat.map = entry.texture;
            if (mat.color) mat.color.set('#ffffff');
          }
        } else if (plan.kind === 'flat') {
          mat.map = null;
          if (mat.color) mat.color.set(plan.fill);
        }
        mat.needsUpdate = true;
      });
    });
    const visibleIds = new Set((props.templates || []).map((item) => Number(item?.id)));
    const painted = new Set<string>();
    const textured = new Set<string>();
    (props.surfaces || []).forEach((surface) => {
      if (surface.role !== 'print' || surface.templateId == null) return;
      if (painted.has(surface.materialName)) return;
      const mates = (props.surfaces || []).filter((item) => (
        item.role === 'print' && item.materialName === surface.materialName
      ));
      const chosen = mates.find((item) => visibleIds.has(Number(item.templateId))) || mates[0];
      if (chosen !== surface) return;
      painted.add(surface.materialName);
      const template = templateForSurface(
        chosen,
        props.templates,
        catalog,
        props.activeTemplateId,
        props.surfaces,
      );
      const canvasState = template
        ? props.states?.[template.id] || props.states?.[String(template.id)]
        : null;
      const mats = materials.get(surface.materialName) || [];
      if (!template || !canvasState || !mats.length) return;
      const area = printAreaFrame(template, surface.regionIndex || 0);
      const reliefSettings = resolvePrintReliefSettings(template, canvasState);
      const maxEdge = reliefSettings.hasRelief
        ? reliefSettings.textureMaxEdge
        : FLAT_PRINT_TEXTURE_MAX_EDGE;
      const size = textureSize(area, maxEdge);
      const entry = ensureTexture(surface.materialName, size.width, size.height);
      const ctx = entry.canvas.getContext('2d');
      if (!ctx) return;
      const insidePrint = mirrorBodyFillOnSurface(surface.materialName);
      let bodyFillState = multiColourBodyFillStateForPrint(
        surface.materialName,
        props.surfaces,
        props.templates,
        catalog,
        props.states,
        props.activeTemplateId,
        canvasState,
      );
      if (!cylindricalPrints && sharedFill && !hasMultiColourBodyFill(bodyFillState)) {
        bodyFillState = sharedFill.state;
      }
      drawPrintTexture(
        ctx,
        canvasState,
        area,
        images,
        size.width,
        size.height,
        bodyColourFromDesign(canvasState, props.variations),
        {
          mirrorBodyFill: insidePrint && fillMapping.insideMirror,
          transposeBodyFill: insidePrint && fillMapping.insideTranspose,
          bodyFillState,
          template,
        },
      );
      entry.texture.needsUpdate = true;
      const bumpKey = `${surface.materialName}__bump`;
      const bumpEntry = ensureTexture(bumpKey, size.width, size.height);
      const bumpCtx = bumpEntry.canvas.getContext('2d');
      if (bumpCtx) {
        drawPrintReliefBumpMap(
          bumpCtx,
          canvasState,
          area,
          images,
          size.width,
          size.height,
          {
            template,
            bumpBlur: reliefSettings.hasRelief ? reliefSettings.bumpBlur : 0,
            reliefDepth: reliefSettings.reliefDepth,
          },
        );
        bumpEntry.texture.colorSpace = THREE.NoColorSpace;
        bumpEntry.texture.needsUpdate = true;
      }
      textured.add(surface.materialName);
      mats.forEach((mat) => {
        mat.map = entry.texture;
        if (bumpCtx) {
          mat.bumpMap = bumpEntry.texture;
          mat.bumpScale = reliefSettings.hasRelief
            ? reliefSettings.bumpScale
            : FLAT_BUMP_SCALE;
        } else {
          mat.bumpMap = null;
        }
        if (mat.color) mat.color.set('#ffffff');
        mat.needsUpdate = true;
      });
      printImageSources(canvasState).forEach((src) => {
        if (images.has(src) || pending.has(src)) return;
        pending.add(src);
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          images.set(src, img);
          pending.delete(src);
          redraw();
        };
        img.onerror = () => pending.delete(src);
        img.src = src;
      });
    });
    if (!cylindricalPrints) {
      paintUntexturedPrints(
        props,
        catalog,
        materials,
        textured,
        fillMapping,
        ensureTexture,
        sharedFill,
      );
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frameId);
    observer.disconnect();
    controls.dispose();
    textures.forEach((entry) => entry.texture.dispose());
    renderer.dispose();
    if (renderer.domElement.parentNode === host) {
      host.removeChild(renderer.domElement);
    }
  }

  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Could not load the 3D model');
    const buffer = await response.arrayBuffer();
    const view = { redraw, dispose, resize };
    if (disposed) return view;
    const gltf = await new Promise<any>((resolve, reject) => {
      new GLTFLoader().parse(buffer, '', resolve, reject);
    });
    if (disposed) return view;
    scene.add(gltf.scene);
    root = gltf.scene;
    previewRoot = gltf.scene;
    await nameMaterials(gltf);
    materials = collectMaterials(gltf.scene);
    prepareDegenerateUvMeshes(gltf.scene, THREE, getProps().surfaces, materials);
    cylindricalPrints = sceneUsesCylindricalPrints(gltf.scene, THREE);
    tuneInsidePrintDepth(gltf.scene, getProps().surfaces);
    fitCamera(THREE, gltf.scene, camera, controls);
    resize();
    return view;
  } catch (err) {
    dispose();
    throw err;
  }
}

async function nameMaterials(gltf: any) {
  const defs = gltf.parser?.json?.materials || [];
  await Promise.all(defs.map(async (def: { name?: string }, index: number) => {
    try {
      const material = await gltf.parser.getDependency('material', index);
      material.name = def?.name || `material_${index}`;
    } catch {
      /* A missing material dependency should not block the rest of the model. */
    }
  }));
}

function meshMaterials(obj: any): any[] {
  if (!obj.material) return [];
  return Array.isArray(obj.material) ? obj.material : [obj.material];
}

/** Positions of a mesh in the root's space, as a reader the UV helpers accept. */
function worldPositionReader(THREE: any, obj: any) {
  const source = obj.geometry.attributes.position;
  const point = new THREE.Vector3();
  const flat = new Float32Array(source.count * 3);
  for (let index = 0; index < source.count; index += 1) {
    point.fromBufferAttribute(source, index).applyMatrix4(obj.matrixWorld);
    flat[index * 3] = point.x;
    flat[index * 3 + 1] = point.y;
    flat[index * 3 + 2] = point.z;
  }
  return {
    count: source.count,
    getX: (index: number) => flat[index * 3],
    getY: (index: number) => flat[index * 3 + 1],
    getZ: (index: number) => flat[index * 3 + 2],
  };
}

function uvReader(attribute: any) {
  return attribute
    ? {
      count: attribute.count,
      getX: (index: number) => attribute.getX(index),
      getY: (index: number) => attribute.getY(index),
    }
    : null;
}

/**
 * Gives meshes with unusable UVs (the Body cylinder) a cylindrical set. The angle is
 * calibrated against a print mesh with real UVs so the fill lines up with the printed
 * faces, falling back to a plain cylindrical set when none can be read. Triangles that
 * straddle the atan2 seam are unwrapped, which needs repeat wrapping on the texture.
 */
function prepareDegenerateUvMeshes(
  root: any,
  THREE: any,
  surfaces: PreviewSurfaceBinding[] = [],
  materials: Map<string, any[]> = new Map(),
) {
  root.updateMatrixWorld(true);
  const printNames = new Set(
    (surfaces || [])
      .filter((surface) => surface.role === 'print' && materials.has(surface.materialName))
      .map((surface) => surface.materialName),
  );
  const references: Array<{ obj: any; inside: boolean }> = [];
  const degenerate: any[] = [];
  root.traverse((obj: any) => {
    if (!obj.isMesh || !obj.geometry?.attributes?.position) return;
    const position = obj.geometry.attributes.position;
    if (shouldGenerateCylindricalBodyUvs(position, uvReader(obj.geometry.attributes.uv))) {
      degenerate.push(obj);
      return;
    }
    const name = meshMaterials(obj).map((mat) => mat?.name).find((item) => printNames.has(item));
    if (name) references.push({ obj, inside: mirrorBodyFillOnSurface(name) });
  });

  degenerate.forEach((obj) => {
    const positions = worldPositionReader(THREE, obj);
    const normals = obj.geometry.attributes.normal;
    const facing = wallFacing(positions, normals || null);
    let fit = null;
    for (const { candidate, flipU } of orderUvReferences(references, facing)) {
      const found = fitAngularU(
        worldPositionReader(THREE, candidate.obj),
        uvReader(candidate.obj.geometry.attributes.uv)!,
      );
      if (found) {
        fit = flipU ? flipAngularFit(found) : found;
        break;
      }
    }
    // Per-triangle u needs its own vertices, so shared ones are split first.
    const geometry = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    obj.geometry = geometry;
    obj.updateMatrixWorld(true);
    const flat = worldPositionReader(THREE, obj);
    const generated = fit ? calibratedBodyUvs(flat, fit) : cylindricalBodyUvs(flat);
    unwrapTriangleU(generated);
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(generated, 2));
  });
}

/**
 * A print face with no selected template takes the outside band color.
 * Closed wristbands skip this and keep the material that came with the file.
 */
function paintUntexturedPrints(
  props: Omit<Props, 'modelUrl'>,
  catalog: any[],
  materials: Map<string, any[]>,
  textured: Set<string>,
  fillMapping: { insideMirror: boolean },
  ensureTexture: (name: string, width: number, height: number) => TextureEntry,
  sharedFill: { template: any; state: DraftCanvasState } | null,
) {
  const source = printFaceSource(
    false,
    props.surfaces,
    props.templates,
    catalog,
    props.states,
    props.activeTemplateId,
  );
  const state = source?.state || activeState(props);
  const pattern = state && source?.template && hasMultiColourBodyFill(state)
    ? { template: source.template, state }
    : sharedFill;
  const fill = bodyColourFromDesign(pattern?.state || state, props.variations);
  materials.forEach((mats, name) => {
    if (textured.has(name) || !mats.length) return;
    const inside = mirrorBodyFillOnSurface(name);
    if (!inside && !/print|outside|front/i.test(name)) return;
    mats.forEach((mat) => {
      mat.bumpMap = null;
      if (pattern?.template && pattern.state) {
        const area = printAreaFrame(pattern.template, 0);
        const size = textureSize(area);
        const entry = ensureTexture(`__open__${name}`, size.width, size.height);
        const ctx = entry.canvas.getContext('2d');
        if (!ctx) return;
        drawBodyFillTexture(ctx, pattern.state, area, size.width, size.height, fill, {
          mirrorBodyFill: inside && fillMapping.insideMirror,
        });
        entry.texture.needsUpdate = true;
        mat.map = entry.texture;
        if (mat.color) mat.color.set('#ffffff');
      } else {
        mat.map = null;
        if (mat.color) mat.color.set(fill);
      }
      mat.needsUpdate = true;
    });
  });
}

function sceneUsesCylindricalPrints(root: any, THREE: any): boolean {
  root.updateMatrixWorld?.(true);
  let sawPrint = false;
  let cylindrical = false;
  root.traverse((obj: any) => {
    if (!obj.isMesh || !obj.geometry?.attributes?.position || !obj.geometry?.attributes?.uv) return;
    const names = meshMaterials(obj).map((mat) => mat?.name).filter(Boolean);
    if (!names.some((name: string) => /print|outside|inside|front|back/i.test(name))) return;
    sawPrint = true;
    if (printUvsAreCylindrical(worldPositionReader(THREE, obj), uvReader(obj.geometry.attributes.uv)!)) {
      cylindrical = true;
    }
  });
  return sawPrint ? cylindrical : true;
}

function tuneInsidePrintDepth(root: any, surfaces: PreviewSurfaceBinding[]) {
  const inside = new Set(
    (surfaces || [])
      .filter((surface) => surface.role === 'print' && mirrorBodyFillOnSurface(surface.materialName))
      .map((surface) => surface.materialName),
  );
  if (!inside.size) return;
  root.traverse((obj: any) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    if (!mats.some((mat: any) => mat?.name && inside.has(mat.name))) return;
    obj.renderOrder = 1;
    mats.forEach((mat: any) => {
      if (!mat) return;
      mat.polygonOffset = true;
      mat.polygonOffsetFactor = -1;
      mat.polygonOffsetUnits = -4;
      mat.needsUpdate = true;
    });
  });
}

function collectMaterials(root: any) {
  const map = new Map<string, any[]>();
  root.traverse((obj: any) => {
    if (!obj.isMesh || !obj.material) return;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    list.forEach((mat: any) => {
      if (!mat?.name) return;
      const bucket = map.get(mat.name) || [];
      if (!bucket.includes(mat)) bucket.push(mat);
      map.set(mat.name, bucket);
    });
  });
  return map;
}

function fitCamera(THREE: any, root: any, camera: any, controls: any) {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const points: Array<{ x: number; y: number; z: number }> = [];
  root.traverse?.((obj: any) => {
    const attr = obj?.isMesh ? obj.geometry?.attributes?.position : null;
    if (!attr?.count) return;
    const point = new THREE.Vector3();
    for (let index = 0; index < attr.count; index += 1) {
      point.fromBufferAttribute(attr, index).applyMatrix4(obj.matrixWorld);
      points.push({ x: point.x, y: point.y, z: point.z });
    }
  });
  const distance = previewCameraDistance(
    points,
    { x: center.x, y: center.y, z: center.z },
    { x: size.x, y: size.y, z: size.z },
    camera.fov,
    camera.aspect,
  );
  camera.position.set(
    center.x + distance * PREVIEW_VIEW_OFFSET.x,
    center.y + distance * PREVIEW_VIEW_OFFSET.y,
    center.z + distance * PREVIEW_VIEW_OFFSET.z,
  );
  camera.near = Math.max(distance / 100, 0.01);
  camera.far = distance * 100;
  camera.lookAt(center);
  controls.target.copy(center);
  controls.update();
}
