import {
  engravedReliefForObject,
  knockoutOptionsForRender,
  movementLimitForObject,
  usesImageKnockout,
} from './draftTemplates';
import { patternCoverageForObject, patternPlacements } from './patternRepeat';
import { renderTextMaskCanvas } from './engravedEffect';
import {
  knockoutHasRelief,
  knockoutOptionsFromObject,
  readKnockoutReliefNumbers,
  renderKnockoutMaskCanvas,
} from './imageKnockout';
import type { DraftCanvasObject, DraftCanvasState, KnockoutReliefMode } from './types';
import type { PrintDrawContext, PrintFrame } from './printTexture';
import { printObjects } from './printTexture';

/** Neutral height in the 0–255 bump map (flat print surface). */
export const PRINT_RELIEF_BUMP_FLAT = 128;

/** Peak deboss/emboss deviation from flat. */
export const PRINT_RELIEF_BUMP_DEPTH = 84;

/** Bump strength that reads as a recess on a curved band. Flat products stay at {@link FLAT_BUMP_SCALE}. */
export const DEFAULT_RELIEF_BUMP_SCALE = 8;

/** Soft-ramp radius in bump-texture pixels. */
export const DEFAULT_RELIEF_BUMP_BLUR = 3.5;

/** 3D print texture long edge when the product uses engraved relief. */
export const DEFAULT_RELIEF_TEXTURE_MAX_EDGE = 2048;

/** Hard cap so a 4096 request cannot allocate a larger edge. */
export const MAX_RELIEF_TEXTURE_EDGE = 4096;

/** Long edge used for products that are not engraved. Matches the previous texture size. */
export const FLAT_PRINT_TEXTURE_MAX_EDGE = 1024;

/** Previous bumpScale. Flat bump maps ignore it; kept so non-relief materials do not change. */
export const FLAT_BUMP_SCALE = 0.028;

function clampNumber(value: number | undefined, fallback: number, min: number, max: number): number {
  const n = Number(value);
  const raw = Number.isFinite(n) ? n : fallback;
  return Math.min(max, Math.max(min, raw));
}

export function clampTextureMaxEdge(
  value: number | undefined,
  fallback = DEFAULT_RELIEF_TEXTURE_MAX_EDGE,
): number {
  return Math.round(clampNumber(value, fallback, 64, MAX_RELIEF_TEXTURE_EDGE));
}

function boxBlurFloat(
  src: Float32Array,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const r = Math.max(0, Math.round(radius));
  if (r < 1) return src;
  const tmp = new Float32Array(src.length);
  const dst = new Float32Array(src.length);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let count = 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width - 1, x + r);
      for (let xx = x0; xx <= x1; xx += 1) {
        sum += src[row + xx];
        count += 1;
      }
      tmp[row + x] = sum / count;
    }
  }
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      let sum = 0;
      let count = 0;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(height - 1, y + r);
      for (let yy = y0; yy <= y1; yy += 1) {
        sum += tmp[yy * width + x];
        count += 1;
      }
      dst[y * width + x] = sum / count;
    }
  }
  return dst;
}

