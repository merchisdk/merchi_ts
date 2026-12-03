import type {
  DraftCanvasObject,
  DraftFieldBinding,
  DraftKnockoutOptions,
  KnockoutReliefMode,
} from './types';
import {
  applyDebossFromMask,
  applyEmbossFromMask,
  engravedMetricsForSize,
  engravedSurfaceForRelief,
  renderEngravedTextCanvas,
} from './engravedEffect';
import {
  buildKnockoutMaskAlphas,
  buildKnockoutMaskAlphasLegacy,
  DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
  imageUsesAlphaChannel,
  resolveKnockoutColourMode,
  type KnockoutMaskSource,
} from './imageKnockoutColour';
export {
  buildKnockoutMaskAlphas,
  buildKnockoutMaskAlphasLegacy,
  DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
  imageUsesAlphaChannel,
  resolveKnockoutColourMode,
};
export type { KnockoutMaskSource };
export { renderEngravedTextCanvas };

/** Engraved relief surface: same options path as {@link renderEngravedTextCanvas}. */
export function knockoutEngravedSurface(
  options: (DraftKnockoutOptions & { detailScale?: number }) | undefined,
  fill: string,
  relief: 'deboss' | 'emboss',
) {
  const colourMode = resolveKnockoutColourMode(options, relief);
  const insideColourHint = options?.insideColourHint
    ?? (relief === 'deboss' || colourMode === 'flat' ? fill : undefined);
  return engravedSurfaceForRelief({
    bandColour: options?.bandColour || fill || '#111111',
    insideColourHint,
    insideBlend: options?.insideBlend,
    darkenFactor: options?.darkenFactor,
    lightenFactor: options?.lightenFactor,
    preserveSourceColours: Boolean(options?.keepImageColours),
    rimWidth: options?.rimWidth,
    rimShadow: options?.rimShadow,
    rimHighlight: options?.rimHighlight,
    bevelStrength: options?.bevelStrength,
    detailScale: options?.detailScale,
  }, relief);
}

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

const RELIEF_NUMERIC_KEYS = [
  'bumpScale',
  'bumpBlur',
  'reliefDepth',
  'rimWidth',
  'rimShadow',
  'rimHighlight',
  'bevelStrength',
  'textureMaxEdge',
] as const;

/** Copy finite relief numbers from a knockout binding or knockoutDefaults. */
export function readKnockoutReliefNumbers(
  source?: Partial<DraftKnockoutOptions> | null,
): Partial<DraftKnockoutOptions> {
  const out: Partial<DraftKnockoutOptions> = {};
  if (!source) return out;
  for (const key of RELIEF_NUMERIC_KEYS) {
    const value = Number(source[key]);
    if (Number.isFinite(value)) out[key] = value;
  }
  return out;
}

export function renderKnockoutMaskCanvas(
  source: KnockoutMaskSource,
  options?: DraftKnockoutOptions,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const threshold = options?.whiteThreshold ?? DEFAULT_KNOCKOUT_WHITE_THRESHOLD;
  const relief = resolveKnockoutRelief(options);
  const colourMode = resolveKnockoutColourMode(options, relief);
  const maskAlphas = buildKnockoutMaskAlphas(source, threshold, {
    relief,
    colourMode,
    whiteThreshold: threshold,
    keepImageColours: options?.keepImageColours,
  });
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
  detailScale?: number,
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

  const relief = resolveKnockoutRelief(options);
  const output = document.createElement('canvas');
  output.width = sampleWidth;
  output.height = sampleHeight;
  const ctx = output.getContext('2d');
  if (!ctx) return null;
  if (relief !== 'flat' && options?.bandColour) {
    const metrics = engravedMetricsForSize(
      referenceSize ?? Math.max(sampleWidth, sampleHeight),
    );
    const surface = knockoutEngravedSurface(
      { ...options, detailScale },
      fill,
      relief === 'emboss' ? 'emboss' : 'deboss',
    );
    const colourSource = options?.keepImageColours
      ? source
      : options?.bandColourSource;
    if (relief === 'emboss') {
      applyEmbossFromMask(ctx, mask, sampleWidth, sampleHeight, surface, metrics, colourSource);
    } else {
      applyDebossFromMask(ctx, mask, sampleWidth, sampleHeight, surface, metrics, colourSource);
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
    | 'knockoutWhiteThreshold'
    | 'engravedDepth'
    | 'knockoutRelief'
    | 'knockoutColourMode'
    | 'merchiFieldId'
    | 'colourFieldId'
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
  const hasRelief = knockoutHasRelief({ relief, engravedDepth });
  const colourMode = obj.knockoutColourMode
    ?? fromBinding?.colourMode
    ?? defaults.colourMode
    ?? (hasRelief ? 'auto' : undefined);
  return {
    whiteThreshold: obj.knockoutWhiteThreshold
      ?? fromBinding?.whiteThreshold
      ?? defaults.whiteThreshold
      ?? DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
    engravedDepth: hasRelief ? true : engravedDepth,
    relief,
    colourMode,
    insideBlend: fromBinding?.insideBlend ?? defaults.insideBlend,
    darkenFactor: fromBinding?.darkenFactor ?? defaults.darkenFactor,
    lightenFactor: fromBinding?.lightenFactor ?? defaults.lightenFactor,
    keepImageColours: fromBinding?.keepImageColours ?? defaults.keepImageColours,
    ...readKnockoutReliefNumbers(defaults),
    ...readKnockoutReliefNumbers(fromBinding),
  };
}