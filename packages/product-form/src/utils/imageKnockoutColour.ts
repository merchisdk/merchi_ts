import type { DraftKnockoutOptions, KnockoutReliefMode } from './types';

export const DEFAULT_KNOCKOUT_WHITE_THRESHOLD = 248;

export interface KnockoutMaskSource {
  width: number;
  height: number;
  data: Uint8ClampedArray;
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

const MAX_ANALYSIS_PX = 256;
const PALETTE_MERGE_DELTA_E = 16;
const MIN_PALETTE_AREA_FRACTION = 0.015;
const GROOVE_ALPHA = 200;
const LABEL_MAX_DELTA_E = 28;

interface Lab {
  l: number;
  a: number;
  b: number;
}

interface PaletteEntry {
  r: number;
  g: number;
  b: number;
  lab: Lab;
  area: number;
}

export interface ColourKnockoutMaskOptions {
  whiteThreshold?: number;
  relief?: KnockoutReliefMode;
  colourMode?: 'auto' | 'flat';
}

function clampByte(value: number): number {
  return Math.min(255, Math.max(0, Math.round(value)));
}

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function rgbToLab(r: number, g: number, b: number): Lab {
  const rl = srgbToLinear(r);
  const gl = srgbToLinear(g);
  const bl = srgbToLinear(b);
  const x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / 0.95047;
  const y = (rl * 0.2126729 + gl * 0.7151522 + bl * 0.072175) / 1.0;
  const z = (rl * 0.0193339 + gl * 0.119192 + bl * 0.9503041) / 1.08883;
  const fx = x > 0.008856 ? x ** (1 / 3) : (7.787 * x) + (16 / 116);
  const fy = y > 0.008856 ? y ** (1 / 3) : (7.787 * y) + (16 / 116);
  const fz = z > 0.008856 ? z ** (1 / 3) : (7.787 * z) + (16 / 116);
  return {
    l: (116 * fy) - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

export function deltaE76(a: Lab, b: Lab): number {
  const dl = a.l - b.l;
  const da = a.a - b.a;
  const db = a.b - b.b;
  return Math.sqrt(dl * dl + da * da + db * db);
}

function pixelIsKnockoutCandidate(
  r: number,
  g: number,
  b: number,
  alpha: number,
  usesAlpha: boolean,
  threshold: number,
): boolean {
  if (usesAlpha) {
    if (alpha <= 10) return false;
    const minChannel = Math.min(r, g, b);
    if (minChannel >= threshold) return false;
    return true;
  }
  const minChannel = Math.min(r, g, b);
  return minChannel < threshold;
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

function analysisScale(width: number, height: number): { scaleW: number; scaleH: number } {
  const maxSide = Math.max(width, height, 1);
  if (maxSide <= MAX_ANALYSIS_PX) {
    return { scaleW: width, scaleH: height };
  }
  const factor = MAX_ANALYSIS_PX / maxSide;
  return {
    scaleW: Math.max(1, Math.round(width * factor)),
    scaleH: Math.max(1, Math.round(height * factor)),
  };
}

function sampleDownscaledIndices(
  width: number,
  height: number,
  scaleW: number,
  scaleH: number,
): Int32Array {
  const total = scaleW * scaleH;
  const indices = new Int32Array(total);
  for (let sy = 0; sy < scaleH; sy += 1) {
    const y = Math.min(height - 1, Math.floor((sy + 0.5) * height / scaleH));
    for (let sx = 0; sx < scaleW; sx += 1) {
      const x = Math.min(width - 1, Math.floor((sx + 0.5) * width / scaleW));
      indices[sy * scaleW + sx] = y * width + x;
    }
  }
  return indices;
}

function mergePalette(entries: PaletteEntry[]): PaletteEntry[] {
  const merged: PaletteEntry[] = [];
  for (const entry of entries) {
    let found = false;
    for (const bucket of merged) {
      if (deltaE76(entry.lab, bucket.lab) <= PALETTE_MERGE_DELTA_E) {
        const total = bucket.area + entry.area;
        bucket.r = Math.round((bucket.r * bucket.area + entry.r * entry.area) / total);
        bucket.g = Math.round((bucket.g * bucket.area + entry.g * entry.area) / total);
        bucket.b = Math.round((bucket.b * bucket.area + entry.b * entry.area) / total);
        bucket.lab = rgbToLab(bucket.r, bucket.g, bucket.b);
        bucket.area = total;
        found = true;
        break;
      }
    }
    if (!found) merged.push({ ...entry });
  }
  return merged.sort((a, b) => b.area - a.area);
}

function buildPalette(
  data: Uint8ClampedArray,
  sampleIndices: Int32Array,
  usesAlpha: boolean,
  threshold: number,
): PaletteEntry[] {
  const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();
  let covered = 0;
  for (let pixel = 0, offset = 0; offset < data.length; offset += 4, pixel += 1) {
    const r = data[offset];
    const g = data[offset + 1];
    const b = data[offset + 2];
    const a = data[offset + 3];
    if (pixelIsKnockoutCandidate(r, g, b, a, usesAlpha, threshold)) {
      covered += 1;
    }
  }
  for (let i = 0; i < sampleIndices.length; i += 1) {
    const px = sampleIndices[i];
    const offset = px * 4;
    const r = data[offset];
    const g = data[offset + 1];
    const b = data[offset + 2];
    const a = data[offset + 3];
    if (!pixelIsKnockoutCandidate(r, g, b, a, usesAlpha, threshold)) continue;
    if (a < 250) continue;
    const key = `${(r >> 3)},${(g >> 3)},${(b >> 3)}`;
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
      bucket.count += 1;
    } else {
      buckets.set(key, { r, g, b, count: 1 });
    }
  }
  if (covered === 0) return [];
  const minArea = covered * MIN_PALETTE_AREA_FRACTION;
  const entries: PaletteEntry[] = [];
  buckets.forEach((bucket) => {
    if (bucket.count < minArea) return;
    const r = Math.round(bucket.r / bucket.count);
    const g = Math.round(bucket.g / bucket.count);
    const b = Math.round(bucket.b / bucket.count);
    entries.push({
      r, g, b, lab: rgbToLab(r, g, b), area: bucket.count,
    });
  });
  return mergePalette(entries);
}

function nearestPaletteIndex(r: number, g: number, b: number, palette: PaletteEntry[]): number {
  const lab = rgbToLab(r, g, b);
  let best = -1;
  let bestDist = LABEL_MAX_DELTA_E + 1;
  for (let i = 0; i < palette.length; i += 1) {
    const d = deltaE76(lab, palette[i].lab);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return bestDist <= LABEL_MAX_DELTA_E ? best : -1;
}

function labelGrid(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  palette: PaletteEntry[],
  usesAlpha: boolean,
  threshold: number,
): Int8Array {
  const labels = new Int8Array(width * height);
  labels.fill(-1);
  for (let pixel = 0, offset = 0; offset < data.length; offset += 4, pixel += 1) {
    const r = data[offset];
    const g = data[offset + 1];
    const b = data[offset + 2];
    const a = data[offset + 3];
    if (!pixelIsKnockoutCandidate(r, g, b, a, usesAlpha, threshold)) continue;
    labels[pixel] = nearestPaletteIndex(r, g, b, palette);
  }
  return labels;
}

function downsampleLabels(
  labels: Int8Array,
  width: number,
  height: number,
  scaleW: number,
  scaleH: number,
): Int8Array {
  const out = new Int8Array(scaleW * scaleH);
  for (let sy = 0; sy < scaleH; sy += 1) {
    const y = Math.min(height - 1, Math.floor((sy + 0.5) * height / scaleH));
    for (let sx = 0; sx < scaleW; sx += 1) {
      const x = Math.min(width - 1, Math.floor((sx + 0.5) * width / scaleW));
      out[sy * scaleW + sx] = labels[y * width + x];
    }
  }
  return out;
}

function regionStats(
  labels: Int8Array,
  gridW: number,
  colourCount: number,
): { area: number; cx: number; cy: number }[] {
  const stats = Array.from({ length: colourCount }, () => ({ area: 0, cx: 0, cy: 0 }));
  for (let i = 0; i < labels.length; i += 1) {
    const label = labels[i];
    if (label < 0 || label >= colourCount) continue;
    stats[label].area += 1;
    const x = i % gridW;
    const y = Math.floor(i / gridW);
    stats[label].cx += x;
    stats[label].cy += y;
  }
  for (const s of stats) {
    if (s.area > 0) {
      s.cx /= s.area;
      s.cy /= s.area;
    }
  }
  return stats;
}

function labelTouchesExterior(labels: Int8Array, w: number, h: number, label: number): boolean {
  const neighbours = [
    [-1, 0], [1, 0], [0, -1], [0, 1],
    [-1, -1], [1, -1], [-1, 1], [1, 1],
  ];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (labels[y * w + x] !== label) continue;
      for (const [dx, dy] of neighbours) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) return true;
        const there = labels[ny * w + nx];
        if (there < 0) return true;
      }
    }
  }
  return false;
}

