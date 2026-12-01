import type { DraftKnockoutOptions, KnockoutReliefMode } from './types';
import {
  applyDebossFromMask,
  applyEmbossFromMask,
  embossSurfaceOptions,
  engravedMetricsForSize,
  type DebossOptions,
} from './engravedEffect';

export const DEFAULT_KNOCKOUT_WHITE_THRESHOLD = 248;

export interface KnockoutMaskSource {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

const PALETTE_TOLERANCE = 16;
const MIN_AREA_SHARE = 0.015;
const GROUND_ENCLOSURE = 0.6;
const DEBOSS_BASE_DARKEN = 0.82;
const DEBOSS_GROOVE_DARKEN = 0.82 * 0.78;
const OUTLINE_GROOVE_DARKEN = 0.82 * 0.7;
const LOGO_REFERENCE_PX = 270;

export interface ColourKnockoutMaskOptions {
  whiteThreshold?: number;
  relief?: KnockoutReliefMode;
  colourMode?: 'auto' | 'flat';
  paletteTolerance?: number;
  minAreaShare?: number;
  groundEnclosure?: number;
}

interface ColourCluster {
  n: number;
  rgb: [number, number, number];
  lab: [number, number, number];
  lum: number;
}

function clampByte(value: number): number {
  return Math.min(255, Math.max(0, Math.round(value)));
}

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const rl = srgbToLinear(r);
  const gl = srgbToLinear(g);
  const bl = srgbToLinear(b);
  const x = (0.4124 * rl + 0.3576 * gl + 0.1805 * bl) / 0.95047;
  const y = (0.2126 * rl + 0.7152 * gl + 0.0722 * bl);
  const z = (0.0193 * rl + 0.1192 * gl + 0.9505 * bl) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? t ** (1 / 3) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function labDist(a: [number, number, number], b: [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Detect whether the image data uses a meaningful alpha channel. */
export function imageUsesAlphaChannel(source: KnockoutMaskSource): boolean {
  const { data } = source;
  let opaque = 0;
  let transparent = 0;
  for (let index = 3; index < data.length; index += 4) {
    if (data[index] <= 10) transparent += 1;
    else if (data[index] >= 250) opaque += 1;
  }
  if (transparent === 0) return false;
  return transparent > 0 && opaque > 0;
}

export function buildKnockoutMaskAlphasLegacy(
  source: KnockoutMaskSource,
  whiteThreshold = DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
): Uint8ClampedArray {
  const { data, width, height } = source;
  const mask = new Uint8ClampedArray(width * height);
  const usesAlpha = imageUsesAlphaChannel(source);
  const threshold = Math.min(255, Math.max(0, Math.round(whiteThreshold)));
  for (let offset = 0, pixel = 0; offset < data.length; offset += 4, pixel += 1) {
    const red = data[offset];
    const green = data[offset + 1];
    const blue = data[offset + 2];
    const alpha = data[offset + 3];
    if (usesAlpha) {
      if (alpha <= 10) {
        mask[pixel] = 0;
        continue;
      }
      const minChannel = Math.min(red, green, blue);
      if (minChannel >= threshold) {
        mask[pixel] = 0;
        continue;
      }
      mask[pixel] = Math.min(255, Math.round((alpha / 255) * 255));
      continue;
    }
    const minChannel = Math.min(red, green, blue);
    if (minChannel >= threshold) {
      mask[pixel] = 0;
      continue;
    }
    const luminance = (0.299 * red) + (0.587 * green) + (0.114 * blue);
    const cut = 255 - luminance;
    mask[pixel] = Math.min(255, Math.round(cut));
  }
  return mask;
}

function buildPresence(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  usesAlpha: boolean,
  threshold: number,
): Uint8ClampedArray {
  const presence = new Uint8ClampedArray(w * h);
  for (let p = 0, o = 0; p < w * h; p += 1, o += 4) {
    const present = (!usesAlpha || data[o + 3] > 10)
      && Math.min(data[o], data[o + 1], data[o + 2]) < threshold;
    presence[p] = present ? 255 : 0;
  }
  return presence;
}

function extractPalette(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  cover: Uint8ClampedArray,
  opts: ColourKnockoutMaskOptions,
): { clusters: ColourCluster[]; total: number } {
  const tol = opts.paletteTolerance ?? PALETTE_TOLERANCE;
  const minShare = opts.minAreaShare ?? MIN_AREA_SHARE;
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  let total = 0;
  const at = (x: number, y: number) => y * w + x;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const p = at(x, y);
      if (cover[p] < 250) continue;
      const o = p * 4;
      let flat = true;
      for (const q of [p - 1, p + 1, p - w, p + w]) {
        if (cover[q] < 250) {
          flat = false;
          break;
        }
        const oq = q * 4;
        if (
          Math.abs(data[oq] - data[o]) > 10
          || Math.abs(data[oq + 1] - data[o + 1]) > 10
          || Math.abs(data[oq + 2] - data[o + 2]) > 10
        ) {
          flat = false;
          break;
        }
      }
      if (!flat) continue;
      const key = (data[o] >> 3) << 10 | (data[o + 1] >> 3) << 5 | (data[o + 2] >> 3);
      let bin = bins.get(key);
      if (!bin) {
        bin = { n: 0, r: 0, g: 0, b: 0 };
        bins.set(key, bin);
      }
      bin.n += 1;
      bin.r += data[o];
      bin.g += data[o + 1];
      bin.b += data[o + 2];
      total += 1;
    }
  }
  let list = [...bins.values()].map((b) => ({
    n: b.n,
    rgb: [b.r / b.n, b.g / b.n, b.b / b.n] as [number, number, number],
  })).sort((a, b) => b.n - a.n);
  const clusters: ColourCluster[] = [];
  while (list.length) {
    const seed = list[0];
    const sl = rgbToLab(...seed.rgb);
    const rest: typeof list = [];
    const mem: typeof list = [];
    for (const b of list) {
      if (labDist(rgbToLab(...b.rgb), sl) < tol) mem.push(b);
      else rest.push(b);
    }
    let n = 0;
    let r = 0;
    let g = 0;
    let bb = 0;
    for (const m of mem) {
      n += m.n;
      r += m.rgb[0] * m.n;
      g += m.rgb[1] * m.n;
      bb += m.rgb[2] * m.n;
    }
    const rgb: [number, number, number] = [r / n, g / n, bb / n];
    const lab = rgbToLab(...rgb);
    const lum = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    clusters.push({ n, rgb, lab, lum });
    list = rest;
  }
  const kept = clusters.filter((c) => c.n / Math.max(1, total) >= minShare)
    .sort((a, b) => b.n - a.n);
  return { clusters: kept, total };
}

function memberships(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  cover: Uint8ClampedArray,
  clusters: ColourCluster[],
): { mem: Float32Array[]; label: Int16Array } {
  const n = clusters.length;
  const mem = clusters.map(() => new Float32Array(w * h));
  const label = new Int16Array(w * h);
  label.fill(-1);
  for (let p = 0; p < w * h; p += 1) {
    if (!cover[p]) continue;
    const o = p * 4;
    const lab = rgbToLab(data[o], data[o + 1], data[o + 2]);
    let sum = 0;
    const ws = new Array<number>(n);
    let best = 0;
    let bd = 1e9;
    for (let i = 0; i < n; i += 1) {
      const d = labDist(lab, clusters[i].lab);
      ws[i] = 1 / ((d + 1) ** 3);
      sum += ws[i];
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    for (let i = 0; i < n; i += 1) {
      mem[i][p] = ws[i] / sum;
    }
    label[p] = best;
  }
  return { mem, label };
}

function findGround(
  label: Int16Array,
  cover: Uint8ClampedArray,
  w: number,
  h: number,
  clusters: ColourCluster[],
  enclosure = GROUND_ENCLOSURE,
): number {
  const covTotal = cover.reduce((a, v) => a + (v > 0 ? 1 : 0), 0);
  for (let g = 0; g < clusters.length; g += 1) {
    const seen = new Uint8Array(w * h);
    const stack: number[] = [];
    const isG = (p: number) => cover[p] > 0 && label[p] === g;
    const push = (p: number) => {
      if (!seen[p] && !isG(p)) {
        seen[p] = 1;
        stack.push(p);
      }
    };
    for (let x = 0; x < w; x += 1) {
      push(x);
      push((h - 1) * w + x);
    }
    for (let y = 0; y < h; y += 1) {
      push(y * w);
      push(y * w + w - 1);
    }
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w;
      const y = (p / w) | 0;
      if (x > 0) push(p - 1);
      if (x < w - 1) push(p + 1);
      if (y > 0) push(p - w);
      if (y < h - 1) push(p + w);
    }
    let nonG = 0;
    let enclosed = 0;
    let gArea = 0;
    for (let p = 0; p < w * h; p += 1) {
      if (cover[p] > 0) {
        if (label[p] === g) gArea += 1;
        else {
          nonG += 1;
          if (!seen[p]) enclosed += 1;
        }
      }
    }
    if (
      nonG > 0
      && enclosed / nonG >= enclosure
      && nonG / covTotal >= 0.02
      && gArea / covTotal >= 0.25
    ) {
      return g;
    }
  }
  return -1;
}

function dilateSoft(edge: Float32Array, w: number, h: number, radius: number): Float32Array {
  let cur = edge;
  for (let k = 0; k < radius; k += 1) {
    const nx = new Float32Array(w * h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const p = y * w + x;
        let m = cur[p];
        if (x > 0) m = Math.max(m, cur[p - 1]);
        if (x < w - 1) m = Math.max(m, cur[p + 1]);
        if (y > 0) m = Math.max(m, cur[p - w]);
        if (y < h - 1) m = Math.max(m, cur[p + w]);
        nx[p] = m;
      }
    }
    cur = nx;
  }
  return cur;
}

