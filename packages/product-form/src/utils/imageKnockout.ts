import type {
  DraftCanvasObject,
  DraftFieldBinding,
  DraftKnockoutOptions,
  KnockoutReliefMode,
} from './types';
import {
  applyDebossFromMask,
  applyEmbossFromMask,
  embossSurfaceOptions,
  engravedMetricsForSize,
  renderEngravedTextCanvas,
} from './engravedEffect';
export { renderEngravedTextCanvas };

/**
 * Resolve flat vs deboss vs emboss from knockout flags.
 * engravedDepth:true with no relief => deboss; relief set => depth on.
 */
export function resolveKnockoutRelief(
  knockout?: Pick<DraftKnockoutOptions, 'engravedDepth' | 'relief'> | null,
): KnockoutReliefMode {
  if (knockout?.relief === 'emboss' || knockout?.relief === 'deboss') {
    return knockout.relief;
  }
  if (knockout?.engravedDepth) {
    return 'deboss';
  }
  return 'flat';
}

export function knockoutHasRelief(
  knockout?: Pick<DraftKnockoutOptions, 'engravedDepth' | 'relief'> | null,
): boolean {
  return resolveKnockoutRelief(knockout) !== 'flat';
}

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

/**
 * Build per-pixel mask alphas (0-255) from uploaded artwork.
 * Opaque regions become the engraved fill. Near-white pixels can be treated as transparent.
 */
export function buildKnockoutMaskAlphas(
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

export function renderKnockoutMaskCanvas(
  source: KnockoutMaskSource,
  options?: DraftKnockoutOptions,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const threshold = options?.whiteThreshold ?? DEFAULT_KNOCKOUT_WHITE_THRESHOLD;
  const maskAlphas = buildKnockoutMaskAlphas(source, threshold);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, source.width);
  canvas.height = Math.max(1, source.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const image = ctx.createImageData(source.width, source.height);
  for (let pixel = 0, offset = 0; pixel < maskAlphas.length; pixel += 1, offset += 4) {
    const alpha = maskAlphas[pixel];
    image.data[offset] = 255;
    image.data[offset + 1] = 255;
    image.data[offset + 2] = 255;
    image.data[offset + 3] = alpha;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export function renderKnockoutCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
  fill: string,
  options?: DraftKnockoutOptions,
  referenceSize?: number,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const sampleWidth = Math.max(1, Math.round(width));
  const sampleHeight = Math.max(1, Math.round(height));
  const scratch = document.createElement('canvas');
  scratch.width = sampleWidth;
  scratch.height = sampleHeight;
  const sampleCtx = scratch.getContext('2d');
  if (!sampleCtx) return null;
  sampleCtx.drawImage(source, 0, 0, sampleWidth, sampleHeight);
  const sampled = sampleCtx.getImageData(0, 0, sampleWidth, sampleHeight);
  const mask = renderKnockoutMaskCanvas(
    { width: sampleWidth, height: sampleHeight, data: sampled.data },
    options,
  );
  if (!mask) return null;

  const output = document.createElement('canvas');
  output.width = sampleWidth;
  output.height = sampleHeight;
  const ctx = output.getContext('2d');
  if (!ctx) return null;
  const relief = resolveKnockoutRelief(options);
  const bandOpts = {
    bandColour: options?.bandColour || '',
    insideColourHint: options?.insideColourHint ?? (fill || undefined),
    insideBlend: options?.insideBlend,
    darkenFactor: options?.darkenFactor,
  };
  if (relief !== 'flat' && options?.bandColour) {
    const metrics = engravedMetricsForSize(
      referenceSize ?? Math.max(sampleWidth, sampleHeight),
    );
    if (relief === 'emboss') {
      applyEmbossFromMask(ctx, mask, sampleWidth, sampleHeight, embossSurfaceOptions(bandOpts), metrics);
    } else {
      applyDebossFromMask(ctx, mask, sampleWidth, sampleHeight, bandOpts, metrics);
    }
  } else if (relief !== 'flat') {
    ctx.fillStyle = fill || '#111111';
    ctx.fillRect(0, 0, sampleWidth, sampleHeight);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0, sampleWidth, sampleHeight);
    ctx.globalCompositeOperation = 'source-over';
  } else {
    ctx.fillStyle = fill || '#111111';
    ctx.fillRect(0, 0, sampleWidth, sampleHeight);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0, sampleWidth, sampleHeight);
    ctx.globalCompositeOperation = 'source-over';
  }
  return output;
}

function templateFieldBindings(template: any): DraftFieldBinding[] {
  const raw = template?.customisationMap?.fieldBindings;
  if (!Array.isArray(raw)) return [];
  return raw.filter((item) => item && item.fieldId != null);
}

export function knockoutBindingForFields(
  template: any,
  colourFieldId?: number,
  targetFieldId?: number,
): DraftFieldBinding | undefined {
  const bindings = templateFieldBindings(template).filter((item) => item.knockout);
  if (targetFieldId != null) {
    const forward = bindings.find((item) => (
      Number(item.targetFieldId) === Number(targetFieldId)
      && (colourFieldId == null || Number(item.fieldId) === Number(colourFieldId))
    ));
    if (forward) return forward;
    const uploadSide = bindings.find((item) => (
      item.role === 'image_fill'
      && Number(item.fieldId) === Number(targetFieldId)
      && (colourFieldId == null || Number(item.targetFieldId) === Number(colourFieldId))
    ));
    if (uploadSide) return uploadSide;
    const textFill = bindings.find((item) => (
      item.role === 'text_fill'
      && Number(item.targetFieldId) === Number(targetFieldId)
      && (colourFieldId == null || Number(item.fieldId) === Number(colourFieldId))
    ));
    if (textFill) return textFill;
  }
  if (colourFieldId != null) {
    return bindings.find((item) => Number(item.fieldId) === Number(colourFieldId));
  }
  return undefined;
}

export function knockoutOptionsFromObject(
  obj: Pick<
    DraftCanvasObject,
    'knockoutWhiteThreshold' | 'engravedDepth' | 'knockoutRelief' | 'merchiFieldId' | 'colourFieldId'
  >,
  template?: any,
): DraftKnockoutOptions {
  const defaults = template?.customisationMap?.knockoutDefaults || {};
  const fromBinding = template
    ? knockoutBindingForFields(template, obj.colourFieldId, obj.merchiFieldId)?.knockout
    : undefined;
  const relief = obj.knockoutRelief
    ?? fromBinding?.relief
    ?? defaults.relief;
  const engravedDepth = obj.engravedDepth
    ?? fromBinding?.engravedDepth
    ?? defaults.engravedDepth
    ?? false;
  return {
    whiteThreshold: obj.knockoutWhiteThreshold
      ?? fromBinding?.whiteThreshold
      ?? defaults.whiteThreshold
      ?? DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
    engravedDepth: knockoutHasRelief({ relief, engravedDepth }) ? true : engravedDepth,
    relief,
  };
}