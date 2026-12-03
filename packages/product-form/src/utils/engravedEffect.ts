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
  /** Skip the recess darken so keepImageColours logos stay exact. */
  preserveSourceColours?: boolean;
  /** Bevel rim width in pixels at a 600px reference. */
  rimWidth?: number;
  /** Inner-wall shadow strength. */
  rimShadow?: number;
  /** Lit wall and outer lip strength. */
  rimHighlight?: number;
  /** Multiplier on baked bevel lighting. */
  bevelStrength?: number;
  /** Source pixels per texture pixel, so the baked rim survives downscaling. */
  detailScale?: number;
}

export type EngravedBandOptions = DebossOptions & {
  /** Per-pixel band colours cropped to the artwork (segmented / swirl body fill). */
  colourSource?: CanvasImageSource;
};

const DEBOSS_SUPERSAMPLE = 3;

/** Rim width in pixels at a 600px reference. Scaled with the artwork. */
export const DEFAULT_BEVEL_RIM_WIDTH = 12;

/** Inner-wall shadow strength for the baked bevel. */
export const DEFAULT_BEVEL_RIM_SHADOW = 0.7;

/** Lit inner wall and outer lip strength. */
export const DEFAULT_BEVEL_RIM_HIGHLIGHT = 0.92;

/** Overall baked-bevel multiplier. */
export const DEFAULT_BEVEL_STRENGTH = 1;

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

export function bevelRimWidthPx(referenceSize: number, rimWidth = DEFAULT_BEVEL_RIM_WIDTH): number {
  const ref = Math.max(24, referenceSize);
  return Math.max(2, (rimWidth * ref) / 600);
}

/**
 * Rim width in source pixels.
 * A wide text box is mostly empty, so the bevel follows the shorter side and
 * stays a few pixels at 1:1. detailScale widens it when a 3D texture will shrink
 * the artwork, otherwise a 76px stroke is painted entirely in rim colour.
 */
export function resolveBevelRimPx(
  width: number,
  height: number,
  rimWidth?: number,
  detailScale = 1,
): number {
  const shortSide = Math.max(1, Math.min(width, height));
  const longSide = Math.max(width, height, 1);
  const reference = Math.min(longSide, Math.max(shortSide * 2.2, 160));
  const requested = bevelRimWidthPx(reference, rimWidth ?? DEFAULT_BEVEL_RIM_WIDTH);
  const scale = Math.max(1, detailScale);
  const cap = Math.max(3, Math.min(5.5, shortSide * 0.07));
  return Math.max(2, Math.min(requested, cap) * scale);
}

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

/** Keep the hard glyph opaque. Smoothing only feathers the fringe, it does not shrink the face. */
function liftCoverageAlpha(
  face: ImageData,
  mask: CanvasImageSource,
  width: number,
  height: number,
): ImageData {
  const maskCtx = (mask as HTMLCanvasElement).getContext?.('2d');
  if (!maskCtx) return face;
  const maskData = maskCtx.getImageData(0, 0, width, height).data;
  for (let offset = 0, pixel = 0; pixel < width * height; pixel += 1, offset += 4) {
    const coverage = Math.max(maskData[offset], maskData[offset + 3]);
    if (coverage > face.data[offset + 3]) face.data[offset + 3] = coverage;
  }
  return face;
}

