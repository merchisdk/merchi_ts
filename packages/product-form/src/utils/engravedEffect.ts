import type { DraftCanvasObject } from './types';
import { cssFontFamily } from './draftFonts';

export interface EngravedMetrics {
  blur: number;
  shadowOffset: number;
  highlightOffset: number;
  shadowOpacity: number;
  highlightOpacity: number;
}

export interface DebossOptions {
  bandColour: string;
  /** Bound Inside colour blended into the recess on dual-layer bands. */
  insideColourHint?: string;
  insideBlend?: number;
  /** Multiplier on band RGB, e.g. 0.82 for ~18% darker. */
  darkenFactor?: number;
  /** Multiplier on band RGB for emboss, e.g. 1.1 for ~10% lighter. */
  lightenFactor?: number;
}

export type EngravedBandOptions = DebossOptions & {
  /** Per-pixel band colours cropped to the artwork (segmented / swirl body fill). */
  colourSource?: CanvasImageSource;
};

const DEBOSS_SUPERSAMPLE = 3;

/** Share of the distinct fill colour in the deboss recess when it differs from the band. */
export const DEFAULT_DEBOSS_INSIDE_BLEND = 0.88;

export function isBlankDraftText(text?: string | null): boolean {
  return String(text ?? '').trim().length === 0;
}

export function draftTextForRender(text?: string | null): string {
  return isBlankDraftText(text) ? '' : String(text);
}

/** Scale recessed detail from band height (600px reference). */
export function engravedMetricsForSize(referenceSize: number): EngravedMetrics {
  const ref = Math.max(24, referenceSize);
  const band = ref / 600;
  return {
    blur: Math.max(2.5, 8 * band),
    shadowOffset: Math.max(2, 5 * band),
    highlightOffset: Math.max(1.5, 3.5 * band),
    shadowOpacity: 0.7,
    highlightOpacity: 0.4,
  };
}

