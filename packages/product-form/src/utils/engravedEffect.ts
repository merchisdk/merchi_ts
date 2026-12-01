import type { DraftCanvasObject } from './types';
import { cssFontFamily } from './draftFonts';

export interface EngravedMetrics {
  blur: number;
  shadowOffset: number;
  highlightOffset: number;
  edgeSoftness: number;
  shadowOpacity: number;
  highlightOpacity: number;
}

/** Scale engraved detail from artwork or band size (600px reference height). */
export function engravedMetricsForSize(referenceSize: number): EngravedMetrics {
  const ref = Math.max(24, referenceSize);
  const band = ref / 600;
  return {
    blur: Math.max(3, 10 * band),
    shadowOffset: Math.max(2.5, 5.5 * band),
    highlightOffset: Math.max(2, 3.5 * band),
    edgeSoftness: Math.max(1.5, 6 * band),
    shadowOpacity: 0.58,
    highlightOpacity: 0.45,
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

export function shadeCssColour(fill: string, amount: number): string {
  const rgb = parseCssHexColour(fill);
  if (!rgb) return fill || '#111111';
  const factor = 1 + amount;
  const r = clampByte(rgb.r * factor);
  const g = clampByte(rgb.g * factor);
  const b = clampByte(rgb.b * factor);
  return `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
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
 * Paint a solid bound-colour fill with recessed inner shading using a white-on-alpha mask.
 */
export function applyEngravedFillFromMask(
  ctx: CanvasRenderingContext2D,
  mask: CanvasImageSource,
  width: number,
  height: number,
  fill: string,
  metrics: EngravedMetrics,
): void {
  const base = shadeCssColour(fill, -0.14);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);
  if (metrics.edgeSoftness > 0) {
    ctx.save();
    ctx.filter = `blur(${metrics.edgeSoftness}px)`;
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0, width, height);
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, 0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';

  const shadow = innerOverlay(
    mask,
    width,
    height,
    metrics.shadowOffset,
    metrics.shadowOffset,
    metrics.blur,
    `rgba(0, 0, 0, ${metrics.shadowOpacity})`,
  );
  if (shadow) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(shadow, 0, 0, width, height);
  }
  const highlight = innerOverlay(
    mask,
    width,
    height,
    -metrics.highlightOffset,
    -metrics.highlightOffset,
    Math.max(1, metrics.blur * 0.65),
    `rgba(255, 255, 255, ${metrics.highlightOpacity})`,
  );
  if (highlight) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(highlight, 0, 0, width, height);
  }
  ctx.globalCompositeOperation = 'source-over';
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
  if (!mask) return canvas;
  const ref = referenceSize ?? Math.max(height, size * 4, 600);
  applyEngravedFillFromMask(
    ctx,
    mask,
    width,
    height,
    fill,
    engravedMetricsForSize(ref),
  );
  return canvas;
}