function toBytes(floats: Float32Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(floats.length);
  for (let i = 0; i < floats.length; i += 1) {
    out[i] = clampByte(Math.min(1, Math.max(0, floats[i])) * 255);
  }
  return out;
}

function maskCanvasFrom(alphas: Uint8ClampedArray, w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(w, h);
  for (let p = 0, o = 0; p < alphas.length; p += 1, o += 4) {
    img.data[o] = 255;
    img.data[o + 1] = 255;
    img.data[o + 2] = 255;
    img.data[o + 3] = alphas[p];
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Groove seeds: island labels only, where a covered neighbour differs (not art silhouette). */
function islandEdgeMask(
  label: Int16Array,
  cover: Uint8ClampedArray,
  w: number,
  h: number,
  ground = -1,
): Float32Array {
  const edge = new Float32Array(w * h);
  const neighbourOffsets = [
    [-1, 0], [1, 0], [0, -1], [0, 1],
    [-1, -1], [1, -1], [-1, 1], [1, 1],
  ];
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const p = y * w + x;
      if (!cover[p]) continue;
      const l = label[p];
      if (ground >= 0 && l === ground) continue;
      for (const [dx, dy] of neighbourOffsets) {
        const np = (y + dy) * w + (x + dx);
        if (!cover[np]) continue;
        if (label[np] !== l) {
          edge[p] = 1;
          break;
        }
      }
    }
  }
  return edge;
}