function detectGroundIndex(labels: Int8Array, w: number, h: number, colourCount: number): number {
  const stats = regionStats(labels, w, colourCount);
  const exterior = [];
  for (let label = 0; label < colourCount; label += 1) {
    if (stats[label].area === 0) continue;
    if (!labelTouchesExterior(labels, w, h, label)) continue;
    exterior.push(label);
  }
  if (exterior.length === 0) return -1;
  exterior.sort((a, b) => stats[b].area - stats[a].area);
  if (exterior.length === 1) return exterior[0];
  const dominant = exterior[0];
  const runnerUp = exterior[1];
  if (stats[dominant].area >= stats[runnerUp].area * 1.35) {
    return dominant;
  }
  return -1;
}

function grooveRadiusPx(width: number, height: number): number {
  const ref = Math.max(width, height, 1);
  return Math.max(1, Math.round((1.25 * ref) / 256));
}

function applyGrooveAlongBoundaries(
  mask: Uint8ClampedArray,
  labels: Int8Array,
  width: number,
  height: number,
  predicate: (here: number, neighbour: number) => boolean,
  grooveValue: number,
): void {
  const radius = grooveRadiusPx(width, height);
  const boundary = new Uint8Array(mask.length);
  const neighbours = [
    [-1, 0], [1, 0], [0, -1], [0, 1],
    [-1, -1], [1, -1], [-1, 1], [1, 1],
  ];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x;
      const here = labels[pixel];
      if (here < 0) continue;
      for (const [dx, dy] of neighbours) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
          if (predicate(here, -1)) boundary[pixel] = 1;
          continue;
        }
        const there = labels[ny * width + nx];
        if (predicate(here, there)) {
          boundary[pixel] = 1;
          break;
        }
      }
    }
  }
  if (radius <= 1) {
    for (let i = 0; i < boundary.length; i += 1) {
      if (boundary[i]) mask[i] = grooveValue;
    }
    return;
  }
  const dilated = new Uint8Array(boundary.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x;
      if (!boundary[pixel]) continue;
      for (let dy = -radius; dy <= radius; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (dx * dx + dy * dy > radius * radius) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          dilated[ny * width + nx] = 1;
        }
      }
    }
  }
  for (let i = 0; i < dilated.length; i += 1) {
    if (dilated[i]) mask[i] = grooveValue;
  }
}