export function bandLuminance(fill: string): number {
  const rgb = parseCssHexColour(fill);
  if (!rgb) return 0.5;
  return (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
}

interface BandDebossShading {
  shadowShade: number;
  shadowBlurScale: number;
  shadowOpacityScale: number;
  shadowOffsetScale: number;
  highlightLift: number;
  highlightOpacityScale: number;
  shadowBlendToRecess: number;
}

/** Stronger inner shadow on light bands; soft wide falloff on saturated/dark bands. */
export function debossShadingForBand(lum: number): BandDebossShading {
  if (lum >= 0.82) {
    return {
      shadowShade: -0.32,
      shadowBlurScale: 1.1,
      shadowOpacityScale: 1.1,
      shadowOffsetScale: 1,
      highlightLift: 0.12,
      highlightOpacityScale: 1.15,
      shadowBlendToRecess: 0,
    };
  }
  const t = Math.min(1, Math.max(0, (0.82 - lum) / 0.62));
  return {
    shadowShade: -0.32 + t * 0.22,
    shadowBlurScale: 1.08 + t * 1.05,
    shadowOpacityScale: 0.36 + (1 - t) * 0.38,
    shadowOffsetScale: 1 - t * 0.28,
    highlightLift: 0.09,
    highlightOpacityScale: 0.68,
    shadowBlendToRecess: t * 0.58,
  };
}

/**
 * Supersample and lightly blur mask alphas so curved deboss edges anti-alias cleanly.
 */
export function prepareDebossMask(
  mask: CanvasImageSource,
  width: number,
  height: number,
  supersample = DEBOSS_SUPERSAMPLE,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const ss = Math.max(1, Math.round(supersample));
  const hiW = Math.max(1, width * ss);
  const hiH = Math.max(1, height * ss);
  const hi = document.createElement('canvas');
  hi.width = hiW;
  hi.height = hiH;
  const hiCtx = hi.getContext('2d');
  if (!hiCtx) return null;
  hiCtx.imageSmoothingEnabled = true;
  hiCtx.imageSmoothingQuality = 'high';
  hiCtx.drawImage(mask, 0, 0, hiW, hiH);

  if (ss > 1) {
    const softened = document.createElement('canvas');
    softened.width = hiW;
    softened.height = hiH;
    const softCtx = softened.getContext('2d');
    if (softCtx) {
      softCtx.filter = `blur(${0.55 * ss}px)`;
      softCtx.drawImage(hi, 0, 0);
      softCtx.filter = 'none';
      hiCtx.clearRect(0, 0, hiW, hiH);
      hiCtx.drawImage(softened, 0, 0);
    }
  }

  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const outCtx = out.getContext('2d');
  if (!outCtx) return null;
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(hi, 0, 0, width, height);
  return out;
}

function clampByte(value: number): number {
  return Math.min(255, Math.max(0, Math.round(value)));
}

export function parseCssHexColour(fill: string): { r: number; g: number; b: number } | null {
  const match = String(fill || '').trim().match(/^#([0-9a-f]{6})$/i);
  if (!match) return null;
  const hex = match[1];
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
  };
}

function rgbToHex(rgb: { r: number; g: number; b: number }): string {
  return `#${[rgb.r, rgb.g, rgb.b].map((c) => clampByte(c).toString(16).padStart(2, '0')).join('')}`;
}

export function shadeCssColour(fill: string, amount: number): string {
  const rgb = parseCssHexColour(fill);
  if (!rgb) return fill || '#111111';
  const factor = 1 + amount;
  return rgbToHex({
    r: rgb.r * factor,
    g: rgb.g * factor,
    b: rgb.b * factor,
  });
}

export function blendCssColours(base: string, tint: string, amount: number): string {
  const a = parseCssHexColour(base);
  const b = parseCssHexColour(tint);
  if (!a || !b) return base;
  const t = Math.min(1, Math.max(0, amount));
  return rgbToHex({
    r: a.r * (1 - t) + b.r * t,
    g: a.g * (1 - t) + b.g * t,
    b: a.b * (1 - t) + b.b * t,
  });
}

/** Shared band surface options for engraved text and knockout relief (deboss or emboss). */
export function engravedSurfaceForRelief(
  band: DebossOptions,
  relief: 'deboss' | 'emboss',
): DebossOptions {
  const base: DebossOptions = {
    bandColour: band.bandColour,
    insideColourHint: band.insideColourHint,
    insideBlend: band.insideBlend,
    darkenFactor: band.darkenFactor,
    lightenFactor: band.lightenFactor,
  };
  return relief === 'emboss' ? embossSurfaceOptions(base) : base;
}

export function recessColour({
  bandColour,
  insideColourHint,
  insideBlend,
  darkenFactor,
}: DebossOptions): string {
  const bandDarken = darkenFactor ?? 0.82;
  const darkBand = shadeCssColour(bandColour, bandDarken - 1);
  if (!insideColourHint) return darkBand;
  const hint = insideColourHint.toLowerCase();
  const band = bandColour.toLowerCase();
  if (hint === band) return darkBand;
  const hintDarken = darkenFactor ?? 1;
  const darkHint = shadeCssColour(insideColourHint, hintDarken - 1);
  const blend = insideBlend ?? DEFAULT_DEBOSS_INSIDE_BLEND;
  return blendCssColours(darkBand, darkHint, blend);
}

export function pixelLuminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/** Thin edge strip: the shape minus itself moved by (dx, dy), so only one rim is tinted. */
export function edgeStrip(
  mask: CanvasImageSource,
  width: number,
  height: number,
  dx: number,
  dy: number,
  colour: string,
  blur = 0,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const overlay = document.createElement('canvas');
  overlay.width = width;
  overlay.height = height;
  const ctx = overlay.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = colour;
  if (blur > 0) ctx.filter = `blur(${blur}px)`;
  ctx.fillRect(0, 0, width, height);
  ctx.filter = 'none';
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, 0, 0, width, height);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(mask, dx, dy, width, height);
  ctx.globalCompositeOperation = 'source-over';
  return overlay;
}