function grooveIslandClip(
  gr: Float32Array,
  label: Int16Array,
  ground: number,
): void {
  if (ground < 0) return;
  for (let p = 0; p < gr.length; p += 1) {
    if (label[p] === ground) gr[p] = 0;
  }
}

function buildIslandGrooveAlphas(
  analysis: ColourKnockoutAnalysis,
  grooveScale = 1,
): Float32Array {
  const { w, h, label, cover, covF, ground } = analysis;
  const rr = Math.max(1, Math.round((Math.max(w, h) / LOGO_REFERENCE_PX) * grooveScale));
  const edge = islandEdgeMask(label, cover, w, h, ground);
  const gr = dilateSoft(edge, w, h, rr);
  grooveIslandClip(gr, label, ground);
  for (let p = 0; p < w * h; p += 1) gr[p] *= covF[p];
  return gr;
}

/** @internal exported for fixture tests */
export function grooveAlphasAtDiscSilhouette(
  source: KnockoutMaskSource,
  options?: ColourKnockoutMaskOptions,
): number {
  const analysis = analyseColourKnockout(source, options);
  if (!analysis || analysis.ground < 0) return -1;
  const gr = buildIslandGrooveAlphas(analysis);
  const { presence, label, ground, w, h } = analysis;
  let max = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const p = y * w + x;
      if (!presence[p] || label[p] !== ground) continue;
      const touchesExterior = (
        (x === 0 || !presence[p - 1])
        || (x === w - 1 || !presence[p + 1])
        || (y === 0 || !presence[p - w])
        || (y === h - 1 || !presence[p + w])
      );
      if (touchesExterior) max = Math.max(max, gr[p]);
    }
  }
  return max;
}