export function buildColourAwareKnockoutMaskAlphas(
  source: KnockoutMaskSource,
  options?: ColourKnockoutMaskOptions,
): Uint8ClampedArray | null {
  const whiteThreshold = options?.whiteThreshold ?? DEFAULT_KNOCKOUT_WHITE_THRESHOLD;
  const threshold = Math.min(255, Math.max(0, Math.round(whiteThreshold)));
  const usesAlpha = imageUsesAlphaChannel(source);
  const { width, height, data } = source;
  const { scaleW, scaleH } = analysisScale(width, height);
  const sampleIndices = sampleDownscaledIndices(width, height, scaleW, scaleH);
  const palette = buildPalette(data, sampleIndices, usesAlpha, threshold);
  if (palette.length <= 1 || palette.length >= 5) return null;

  const fullLabels = labelGrid(data, width, height, palette, usesAlpha, threshold);
  const smallLabels = downsampleLabels(fullLabels, width, height, scaleW, scaleH);
  const ground = detectGroundIndex(smallLabels, scaleW, scaleH, palette.length);
  const legacy = buildKnockoutMaskAlphasLegacy(source, whiteThreshold);
  const mask = new Uint8ClampedArray(legacy.length);

  if (ground >= 0) {
    for (let pixel = 0; pixel < fullLabels.length; pixel += 1) {
      const label = fullLabels[pixel];
      if (label < 0) {
        mask[pixel] = 0;
        continue;
      }
      if (label === ground) {
        mask[pixel] = legacy[pixel];
        continue;
      }
      mask[pixel] = 0;
    }
    applyGrooveAlongBoundaries(
      mask,
      fullLabels,
      width,
      height,
      (here, neighbour) => here !== ground && neighbour !== here,
      GROOVE_ALPHA,
    );
    return mask;
  }

  mask.set(legacy);
  applyGrooveAlongBoundaries(
    mask,
    fullLabels,
    width,
    height,
    (here, neighbour) => here >= 0 && neighbour >= 0 && here !== neighbour,
    GROOVE_ALPHA,
  );
  return mask;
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