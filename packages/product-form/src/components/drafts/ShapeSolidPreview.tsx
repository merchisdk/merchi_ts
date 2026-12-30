'use client';
import * as React from 'react';
import { useEffect, useRef } from 'react';
import { acrylicDepthPixels, parseSvgContour, ShapeContour, smoothClosed } from '../../utils/shapeSolid';

interface Props {
  cutUrl: string;
  textureUrl: string;
  widthMm?: number | null;
  heightMm?: number | null;
  depthMm?: number | null;
  active?: boolean;
}

function sizeLabel(widthMm?: number | null, heightMm?: number | null): string | null {
  const width = Number(widthMm);
  const height = Number(heightMm);
  if (!(width > 0) || !(height > 0)) return null;
  return `${width} x ${height} mm`;
}

export default function ShapeSolidPreview({
  cutUrl,
  textureUrl,
  widthMm,
  heightMm,
  depthMm,
  active = true,
}: Props) {
  const label = sizeLabel(widthMm, heightMm);
  const hostRef = useRef<HTMLDivElement>(null);
  const resizeRef = useRef<() => void>(() => {});
  const [error, setError] = React.useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !cutUrl || !textureUrl) return undefined;
    let cancelled = false;
    let dispose = () => {};
    setError(null);
    mountSolid(host, { cutUrl, textureUrl, widthMm, depthMm }).then((view) => {
      if (cancelled) {
        view.dispose();
        return;
      }
      dispose = view.dispose;
      resizeRef.current = view.resize;
      view.resize();
    }).catch((err: unknown) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : 'Could not build the solid');
      }
    });
    return () => {
      cancelled = true;
      resizeRef.current = () => {};
      dispose();
    };
  }, [cutUrl, textureUrl, widthMm, depthMm]);

  useEffect(() => {
    if (!active) return undefined;
    const frame = requestAnimationFrame(() => resizeRef.current());
    return () => cancelAnimationFrame(frame);
  }, [active]);

  return (
    <div className='merchi-product-draft-preview3d' ref={hostRef}>
      {error ? <p className='merchi-product-draft-canvas-fallback'>{error}</p> : null}
      {label ? (
        <div className='merchi-product-draft-preview3d-size' aria-live='polite'>
          <span className='merchi-product-draft-preview3d-size-label'>{label}</span>
          <span className='merchi-product-draft-preview3d-scale' aria-hidden='true'>
            <span className='merchi-product-draft-preview3d-scale-bar' />
            <span>{Math.max(Number(widthMm) || 0, Number(heightMm) || 0)} mm</span>
          </span>
        </div>
      ) : null}
    </div>
  );
}

async function mountSolid(
  host: HTMLDivElement,
  source: { cutUrl: string; textureUrl: string; widthMm?: number | null; depthMm?: number | null },
) {
  const THREE = await import('three');
  const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');
  const svg = await fetch(source.cutUrl).then((response) => {
    if (!response.ok) throw new Error('Could not load the cut path');
    return response.text();
  });
  const contour = parseSvgContour(svg);
  if (!contour) throw new Error('The cut path has no outline');

  let disposed = false;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#09090b');
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  scene.add(new THREE.AmbientLight(0xffffff, 0.85));
  const key = new THREE.DirectionalLight(0xffffff, 1.2);
  key.position.set(2, 3, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 0.55);
  rim.position.set(-3, 1, 2);
  scene.add(rim);

  let frameId = 0;
  function resize() {
    const width = Math.max(host.clientWidth, 1);
    const height = Math.max(host.clientHeight, 1);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  function frame() {
    if (disposed) return;
    frameId = requestAnimationFrame(frame);
    controls.update();
    renderer.render(scene, camera);
  }
  frame();

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frameId);
    observer.disconnect();
    controls.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
  }

  try {
    const texture = await loadTexture(THREE, source.textureUrl);
    if (disposed) {
      texture.dispose();
      return { dispose, resize };
    }
    const mesh = buildSolid(THREE, contour, texture, source.widthMm, source.depthMm);
    scene.add(mesh);
    fitCamera(THREE, mesh, camera, controls);
    resize();
    return { dispose, resize };
  } catch (err) {
    dispose();
    throw err;
  }
}

function loadTexture(THREE: any, url: string) {
  return new Promise<any>((resolve, reject) => {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(url, (texture: any) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
      resolve(texture);
    }, undefined, () => reject(new Error('Could not load the artwork')));
  });
}

function buildSolid(
  THREE: any,
  contour: ShapeContour,
  texture: any,
  widthMm?: number | null,
  depthMm?: number | null,
) {
  const points = counterClockwise({ ...contour, points: smoothClosed(contour.points) });
  const shape = new THREE.Shape();
  points.forEach(([x, y], index) => {
    const py = contour.height - y;
    if (index === 0) shape.moveTo(x, py);
    else shape.lineTo(x, py);
  });
  (contour.holes || []).forEach((ring) => {
    const holePoints = counterClockwise({ ...contour, points: smoothClosed(ring) }).slice().reverse();
    const hole = new THREE.Path();
    holePoints.forEach(([x, y], index) => {
      const py = contour.height - y;
      if (index === 0) hole.moveTo(x, py);
      else hole.lineTo(x, py);
    });
    shape.holes.push(hole);
  });
  const depth = acrylicDepthPixels(contour.width, widthMm, depthMm);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 1,
    UVGenerator: {
      generateTopUV: (_geometry: unknown, vertices: number[], a: number, b: number, c: number) => {
        const uv = (index: number) => new THREE.Vector2(
          vertices[index * 3] / contour.width,
          vertices[index * 3 + 1] / contour.height,
        );
        return [uv(a), uv(b), uv(c)];
      },
      generateSideWallUV: () => [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(1, 0),
        new THREE.Vector2(1, 1),
        new THREE.Vector2(0, 1),
      ],
    },
  });
  const lid = geometry.groups[0];
  const side = geometry.groups[1];
  const half = Math.floor(lid.count / 2);
  geometry.clearGroups();
  geometry.addGroup(lid.start, half, 0);
  geometry.addGroup(lid.start + half, lid.count - half, 1);
  if (side) geometry.addGroup(side.start, side.count, 2);
  geometry.computeVertexNormals();
  geometry.center();

  const acrylic = { color: 0xffffff, roughness: 0.42, metalness: 0.02 };
  const mesh = new THREE.Mesh(geometry, [
    new THREE.MeshStandardMaterial(acrylic),
    new THREE.MeshStandardMaterial({ ...acrylic, map: texture, roughness: 0.32 }),
    new THREE.MeshStandardMaterial(acrylic),
  ]);
  mesh.scale.setScalar(1 / Math.max(contour.width, contour.height));
  return mesh;
}

function counterClockwise(contour: ShapeContour): Array<[number, number]> {
  let sum = 0;
  const { points, height } = contour;
  for (let index = 0; index < points.length; index += 1) {
    const [x1, y1] = points[index];
    const [x2, y2] = points[(index + 1) % points.length];
    sum += x1 * (height - y2) - x2 * (height - y1);
  }
  return sum < 0 ? [...points].reverse() : points;
}

function fitCamera(THREE: any, root: any, camera: any, controls: any) {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(size.x, size.y, size.z, 0.001) * 0.5;
  const distance = radius / Math.sin((camera.fov * Math.PI) / 360);
  camera.position.set(
    center.x + distance * 0.62,
    center.y + distance * 0.28,
    center.z + distance * 0.78,
  );
  camera.near = Math.max(distance / 100, 0.001);
  camera.far = distance * 100;
  camera.lookAt(center);
  controls.target.copy(center);
  controls.update();
}