interface ColourKnockoutAnalysis {
  w: number;
  h: number;
  clusters: ColourCluster[];
  label: Int16Array;
  mem: Float32Array[];
  cover: Uint8ClampedArray;
  presence: Uint8ClampedArray;
  covF: Float32Array;
  ground: number;
  mode: 'legacy' | 'ground-islands-outline' | 'outline';
}

function analyseColourKnockout(
  source: KnockoutMaskSource,
  options?: ColourKnockoutMaskOptions,
): ColourKnockoutAnalysis | null {
  const whiteThreshold = options?.whiteThreshold ?? DEFAULT_KNOCKOUT_WHITE_THRESHOLD;
  const threshold = Math.min(255, Math.max(0, Math.round(whiteThreshold)));
  const { width: w, height: h, data } = source;
  const usesAlpha = imageUsesAlphaChannel(source);
  const legacyCover = buildKnockoutMaskAlphasLegacy(source, whiteThreshold);
  const presence = buildPresence(data, w, h, usesAlpha, threshold);
  const { clusters } = extractPalette(data, w, h, presence, options || {});
  if (clusters.length < 2 || clusters.length >= 5) return null;

  const { mem, label } = memberships(data, w, h, presence, clusters);
  const cover = new Uint8ClampedArray(w * h);
  for (let p = 0, o = 0; p < w * h; p += 1, o += 4) {
    if (!presence[p]) {
      cover[p] = 0;
      continue;
    }
    if (usesAlpha) {
      cover[p] = legacyCover[p];
      continue;
    }
    const lum = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
    const cl = clusters[label[p]].lum;
    cover[p] = clampByte(255 * Math.min(1, (255 - lum) / Math.max(8, 255 - cl)));
  }
  const covF = new Float32Array(w * h);
  for (let p = 0; p < w * h; p += 1) covF[p] = cover[p] / 255;

  const ground = findGround(
    label,
    presence,
    w,
    h,
    clusters,
    options?.groundEnclosure ?? GROUND_ENCLOSURE,
  );
  const mode: ColourKnockoutAnalysis['mode'] = ground >= 0
    ? 'ground-islands-outline'
    : 'outline';

  return {
    w, h, clusters, label, mem, cover, presence, covF, ground, mode,
  };
}

function debossOpts(
  bandOpts: DebossOptions,
  darkenFactor: number,
): DebossOptions {
  return { ...bandOpts, darkenFactor };
}

function applyReliefPass(
  ctx: CanvasRenderingContext2D,
  alphas: Uint8ClampedArray,
  w: number,
  h: number,
  bandOpts: DebossOptions,
  metrics: ReturnType<typeof engravedMetricsForSize>,
  relief: KnockoutReliefMode,
  darkenFactor: number,
): void {
  const mask = maskCanvasFrom(alphas, w, h);
  if (!mask) return;
  const opts = debossOpts(bandOpts, darkenFactor);
  if (relief === 'emboss') {
    applyEmbossFromMask(ctx, mask, w, h, embossSurfaceOptions(opts), metrics);
  } else {
    applyDebossFromMask(ctx, mask, w, h, opts, metrics);
  }
}