function innerOverlay(
  mask: CanvasImageSource,
  width: number,
  height: number,
  offsetX: number,
  offsetY: number,
  blur: number,
  colour: string,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const overlay = document.createElement('canvas');
  overlay.width = width;
  overlay.height = height;
  const ctx = overlay.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = colour;
  if (blur > 0) ctx.filter = `blur(${blur}px)`;
  ctx.fillRect(0, 0, width, height);
  ctx.filter = 'none';
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, offsetX, offsetY, width, height);
  ctx.globalCompositeOperation = 'source-over';
  return overlay;
}

function darkestRecessFloorLum(recessRgb: { r: number; g: number; b: number }): number {
  return pixelLuminance(recessRgb.r, recessRgb.g, recessRgb.b) * 0.82;
}

const DEBOSS_FACE_RESTORE_ALPHA = 232;

/** Pixels inside the knockout mask that keep rim shading (mask alpha below face restore). */
export function countDebossRimPixels(mask: ImageData): number {
  const data = mask.data;
  let count = 0;
  for (let offset = 3; offset < data.length; offset += 4) {
    const alpha = data[offset];
    if (alpha >= 8 && alpha < DEBOSS_FACE_RESTORE_ALPHA) count += 1;
  }
  return count;
}

/** Inset rim width in px at the 600px band reference (scaled per render size). */
export function debossInsetRimWidthPx(referenceSize: number): number {
  const ref = Math.max(24, referenceSize);
  return Math.max(1.5, (3 * ref) / 600);
}

function scaleRgbChannels(data: Uint8ClampedArray, factor: number): void {
  for (let offset = 0; offset < data.length; offset += 4) {
    if (data[offset + 3] < 4) continue;
    data[offset] = clampByte(data[offset] * factor);
    data[offset + 1] = clampByte(data[offset + 1] * factor);
    data[offset + 2] = clampByte(data[offset + 2] * factor);
  }
}

/** Rim passes can zero work alpha via multiply; restore opaque alpha from the knockout mask. */
function repairDebossWorkAlpha(
  wctx: CanvasRenderingContext2D,
  mask: CanvasImageSource,
  width: number,
  height: number,
): void {
  const maskCanvas = mask as HTMLCanvasElement;
  const maskCtx = maskCanvas.getContext?.('2d');
  if (!maskCtx) return;
  const maskData = maskCtx.getImageData(0, 0, width, height).data;
  const workData = wctx.getImageData(0, 0, width, height);
  for (let offset = 0, pixel = 0; pixel < width * height; pixel += 1, offset += 4) {
    const maskAlpha = maskData[offset + 3];
    if (maskAlpha < 4) continue;
    const workAlpha = workData.data[offset + 3];
    if (workAlpha >= maskAlpha - 2) continue;
    workData.data[offset + 3] = maskAlpha;
  }
  wctx.putImageData(workData, 0, 0);
}

/** Keep recessed face pixels before edge shading; rims keep multiply/highlight. */
function restoreDebossFaceInterior(
  wctx: CanvasRenderingContext2D,
  faceSnapshot: ImageData,
  mask: CanvasImageSource,
  width: number,
  height: number,
): void {
  const maskCanvas = mask as HTMLCanvasElement;
  const maskCtx = maskCanvas.getContext?.('2d');
  if (!maskCtx) return;
  const maskData = maskCtx.getImageData(0, 0, width, height).data;
  const workData = wctx.getImageData(0, 0, width, height);
  for (let offset = 0, pixel = 0; pixel < width * height; pixel += 1, offset += 4) {
    const alpha = maskData[offset + 3];
    if (alpha < DEBOSS_FACE_RESTORE_ALPHA) continue;
    workData.data[offset] = faceSnapshot.data[offset];
    workData.data[offset + 1] = faceSnapshot.data[offset + 1];
    workData.data[offset + 2] = faceSnapshot.data[offset + 2];
    workData.data[offset + 3] = faceSnapshot.data[offset + 3];
  }
  wctx.putImageData(workData, 0, 0);
}

/**
 * Write straight-alpha deboss layer: interior rgb from work buffer, alpha from mask.
 * Clamp so edge pixels never read darker than the recess floor when composited on the band.
 */