function scaleRgbChannels(data: Uint8ClampedArray, factor: number): void {
  for (let offset = 0; offset < data.length; offset += 4) {
    if (data[offset + 3] < 4) continue;
    data[offset] = clampByte(data[offset] * factor);
    data[offset + 1] = clampByte(data[offset + 1] * factor);
    data[offset + 2] = clampByte(data[offset + 2] * factor);
  }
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
    preserveSourceColours: band.preserveSourceColours,
    rimWidth: band.rimWidth,
    rimShadow: band.rimShadow,
    rimHighlight: band.rimHighlight,
    bevelStrength: band.bevelStrength,
    detailScale: band.detailScale,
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


function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function finiteOr(value: number | undefined, fallback: number): number {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

/** Separable box blur. Radius below 1 returns the same buffer. */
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

function sampleFloat(
  buf: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
): number {
  const cx = Math.min(width - 1, Math.max(0, Math.round(x)));
  const cy = Math.min(height - 1, Math.max(0, Math.round(y)));
  return buf[cy * width + cx];
}

/**
 * Bake deboss/emboss lighting into the colour texture.
 * Face interiors stay the picked ink (or the exact logo when preserveSourceColours).
 * Shadow and highlight also land on the band just outside the glyph, so black text
 * and multi-colour stripes still show a recess. Light comes from the top-left;
 * emboss flips which wall is lit.
 */
function commitBakedBevel(
  ctx: CanvasRenderingContext2D,
  face: ImageData,
  width: number,
  height: number,
  relief: 'deboss' | 'emboss',
  options: DebossOptions,
): void {
  const strength = Math.max(0, finiteOr(options.bevelStrength, DEFAULT_BEVEL_STRENGTH));
  const rimShadow = Math.max(0, finiteOr(options.rimShadow, DEFAULT_BEVEL_RIM_SHADOW));
  const rimHighlight = Math.max(0, finiteOr(options.rimHighlight, DEFAULT_BEVEL_RIM_HIGHLIGHT));
  const rim = resolveBevelRimPx(width, height, options.rimWidth, options.detailScale ?? 1);
  const alpha = new Float32Array(width * height);
  for (let pixel = 0; pixel < alpha.length; pixel += 1) {
    alpha[pixel] = face.data[pixel * 4 + 3];
  }
  const blurRadius = Math.max(1, rim * 0.72);
  const soft = boxBlurFloat(
    boxBlurFloat(alpha, width, height, blurRadius),
    width,
    height,
    Math.max(1, blurRadius * 0.55),
  );
  const out = ctx.createImageData(width, height);
  const emboss = relief === 'emboss';
  const aoGain = emboss ? 0.9 : 0.72;
  // Gradient points into the glyph. Light comes from the top-left, so a
  // positive facing value is the bottom-right side of the shape.
  const lightX = -0.70710678;
  const lightY = -0.70710678;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x;
      const offset = pixel * 4;
      const coverage = alpha[pixel] / 255;
      const gx = sampleFloat(soft, width, height, x + 1, y)
        - sampleFloat(soft, width, height, x - 1, y);
      const gy = sampleFloat(soft, width, height, x, y + 1)
        - sampleFloat(soft, width, height, x, y - 1);
      const mag = Math.hypot(gx, gy);
      const edge = clamp01(mag / 36);
      const facing = mag > 0.5 ? (gx * lightX + gy * lightY) / mag : 0;
      const litSide = clamp01(emboss ? -facing : facing);
      const shadeSide = clamp01(emboss ? facing : -facing);

      if (strength <= 0 || coverage > 0.08) {
        let r = face.data[offset];
        let g = face.data[offset + 1];
        let b = face.data[offset + 2];
        if (strength > 0 && coverage > 0.08 && edge > 0.02) {
          // Mild darkening only. A deep multiply becomes the darkest pixel
          // and then depends on glyph shape, so text and logo recesses stop
          // matching. On black ink the lit wall is what reads as depth.
          const shadowMix = Math.min(
            0.1 * strength,
            shadeSide * edge * rimShadow * strength * 0.24,
          );
          const lightMix = Math.min(
            0.55 * strength,
            litSide * edge * rimHighlight * strength,
          );
          if (shadowMix > 0.004) {
            const keep = 1 - shadowMix;
            r *= keep;
            g *= keep;
            b *= keep;
          }
          if (lightMix > 0.004) {
            r += (255 - r) * lightMix;
            g += (255 - g) * lightMix;
            b += (255 - b) * lightMix;
          }
        }
        out.data[offset] = clampByte(r);
        out.data[offset + 1] = clampByte(g);
        out.data[offset + 2] = clampByte(b);
        out.data[offset + 3] = face.data[offset + 3];
        continue;
      }

      if (edge < 0.04) continue;
      const outerLit = clamp01(-facing);
      const outerShade = clamp01(facing);
      const lipAmt = Math.min(
        0.48,
        outerLit * edge * rimHighlight * strength * (emboss ? 0.38 : 0.92),
      );
      // Dark enough to read on a saturated red band (~60 lum). Stay near the
      // 0.82 recess darken so tone-on-tone text and logos still match.
      const aoAmt = Math.min(
        0.26,
        edge * (0.4 + 0.9 * outerShade) * aoGain * Math.min(strength, 1.2),
      );
      const keep = (1 - aoAmt) * (1 - lipAmt);
      const overlayAlpha = 1 - keep;
      if (overlayAlpha < 0.025) continue;
      const src = clampByte((255 * lipAmt) / overlayAlpha);
      out.data[offset] = src;
      out.data[offset + 1] = src;
      out.data[offset + 2] = src;
      out.data[offset + 3] = clampByte(overlayAlpha * 255);
    }
  }
  ctx.putImageData(out, 0, 0);
}

