import {
  engravedReliefForObject,
  knockoutOptionsForRender,
  usesImageKnockout,
} from './draftTemplates';
import { renderTextMaskCanvas } from './engravedEffect';
import {
  knockoutHasRelief,
  knockoutOptionsFromObject,
  renderKnockoutMaskCanvas,
} from './imageKnockout';
import type { DraftCanvasObject, DraftCanvasState, KnockoutReliefMode } from './types';
import type { PrintDrawContext, PrintFrame } from './printTexture';
import { printObjects } from './printTexture';

/** Neutral height in the 0–255 bump map (flat print surface). */
export const PRINT_RELIEF_BUMP_FLAT = 128;

/** Peak deboss/emboss deviation from flat. */
export const PRINT_RELIEF_BUMP_DEPTH = 84;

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
  options?: { template?: any },
): void {
  ctx.fillStyle = `rgb(${PRINT_RELIEF_BUMP_FLAT}, ${PRINT_RELIEF_BUMP_FLAT}, ${PRINT_RELIEF_BUMP_FLAT})`;
  ctx.fillRect(0, 0, destWidth, destHeight);
  const layer = ctx.getImageData(0, 0, destWidth, destHeight);
  const scaleX = destWidth / Math.max(area.width, 1);
  const scaleY = destHeight / Math.max(area.height, 1);

  for (const obj of printObjects(state)) {
    const relief = reliefForObject(obj, options?.template);
    if (relief === 'flat') continue;
    const width = Math.max(1, Math.round((obj.width || 0) * scaleX));
    const height = Math.max(1, Math.round((obj.height || 0) * scaleY));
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

    const originX = Math.round(((obj.x || 0) - area.x) * scaleX);
    const originY = Math.round(((obj.y || 0) - area.y) * scaleY);
    for (let y = 0; y < height; y += 1) {
      const destY = originY + y;
      if (destY < 0 || destY >= destHeight) continue;
      for (let x = 0; x < width; x += 1) {
        const destX = originX + x;
        if (destX < 0 || destX >= destWidth) continue;
        const alpha = alphas[y * width + x] / 255;
        if (alpha < 0.02) continue;
        const sign = relief === 'emboss' ? 1 : -1;
        const target = clampByte(PRINT_RELIEF_BUMP_FLAT + sign * PRINT_RELIEF_BUMP_DEPTH * alpha);
        const offset = (destY * destWidth + destX) * 4;
        layer.data[offset] = target;
        layer.data[offset + 1] = target;
        layer.data[offset + 2] = target;
        layer.data[offset + 3] = 255;
      }
    }
  }
  ctx.putImageData(layer, 0, 0);
}