function exportDebossLayer(
  ctx: CanvasRenderingContext2D,
  workCtx: CanvasRenderingContext2D,
  mask: CanvasImageSource,
  width: number,
  height: number,
  bandRgb: { r: number; g: number; b: number },
  recessRgb: { r: number; g: number; b: number },
): void {
  const maskCanvas = mask as HTMLCanvasElement;
  const maskCtx = maskCanvas.getContext?.('2d');
  if (!maskCtx) return;
  const maskData = maskCtx.getImageData(0, 0, width, height).data;
  const workData = workCtx.getImageData(0, 0, width, height);
  const floorLum = darkestRecessFloorLum(recessRgb);
  const bandLum = pixelLuminance(bandRgb.r, bandRgb.g, bandRgb.b);
  ctx.clearRect(0, 0, width, height);
  const out = ctx.createImageData(width, height);
  for (let offset = 0, pixel = 0; pixel < width * height; pixel += 1, offset += 4) {
    const alpha = maskData[offset + 3];
    const t = alpha / 255;
    if (t < 0.008 || workData.data[offset + 3] < 4) {
      continue;
    }
    let r = workData.data[offset];
    let g = workData.data[offset + 1];
    let b = workData.data[offset + 2];
    let lum = pixelLuminance(r, g, b);
    const compMinLum = floorLum * t + bandLum * (1 - t);
    const minLum = Math.min(floorLum - 6, compMinLum);
    if (lum < minLum && lum > 0) {
      const scale = minLum / lum;
      r = Math.min(255, Math.round(r * scale));
      g = Math.min(255, Math.round(g * scale));
      b = Math.min(255, Math.round(b * scale));
    }
    out.data[offset] = r;
    out.data[offset + 1] = g;
    out.data[offset + 2] = b;
    out.data[offset + 3] = Math.round(255 * Math.min(1, t));
  }
  ctx.putImageData(out, 0, 0);
}

/**
 * Recess into the band surface (light from top-left).
 * Inner shadow on top/left inside edges; thin highlight on bottom/right inside edges.
 */
export function applyDebossFromMask(
  ctx: CanvasRenderingContext2D,
  mask: CanvasImageSource,
  width: number,
  height: number,
  deboss: DebossOptions,
  metrics: EngravedMetrics,
  colourSource?: CanvasImageSource,
): void {
  const smoothMask = prepareDebossMask(mask, width, height) || mask;
  const lum = bandLuminance(deboss.bandColour);
  const shade = debossShadingForBand(lum);
  const recess = recessColour(deboss);
  const recessRgb = parseCssHexColour(recess) || { r: 40, g: 40, b: 40 };
  const bandRgb = parseCssHexColour(deboss.bandColour) || recessRgb;

  const work = typeof document !== 'undefined'
    ? document.createElement('canvas')
    : null;
  if (!work) return;
  work.width = width;
  work.height = height;
  const wctx = work.getContext('2d');
  if (!wctx) return;

  // Band-colour substrate so multiply/shadow never composites against transparent black.
  wctx.fillStyle = deboss.bandColour;
  wctx.fillRect(0, 0, width, height);
  if (colourSource) {
    wctx.drawImage(colourSource, 0, 0, width, height);
    wctx.globalCompositeOperation = 'destination-in';
    wctx.drawImage(smoothMask, 0, 0, width, height);
    wctx.globalCompositeOperation = 'source-over';
    const bandDarken = deboss.darkenFactor ?? 0.82;
    const bandPixels = wctx.getImageData(0, 0, width, height);
    scaleRgbChannels(bandPixels.data, bandDarken);
    wctx.putImageData(bandPixels, 0, 0);
  } else {
    wctx.fillStyle = recess;
    wctx.fillRect(0, 0, width, height);
    wctx.globalCompositeOperation = 'destination-in';
    wctx.drawImage(smoothMask, 0, 0, width, height);
    wctx.globalCompositeOperation = 'source-over';
  }

  const faceSnapshot = wctx.getImageData(0, 0, width, height);

  const rimW = debossInsetRimWidthPx(Math.max(width, height));
  const rimBlur = Math.max(0.6, metrics.blur * 0.22);
  const darken = deboss.darkenFactor ?? 0.82;
  const lighten = deboss.lightenFactor ?? 1.1;
  const rimShadow = shadeCssColour(deboss.bandColour, darken - 1);
  const rimHighlight = shadeCssColour(deboss.bandColour, lighten - 1);

  const paintRim = (
    dx: number,
    dy: number,
    fill: string,
    composite: GlobalCompositeOperation,
    alpha: number,
  ) => {
    const strip = edgeStrip(smoothMask, width, height, dx, dy, fill, rimBlur);
    if (!strip) return;
    wctx.save();
    wctx.globalCompositeOperation = composite;
    wctx.globalAlpha = alpha;
    wctx.drawImage(strip, 0, 0, width, height);
    wctx.restore();
  };

  const rimShadowAlpha = metrics.shadowOpacity * shade.shadowOpacityScale;
  const rimHighlightAlpha = metrics.highlightOpacity * shade.highlightOpacityScale;
  paintRim(rimW, 0, rimShadow, 'multiply', rimShadowAlpha);
  paintRim(0, rimW, rimShadow, 'multiply', rimShadowAlpha);
  paintRim(-rimW, 0, rimHighlight, 'source-atop', rimHighlightAlpha);
  paintRim(0, -rimW, rimHighlight, 'source-atop', rimHighlightAlpha);

  const coverageMask = mask;
  restoreDebossFaceInterior(wctx, faceSnapshot, coverageMask, width, height);

  wctx.globalAlpha = 1;
  wctx.globalCompositeOperation = 'destination-in';
  wctx.drawImage(smoothMask, 0, 0, width, height);
  wctx.globalCompositeOperation = 'source-over';

  repairDebossWorkAlpha(wctx, coverageMask, width, height);

  exportDebossLayer(ctx, wctx, coverageMask, width, height, bandRgb, recessRgb);
}

