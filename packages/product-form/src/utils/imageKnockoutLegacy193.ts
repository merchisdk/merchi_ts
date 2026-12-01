import type { DraftKnockoutOptions } from './types';
import {
  DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
  renderKnockoutMaskCanvas,
  type KnockoutMaskSource,
} from './imageKnockout';

/** @merchi/product-form 1.19.93 knockout logo rendering (for before/after review only). */
export function renderKnockoutCanvasLegacy193(
  source: CanvasImageSource,
  width: number,
  height: number,
  fill: string,
  options?: DraftKnockoutOptions,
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
    { width: sampleWidth, height: sampleHeight, data: sampled.data } as KnockoutMaskSource,
    options,
  );
  if (!mask) return null;

  const output = document.createElement('canvas');
  output.width = sampleWidth;
  output.height = sampleHeight;
  const ctx = output.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = fill || '#111111';
  ctx.fillRect(0, 0, sampleWidth, sampleHeight);
  if (options?.engravedDepth) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.filter = 'blur(1px)';
    ctx.drawImage(mask, 1, 1, sampleWidth, sampleHeight);
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, 0, 0, sampleWidth, sampleHeight);
  ctx.globalCompositeOperation = 'source-over';
  return output;
}

export const LEGACY_193_TEXT_SHADOW = {
  shadowColor: 'rgba(0, 0, 0, 0.28)',
  shadowBlur: 1.5,
  shadowOffsetX: 1,
  shadowOffsetY: 1,
} as const;