function smoothstep01(value: number): number {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

/**
 * Write a soft-ramp height into an RGBA bump buffer the same size as `alphas`.
 * Interior plateaus keep full depth. The edge eases to flat across `blur` pixels.
 */
export function writeSoftReliefHeight(
  bump: Uint8ClampedArray,
  alphas: Float32Array,
  width: number,
  height: number,
  relief: KnockoutReliefMode,
  depth = PRINT_RELIEF_BUMP_DEPTH,
  blur = 0,
): void {
  if (relief === 'flat' || depth <= 0) return;
  const blurred = blur > 0.4
    ? boxBlurFloat(boxBlurFloat(alphas, width, height, blur), width, height, Math.max(1, blur * 0.45))
    : alphas;
  const sign = relief === 'emboss' ? 1 : -1;
  const flat = PRINT_RELIEF_BUMP_FLAT;
  for (let pixel = 0; pixel < blurred.length; pixel += 1) {
    const shaped = smoothstep01(blurred[pixel] / 255);
    if (shaped < 0.02) continue;
    const target = clampByte(flat + sign * depth * shaped);
    const offset = pixel * 4;
    const current = bump[offset];
    if (Math.abs(current - flat) > Math.abs(target - flat)) continue;
    bump[offset] = target;
    bump[offset + 1] = target;
    bump[offset + 2] = target;
    bump[offset + 3] = 255;
  }
}

export interface PrintReliefSettings {
  hasRelief: boolean;
  bumpScale: number;
  bumpBlur: number;
  reliefDepth: number;
  textureMaxEdge: number;
}

/** Resolve per-product bump and texture settings. Flat products report hasRelief false. */
export function resolvePrintReliefSettings(
  template?: any,
  state?: DraftCanvasState | null,
): PrintReliefSettings {
  const defaults = template?.customisationMap?.knockoutDefaults || {};
  const merged = readKnockoutReliefNumbers(defaults);
  const bindings = template?.customisationMap?.fieldBindings;
  if (Array.isArray(bindings)) {
    for (const binding of bindings) {
      if (!binding?.knockout) continue;
      Object.assign(merged, readKnockoutReliefNumbers(binding.knockout));
    }
  }
  let hasRelief = false;
  for (const obj of state?.objects || []) {
    if (obj.type !== 'text' && obj.type !== 'image') continue;
    if (knockoutHasRelief({
      engravedDepth: obj.engravedDepth,
      relief: obj.knockoutRelief,
    }) || knockoutHasRelief(knockoutOptionsFromObject(obj, template))) {
      hasRelief = true;
      break;
    }
  }
  return {
    hasRelief,
    bumpScale: clampNumber(merged.bumpScale, DEFAULT_RELIEF_BUMP_SCALE, 0, 32),
    bumpBlur: clampNumber(merged.bumpBlur, DEFAULT_RELIEF_BUMP_BLUR, 0, 48),
    reliefDepth: clampNumber(merged.reliefDepth, PRINT_RELIEF_BUMP_DEPTH, 0, 127),
    textureMaxEdge: clampTextureMaxEdge(merged.textureMaxEdge),
  };
}

function clampByte(value: number): number {
  return Math.min(255, Math.max(0, Math.round(value)));
}

export function compositeReliefIntoBumpData(
  bump: Uint8ClampedArray,
  maskAlphas: Uint8ClampedArray,
  relief: KnockoutReliefMode,
  depth = PRINT_RELIEF_BUMP_DEPTH,
): void {
  if (relief === 'flat') return;
  const flat = PRINT_RELIEF_BUMP_FLAT;
  const sign = relief === 'emboss' ? 1 : -1;
  for (let pixel = 0; pixel < maskAlphas.length; pixel += 1) {
    const alpha = maskAlphas[pixel] / 255;
    if (alpha < 0.02) continue;
    const target = clampByte(flat + sign * depth * alpha);
    const offset = pixel * 4;
    bump[offset] = target;
    bump[offset + 1] = target;
    bump[offset + 2] = target;
    bump[offset + 3] = 255;
  }
}

function maskAlphasFromCanvas(
  mask: HTMLCanvasElement,
  width: number,
  height: number,
): Uint8ClampedArray | null {
  const ctx = mask.getContext('2d');
  if (!ctx) return null;
  const data = ctx.getImageData(0, 0, width, height).data;
  const alphas = new Uint8ClampedArray(width * height);
  for (let pixel = 0, offset = 0; pixel < alphas.length; pixel += 1, offset += 4) {
    alphas[pixel] = data[offset + 3];
  }
  return alphas;
}

function reliefForObject(
  obj: DraftCanvasObject,
  template?: any,
): KnockoutReliefMode {
  const options = knockoutOptionsFromObject(obj, template);
  const engraved = knockoutHasRelief({
    engravedDepth: obj.engravedDepth ?? options.engravedDepth,
    relief: options.relief,
  });
  if (!engraved) return 'flat';
  return engravedReliefForObject(obj, template);
}

function reliefMaskForObject(
  obj: DraftCanvasObject,
  images: Map<string, unknown>,
  state: DraftCanvasState | null | undefined,
  template?: any,
): HTMLCanvasElement | null {
  const width = Math.max(1, Math.round(obj.width || 0));
  const height = Math.max(1, Math.round(obj.height || 0));
  if (obj.type === 'text') {
    return renderTextMaskCanvas({ ...obj, width, height });
  }
  if (obj.type === 'image' && obj.src && images.has(obj.src) && usesImageKnockout(obj)) {
    const source = images.get(obj.src) as CanvasImageSource;
    const scratch = document.createElement('canvas');
    scratch.width = width;
    scratch.height = height;
    const sampleCtx = scratch.getContext('2d');
    if (!sampleCtx) return null;
    sampleCtx.drawImage(source, 0, 0, width, height);
    const sampled = sampleCtx.getImageData(0, 0, width, height);
    const knockout = state
      ? knockoutOptionsForRender(state, obj, template)
      : knockoutOptionsFromObject(obj, template);
    return renderKnockoutMaskCanvas(
      { width, height, data: sampled.data },
      knockout,
    );
  }
  return null;
}

/**
 * Build a grayscale bump map from knockout masks on this print layer.
 * Deboss regions read darker (recessed); emboss regions read lighter (raised).
 */
export function drawPrintReliefBumpMap(
  ctx: PrintDrawContext,
  state: DraftCanvasState | null | undefined,
  area: PrintFrame,
  images: Map<string, unknown>,
  destWidth: number,
  destHeight: number,
  options?: { template?: any; bumpBlur?: number; reliefDepth?: number },
): void {
  ctx.fillStyle = `rgb(${PRINT_RELIEF_BUMP_FLAT}, ${PRINT_RELIEF_BUMP_FLAT}, ${PRINT_RELIEF_BUMP_FLAT})`;
  ctx.fillRect(0, 0, destWidth, destHeight);
  const layer = ctx.getImageData(0, 0, destWidth, destHeight);
  const scaleX = destWidth / Math.max(area.width, 1);
  const scaleY = destHeight / Math.max(area.height, 1);

  for (const obj of printObjects(state)) {
    const relief = reliefForObject(obj, options?.template);
    if (relief === 'flat') continue;
    const repeating = Boolean(obj.patternRepeat);
    const cellWidth = repeating
      ? Math.abs((obj.width || 0) * (Number(obj.scaleX) || 1))
      : (obj.width || 0);
    const cellHeight = repeating
      ? Math.abs((obj.height || 0) * (Number(obj.scaleY) || 1))
      : (obj.height || 0);
    const width = Math.max(1, Math.round(cellWidth * scaleX));
    const height = Math.max(1, Math.round(cellHeight * scaleY));
    const mask = reliefMaskForObject(obj, images, state, options?.template);
    if (!mask) continue;

    const scratch = document.createElement('canvas');
    scratch.width = width;
    scratch.height = height;
    const sctx = scratch.getContext('2d');
    if (!sctx) continue;
    sctx.drawImage(mask, 0, 0, width, height);
    const alphas = maskAlphasFromCanvas(scratch, width, height);
    if (!alphas) continue;

    const knockout = knockoutOptionsFromObject(obj, options?.template);
    const depth = clampNumber(
      knockout.reliefDepth,
      options?.reliefDepth ?? PRINT_RELIEF_BUMP_DEPTH,
      0,
      127,
    );
    const blur = clampNumber(knockout.bumpBlur, options?.bumpBlur ?? 0, 0, 48);
    const alphaField = new Float32Array(width * height);
    for (let pixel = 0; pixel < alphas.length; pixel += 1) alphaField[pixel] = alphas[pixel];
    const local = new Uint8ClampedArray(width * height * 4);
    local.fill(PRINT_RELIEF_BUMP_FLAT);
    writeSoftReliefHeight(local, alphaField, width, height, relief, depth, blur);

    const coverage = patternCoverageForObject(
      Number(state?.width) || area.width,
      Number(state?.height) || area.height,
      movementLimitForObject(options?.template, obj),
    );
    const places = repeating
      ? patternPlacements(obj, coverage)
      : [{ x: obj.x || 0, y: obj.y || 0 }];
    for (const place of places) {
      const originX = Math.round(((place.x || 0) - area.x) * scaleX);
      const originY = Math.round(((place.y || 0) - area.y) * scaleY);
      for (let y = 0; y < height; y += 1) {
        const destY = originY + y;
        if (destY < 0 || destY >= destHeight) continue;
        for (let x = 0; x < width; x += 1) {
          const destX = originX + x;
          if (destX < 0 || destX >= destWidth) continue;
          const value = local[(y * width + x) * 4];
          if (value === PRINT_RELIEF_BUMP_FLAT) continue;
          const offset = (destY * destWidth + destX) * 4;
          layer.data[offset] = value;
          layer.data[offset + 1] = value;
          layer.data[offset + 2] = value;
          layer.data[offset + 3] = 255;
        }
      }
    }
  }
  ctx.putImageData(layer, 0, 0);
}