/** Fixed 1× emboss lighting (CSS-like text-shadow stack). */
export const EMBOSS_LIGHTING_PX = {
  dropShadowOffset: 2,
  dropShadowBlur: 2,
  dropShadowAlphaDark: 0.45,
  dropShadowAlphaLight: 0.3,
  highlightShift: -1,
  highlightBlur: 1.2,
  highlightRgba: 'rgba(255,255,255,0.35)',
  innerShadeShift: 1,
  innerShadeBlur: 1.2,
  innerShadeRgbaDark: 'rgba(0,0,0,0.12)',
  innerShadeRgbaLight: 'rgba(0,0,0,0.08)',
} as const;

export interface EmbossShading {
  lightBand: boolean;
  dropShadowAlpha: number;
}

export function embossShadingForBand(lum: number): EmbossShading {
  const lightBand = lum >= 0.82;
  return {
    lightBand,
    dropShadowAlpha: lightBand
      ? EMBOSS_LIGHTING_PX.dropShadowAlphaLight
      : EMBOSS_LIGHTING_PX.dropShadowAlphaDark,
  };
}

export function embossFillDiffersFromBand(bandColour: string, fill?: string): boolean {
  if (!fill) return false;
  return fill.toLowerCase() !== bandColour.toLowerCase();
}

/**
 * Emboss face colour: an explicit fill that differs from the band is used as-is;
 * otherwise the face is a slightly lifted band tint (see {@link embossFaceColour}).
 */
export function resolveEmbossFaceColour(surface: DebossOptions): string {
  const { bandColour, insideColourHint } = surface;
  if (embossFillDiffersFromBand(bandColour, insideColourHint)) {
    return insideColourHint!;
  }
  return embossFaceColour(bandColour);
}

/** Emboss keeps insideBlend off; preserve a distinct fill hint for the raised face. */
export function embossSurfaceOptions(surface: DebossOptions): DebossOptions {
  const insideColourHint = embossFillDiffersFromBand(
    surface.bandColour,
    surface.insideColourHint,
  )
    ? surface.insideColourHint
    : undefined;
  return {
    ...surface,
    insideColourHint,
    insideBlend: 0,
  };
}