/**
 * Recess into the band surface (light from top-left).
 * Inner shadow on the top-left wall, light on the bottom-right wall,
 * plus a lip highlight and ambient occlusion on the band outside the glyph.
 */
export function applyDebossFromMask(
  ctx: CanvasRenderingContext2D,
  mask: CanvasImageSource,
  width: number,
  height: number,
  deboss: DebossOptions,
  _metrics: EngravedMetrics,
  colourSource?: CanvasImageSource,
): void {
  const smoothMask = prepareDebossMask(mask, width, height) || mask;
  const recess = recessColour(deboss);

  const work = typeof document !== 'undefined'
    ? document.createElement('canvas')
    : null;
  if (!work) return;
  work.width = width;
  work.height = height;
  const wctx = work.getContext('2d');
  if (!wctx) return;

  wctx.fillStyle = deboss.bandColour;
  wctx.fillRect(0, 0, width, height);
  if (colourSource) {
    wctx.drawImage(colourSource, 0, 0, width, height);
    wctx.globalCompositeOperation = 'destination-in';
    wctx.drawImage(smoothMask, 0, 0, width, height);
    wctx.globalCompositeOperation = 'source-over';
    if (!deboss.preserveSourceColours) {
      const bandDarken = deboss.darkenFactor ?? 0.82;
      const bandPixels = wctx.getImageData(0, 0, width, height);
      scaleRgbChannels(bandPixels.data, bandDarken);
      wctx.putImageData(bandPixels, 0, 0);
    }
  } else {
    wctx.fillStyle = recess;
    wctx.fillRect(0, 0, width, height);
    wctx.globalCompositeOperation = 'destination-in';
    wctx.drawImage(smoothMask, 0, 0, width, height);
    wctx.globalCompositeOperation = 'source-over';
  }

  commitBakedBevel(
    ctx,
    liftCoverageAlpha(wctx.getImageData(0, 0, width, height), mask, width, height),
    width,
    height,
    'deboss',
    deboss,
  );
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


/**
 * Raised relief. Light from the top-left: lit top-left inner wall, shadow on the
 * bottom-right inner wall, and a contact shadow on the band outside that edge.
 * The face stays the picked ink or the lifted band tint.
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
  const smoothMask = prepareDebossMask(mask, width, height) || mask;
  const faceFill = resolveEmbossFaceColour(surface);

  if (typeof document === 'undefined') return;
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

  commitBakedBevel(
    ctx,
    liftCoverageAlpha(fctx.getImageData(0, 0, width, height), mask, width, height),
    width,
    height,
    'emboss',
    surface,
  );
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
    rimWidth: bandSurface.rimWidth,
    rimShadow: bandSurface.rimShadow,
    rimHighlight: bandSurface.rimHighlight,
    bevelStrength: bandSurface.bevelStrength,
    detailScale: bandSurface.detailScale,
  }, mode);
  if (mode === 'emboss') {
    applyEmbossFromMask(ctx, mask, width, height, surface, metrics, colourSource);
  } else {
    applyDebossFromMask(ctx, mask, width, height, surface, metrics, colourSource);
  }
  return canvas;
}