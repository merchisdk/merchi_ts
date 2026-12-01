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
}

/** Scale recessed detail from band height (600px reference). */
export function engravedMetricsForSize(referenceSize: number): EngravedMetrics {
  const ref = Math.max(24, referenceSize);
  const band = ref / 600;
  return {
    blur: Math.max(2, 6 * band),
    shadowOffset: Math.max(1.5, 3.5 * band),
    highlightOffset: Math.max(1, 2.5 * band),
    shadowOpacity: 0.55,
    highlightOpacity: 0.28,
  };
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

export function recessColour({
  bandColour,
  insideColourHint,
  insideBlend = 0.16,
  darkenFactor = 0.82,
}: DebossOptions): string {
  const dark = shadeCssColour(bandColour, darkenFactor - 1);
  if (!insideColourHint) return dark;
  const hint = insideColourHint.toLowerCase();
  const band = bandColour.toLowerCase();
  if (hint === band) return dark;
  return blendCssColours(dark, insideColourHint, insideBlend);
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

/**
 * Recess into the band surface: slightly darker than the band, with soft inner shade/highlight.
 */
export function applyDebossFromMask(
  ctx: CanvasRenderingContext2D,
  mask: CanvasImageSource,
  width: number,
  height: number,
  deboss: DebossOptions,
  metrics: EngravedMetrics,
): void {
  const recess = recessColour(deboss);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = recess;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, 0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';

  const shadowFill = shadeCssColour(deboss.bandColour, -0.28);
  const shadow = innerOverlay(
    mask, width, height, metrics.shadowOffset, metrics.shadowOffset, metrics.blur, shadowFill,
  );
  if (shadow) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = metrics.shadowOpacity;
    ctx.drawImage(shadow, 0, 0, width, height);
    ctx.restore();
  }

  const highlightFill = shadeCssColour(deboss.bandColour, 0.1);
  const highlight = innerOverlay(
    mask,
    width,
    height,
    -metrics.highlightOffset,
    -metrics.highlightOffset,
    Math.max(1, metrics.blur * 0.45),
    highlightFill,
  );
  if (highlight) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = metrics.highlightOpacity;
    ctx.drawImage(highlight, 0, 0, width, height);
    ctx.restore();
  }

  ctx.globalAlpha = 1;
  punchOpaqueMask(ctx, mask, width, height);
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
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const width = Math.max(1, Math.round(obj.width));
  const height = Math.max(1, Math.round(obj.height));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const size = Math.max(12, obj.fontSize || 48);
  const { x, y, textAlign } = textLayoutMetrics({ ...obj, width, height });
  ctx.font = `${size}px ${cssFontFamily(obj.fontFamily)}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = textAlign;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(obj.text || 'Text', x, y);
  return canvas;
}

export function renderEngravedTextCanvas(
  obj: Pick<
    DraftCanvasObject,
    'text' | 'fontSize' | 'fontFamily' | 'align' | 'fill' | 'width' | 'height' | 'engravedDepth'
  >,
  referenceSize?: number,
  deboss?: DebossOptions,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const width = Math.max(1, Math.round(obj.width));
  const height = Math.max(1, Math.round(obj.height));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const size = Math.max(12, obj.fontSize || 48);
  const { x, y, textAlign } = textLayoutMetrics({ ...obj, width, height });
  const font = `${size}px ${cssFontFamily(obj.fontFamily)}`;
  const fill = obj.fill || '#111111';

  if (!obj.engravedDepth) {
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = textAlign;
    ctx.fillStyle = fill;
    ctx.fillText(obj.text || 'Text', x, y);
    return canvas;
  }

  const mask = renderTextMaskCanvas({ ...obj, width, height });
  if (!mask || !deboss?.bandColour) return canvas;
  const ref = referenceSize ?? Math.max(height, size * 4, 600);
  applyDebossFromMask(
    ctx,
    mask,
    width,
    height,
    {
      bandColour: deboss.bandColour,
      insideColourHint: deboss.insideColourHint ?? fill,
      insideBlend: deboss.insideBlend,
      darkenFactor: deboss.darkenFactor,
    },
    engravedMetricsForSize(ref),
  );
  return canvas;
}