/** Opaque embossed face: band hue, slightly lighter and still saturated (#cc0000 → ~#d61414). */
export function embossFaceColour(bandColour: string): string {
  const rgb = parseCssHexColour(bandColour);
  if (!rgb) return bandColour;
  if (bandLuminance(bandColour) >= 0.82) return '#ffffff';
  const saturatedRed = rgb.r > 180 && rgb.g < 60 && rgb.b < 60;
  if (saturatedRed) {
    return rgbToHex({
      r: clampByte(Math.round(rgb.r * 1.04 + 11)),
      g: clampByte(rgb.g + 20),
      b: clampByte(rgb.b + 20),
    });
  }
  return rgbToHex({
    r: clampByte(Math.round(rgb.r * 1.06 + (255 - rgb.r) * 0.06)),
    g: clampByte(Math.round(rgb.g * 1.06 + (255 - rgb.g) * 0.06)),
    b: clampByte(Math.round(rgb.b * 1.06 + (255 - rgb.b) * 0.06)),
  });
}

export function raisedColour(surface: DebossOptions): string {
  return resolveEmbossFaceColour(surface);
}

function dropShadowBeyondMask(
  mask: CanvasImageSource,
  width: number,
  height: number,
  offsetX: number,
  offsetY: number,
  blur: number,
  fillStyle: string,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const layer = document.createElement('canvas');
  layer.width = width;
  layer.height = height;
  const ctx = layer.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = fillStyle;
  if (blur > 0) ctx.filter = `blur(${blur}px)`;
  ctx.fillRect(0, 0, width, height);
  ctx.filter = 'none';
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, offsetX, offsetY, width, height);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(mask, 0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';
  return layer;
}

/** Inner edge band: original shape minus the same shape shifted from the lit edge. */
function innerEmbossRim(
  mask: CanvasImageSource,
  width: number,
  height: number,
  shiftX: number,
  shiftY: number,
  blur: number,
  fillStyle: string,
): HTMLCanvasElement | null {
  const rim = innerOverlay(mask, width, height, 0, 0, blur, fillStyle);
  if (!rim) return null;
  const ctx = rim.getContext('2d');
  if (!ctx) return null;
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(mask, -shiftX * 2, -shiftY * 2, width, height);
  ctx.globalCompositeOperation = 'source-over';
  return rim;
}

/**
 * Raised relief: band substrate → drop shadow on band → opaque face → edge rims.
 * No full-face multiply/screen; output is straight opaque alpha inside the mask.
 */
export function applyEmbossFromMask(
  ctx: CanvasRenderingContext2D,
  mask: CanvasImageSource,
  width: number,
  height: number,
  emboss: DebossOptions,
  _metrics: EngravedMetrics,
  colourSource?: CanvasImageSource,
): void {
  const surface = embossSurfaceOptions(emboss);
  const bandColour = surface.bandColour;
  const smoothMask = prepareDebossMask(mask, width, height) || mask;
  const shade = embossShadingForBand(bandLuminance(bandColour));
  const faceFill = resolveEmbossFaceColour(surface);
  const bandRgb = parseCssHexColour(bandColour) || { r: 255, g: 255, b: 255 };
  const px = EMBOSS_LIGHTING_PX;

  if (typeof document === 'undefined') return;
  const work = document.createElement('canvas');
  work.width = width;
  work.height = height;
  const wctx = work.getContext('2d');
  if (!wctx) return;

  wctx.fillStyle = bandColour;
  wctx.fillRect(0, 0, width, height);

  const shadow = dropShadowBeyondMask(
    smoothMask,
    width,
    height,
    px.dropShadowOffset,
    px.dropShadowOffset,
    px.dropShadowBlur,
    `rgba(0,0,0,${shade.dropShadowAlpha})`,
  );
  if (shadow) {
    wctx.drawImage(shadow, 0, 0, width, height);
  }

  const faceLayer = document.createElement('canvas');
  faceLayer.width = width;
  faceLayer.height = height;
  const fctx = faceLayer.getContext('2d');
  if (!fctx) return;

  if (colourSource) {
    fctx.drawImage(colourSource, 0, 0, width, height);
    fctx.globalCompositeOperation = 'destination-in';
    fctx.drawImage(smoothMask, 0, 0, width, height);
    fctx.globalCompositeOperation = 'source-over';
  } else {
    fctx.fillStyle = faceFill;
    fctx.fillRect(0, 0, width, height);
    fctx.globalCompositeOperation = 'destination-in';
    fctx.drawImage(smoothMask, 0, 0, width, height);
    fctx.globalCompositeOperation = 'source-over';
  }

  if (shade.lightBand) {
    const innerShade = innerEmbossRim(
      smoothMask,
      width,
      height,
      px.innerShadeShift,
      px.innerShadeShift,
      px.innerShadeBlur,
      px.innerShadeRgbaLight,
    );
    if (innerShade) fctx.drawImage(innerShade, 0, 0, width, height);
  } else {
    const highlight = innerEmbossRim(
      smoothMask,
      width,
      height,
      px.highlightShift,
      px.highlightShift,
      px.highlightBlur,
      px.highlightRgba,
    );
    if (highlight) fctx.drawImage(highlight, 0, 0, width, height);
    const innerShade = innerEmbossRim(
      smoothMask,
      width,
      height,
      px.innerShadeShift,
      px.innerShadeShift,
      px.innerShadeBlur,
      px.innerShadeRgbaDark,
    );
    if (innerShade) fctx.drawImage(innerShade, 0, 0, width, height);
  }

  wctx.drawImage(faceLayer, 0, 0, width, height);

  exportEmbossFromWork(ctx, wctx, smoothMask, width, height, bandRgb);
}