export function buildColourAwareKnockoutMaskAlphas(
  source: KnockoutMaskSource,
  options?: ColourKnockoutMaskOptions,
): Uint8ClampedArray | null {
  const analysis = analyseColourKnockout(source, options);
  if (!analysis) return null;
  const { w, h, ground, mem, label, covF, cover, mode } = analysis;
  const legacy = buildKnockoutMaskAlphasLegacy(source, options?.whiteThreshold);
  const composite = new Uint8ClampedArray(w * h);

  if (mode === 'ground-islands-outline' && ground >= 0) {
    for (let p = 0; p < w * h; p += 1) {
      if (!cover[p]) {
        composite[p] = 0;
        continue;
      }
      composite[p] = clampByte(mem[ground][p] * covF[p] * 255);
    }
    const gr = buildIslandGrooveAlphas(analysis);
    for (let p = 0; p < w * h; p += 1) {
      if (gr[p] > 0) {
        composite[p] = Math.max(composite[p], clampByte(gr[p] * 255));
      }
    }
    return composite;
  }

  composite.set(legacy);
  const gr = buildIslandGrooveAlphas({ ...analysis, ground: -1 });
  for (let p = 0; p < w * h; p += 1) {
    if (gr[p] > 0) composite[p] = Math.max(composite[p], clampByte(gr[p] * 200));
  }
  return composite;
}

export function renderColourAwareKnockoutCanvas(
  source: KnockoutMaskSource,
  width: number,
  height: number,
  fill: string,
  options: DraftKnockoutOptions | undefined,
  referenceSize?: number,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const analysis = analyseColourKnockout(source, {
    whiteThreshold: options?.whiteThreshold,
    relief: options?.relief,
    colourMode: options?.colourMode,
  });
  if (!analysis) return null;

  const relief = options?.relief === 'emboss' ? 'emboss' : 'deboss';
  const {
    w, h, ground, mem, label, covF, cover, mode,
  } = analysis;
  const metrics = engravedMetricsForSize(referenceSize ?? Math.max(width, height));
  const bandOpts: DebossOptions = {
    bandColour: options?.bandColour || fill || '#111111',
    insideColourHint: options?.insideColourHint ?? fill,
    insideBlend: options?.insideBlend,
    darkenFactor: DEBOSS_BASE_DARKEN,
  };

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d');
  if (!octx) return null;

  const pass = (alphas: Uint8ClampedArray, darkenFactor: number) => {
    const layer = document.createElement('canvas');
    layer.width = w;
    layer.height = h;
    const lctx = layer.getContext('2d');
    if (!lctx) return;
    applyReliefPass(lctx, alphas, w, h, bandOpts, metrics, relief, darkenFactor);
    octx.drawImage(layer, 0, 0);
  };

  if (mode === 'ground-islands-outline' && ground >= 0) {
    const groundA = new Float32Array(w * h);
    for (let p = 0; p < w * h; p += 1) groundA[p] = mem[ground][p] * covF[p];
    pass(toBytes(groundA), DEBOSS_BASE_DARKEN);

    pass(toBytes(buildIslandGrooveAlphas(analysis)), DEBOSS_GROOVE_DARKEN);
    return out;
  }

  pass(cover, DEBOSS_BASE_DARKEN);
  pass(toBytes(buildIslandGrooveAlphas(analysis)), OUTLINE_GROOVE_DARKEN);
  return out;
}

export function resolveKnockoutColourMode(
  options?: Pick<DraftKnockoutOptions, 'colourMode' | 'relief' | 'engravedDepth'>,
  relief?: KnockoutReliefMode,
): 'auto' | 'flat' {
  if (options?.colourMode === 'flat') return 'flat';
  if (options?.colourMode === 'auto') return 'auto';
  const mode = relief ?? (options?.engravedDepth ? 'deboss' : 'flat');
  if (mode === 'flat') return 'flat';
  return 'auto';
}

export function buildKnockoutMaskAlphas(
  source: KnockoutMaskSource,
  whiteThreshold = DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
  options?: ColourKnockoutMaskOptions,
): Uint8ClampedArray {
  const relief = options?.relief ?? 'flat';
  const colourMode = options?.colourMode
    ?? (relief !== 'flat' ? 'auto' : 'flat');
  if (colourMode === 'auto' && relief !== 'flat') {
    const colourMask = buildColourAwareKnockoutMaskAlphas(source, {
      whiteThreshold,
      relief,
      colourMode,
    });
    if (colourMask) return colourMask;
  }
  return buildKnockoutMaskAlphasLegacy(source, whiteThreshold);
}