/** Straight-alpha emboss: opaque face inside mask; keep drop shadow outside mask on the band. */
function exportEmbossFromWork(
  ctx: CanvasRenderingContext2D,
  workCtx: CanvasRenderingContext2D,
  mask: CanvasImageSource,
  width: number,
  height: number,
  bandRgb: { r: number; g: number; b: number },
): void {
  const maskCanvas = mask as HTMLCanvasElement;
  const maskCtx = maskCanvas.getContext?.('2d');
  if (!maskCtx) return;
  const maskData = maskCtx.getImageData(0, 0, width, height).data;
  const workData = workCtx.getImageData(0, 0, width, height);
  const bandLum = pixelLuminance(bandRgb.r, bandRgb.g, bandRgb.b);
  ctx.clearRect(0, 0, width, height);
  const out = ctx.createImageData(width, height);
  for (let offset = 0, pixel = 0; pixel < width * height; pixel += 1, offset += 4) {
    const edge = maskData[offset];
    const alpha = maskData[offset + 3];
    const shapeAlpha = Math.max(alpha, edge);
    const inShape = shapeAlpha >= 16;
    const workAlpha = workData.data[offset + 3];
    if (!inShape && workAlpha < 4) continue;
    const r = workData.data[offset];
    const g = workData.data[offset + 1];
    const b = workData.data[offset + 2];
    const lum = pixelLuminance(r, g, b);
    if (!inShape && bandLum - lum < 8) continue;
    out.data[offset] = r;
    out.data[offset + 1] = g;
    out.data[offset + 2] = b;
    out.data[offset + 3] = inShape
      ? Math.round(255 * Math.min(1, shapeAlpha / 255))
      : Math.min(255, Math.round(workAlpha));
  }
  ctx.putImageData(out, 0, 0);
}

/** @deprecated use applyDebossFromMask */
export function applyEngravedFillFromMask(
  ctx: CanvasRenderingContext2D,
  mask: CanvasImageSource,
  width: number,
  height: number,
  fill: string,
  metrics: EngravedMetrics,
): void {
  applyDebossFromMask(ctx, mask, width, height, {
    bandColour: fill,
    insideColourHint: undefined,
  }, metrics);
}

export function punchOpaqueMask(
  ctx: CanvasRenderingContext2D,
  mask: CanvasImageSource,
  width: number,
  height: number,
): void {
  const maskCanvas = mask as HTMLCanvasElement;
  const maskCtx = maskCanvas.getContext?.('2d');
  if (!maskCtx) return;
  const maskData = maskCtx.getImageData(0, 0, width, height).data;
  const out = ctx.getImageData(0, 0, width, height);
  for (let offset = 0, pixel = 0; pixel < width * height; pixel += 1, offset += 4) {
    const edge = maskData[offset];
    const alpha = maskData[offset + 3];
    const shapeAlpha = Math.max(alpha, edge);
    if (shapeAlpha < 16) {
      out.data[offset + 3] = 0;
      continue;
    }
    out.data[offset + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
}

export function textLayoutMetrics(
  obj: Pick<DraftCanvasObject, 'align' | 'width' | 'height' | 'fontSize'>,
): { x: number; y: number; textAlign: CanvasTextAlign } {
  const width = Math.max(1, obj.width);
  const height = Math.max(1, obj.height);
  const align = obj.align === 'center' || obj.align === 'right' ? obj.align : 'left';
  const x = align === 'center' ? width / 2 : align === 'right' ? width : 0;
  const y = height / 2;
  return { x, y, textAlign: align };
}

export function renderTextMaskCanvas(
  obj: Pick<DraftCanvasObject, 'text' | 'fontSize' | 'fontFamily' | 'align' | 'width' | 'height'>,
  supersample = DEBOSS_SUPERSAMPLE,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const width = Math.max(1, Math.round(obj.width));
  const height = Math.max(1, Math.round(obj.height));
  const ss = Math.max(1, Math.round(supersample));
  const canvas = document.createElement('canvas');
  canvas.width = width * ss;
  canvas.height = height * ss;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const size = Math.max(12, obj.fontSize || 48);
  const { x, y, textAlign } = textLayoutMetrics({ ...obj, width, height });
  ctx.scale(ss, ss);
  ctx.font = `${size}px ${cssFontFamily(obj.fontFamily)}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = textAlign;
  ctx.fillStyle = '#ffffff';
  const label = draftTextForRender(obj.text);
  if (!label) return canvas;
  ctx.fillText(label, x, y);
  if (ss === 1) return canvas;
  return prepareDebossMask(canvas, width, height, 1) || canvas;
}

export function renderEngravedTextCanvas(
  obj: Pick<
    DraftCanvasObject,
    'text' | 'fontSize' | 'fontFamily' | 'align' | 'fill' | 'width' | 'height'
      | 'engravedDepth' | 'knockoutRelief'
  >,
  referenceSize?: number,
  band?: EngravedBandOptions,
  relief?: 'deboss' | 'emboss',
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const width = Math.max(1, Math.round(obj.width));
  const height = Math.max(1, Math.round(obj.height));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const label = draftTextForRender(obj.text);
  const size = Math.max(12, obj.fontSize || 48);
  const { x, y, textAlign } = textLayoutMetrics({ ...obj, width, height });
  const font = `${size}px ${cssFontFamily(obj.fontFamily)}`;
  const fill = obj.fill || '#111111';

  if (!label) return canvas;

  const useRelief = Boolean(obj.engravedDepth);
  if (!useRelief) {
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = textAlign;
    ctx.fillStyle = fill;
    ctx.fillText(label, x, y);
    return canvas;
  }

  const mask = renderTextMaskCanvas({ ...obj, width, height, text: label });
  if (!mask || !band?.bandColour) return canvas;
  const ref = referenceSize ?? Math.max(height, size * 4, 600);
  const metrics = engravedMetricsForSize(ref);
  const mode = relief ?? (obj.knockoutRelief === 'emboss' ? 'emboss' : 'deboss');
  const { colourSource, ...bandSurface } = band;
  const surface = engravedSurfaceForRelief({
    bandColour: bandSurface.bandColour,
    insideColourHint: bandSurface.insideColourHint ?? fill,
    insideBlend: bandSurface.insideBlend,
    darkenFactor: bandSurface.darkenFactor,
    lightenFactor: bandSurface.lightenFactor,
  }, mode);
  if (mode === 'emboss') {
    applyEmbossFromMask(ctx, mask, width, height, surface, metrics, colourSource);
  } else {
    applyDebossFromMask(ctx, mask, width, height, surface, metrics, colourSource);
  }
  return canvas;
}