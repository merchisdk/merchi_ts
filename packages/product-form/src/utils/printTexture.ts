import { cssFontFamily } from './draftFonts';
import {
  bboxToPixels,
  bodyColourBounds,
  debossOptionsForObject,
  isFullArtboardFill,
  engravedReliefForObject,
  knockoutOptionsForRender,
  paintBodyFillTexture,
  regionsForRole,
  usesImageKnockout,
  variationCanvasContent,
} from './draftTemplates';
import { renderEngravedTextCanvas } from './engravedEffect';
import { LEGACY_193_TEXT_SHADOW } from './imageKnockoutLegacy193';
import {
  knockoutHasRelief,
  knockoutOptionsFromObject,
  renderKnockoutCanvas,
} from './imageKnockout';
import type { BodyFillLayout } from './bodyCylinderUv';
import { DEFAULT_ARTBOARD, type DraftCanvasObject, type DraftCanvasState } from './types';

export interface PrintFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PrintTextureHooks {
  renderKnockoutCanvas?: typeof renderKnockoutCanvas;
  renderEngravedTextCanvas?: typeof renderEngravedTextCanvas;
  legacy193TextEngrave?: boolean;
}

export interface PrintTextureDrawOptions {
  mirrorBodyFill?: boolean;
  /**
   * Legacy inside-print fallback used only when no measured `bodyFillLayout` is
   * available. Together with `mirrorBodyFill` this turns the fill 180 degrees.
   */
  transposeBodyFill?: boolean;
  /**
   * Measured placement of the band fill. When set, it replaces the mirror and
   * transpose flags for the fill. Lettering is still drawn upright.
   */
  bodyFillLayout?: BodyFillLayout | null;
  /** When set, paints this state's band fill instead of the print template state. */
  bodyFillState?: DraftCanvasState | null;
  template?: any;
  hooks?: PrintTextureHooks;
  /** Source pixels per destination pixel. Widens baked rims so they survive the texture scale. */
  reliefDetailScale?: number;
}

/** Pixel budget for one print texture. 4096 on the long edge of a tall artboard is scaled down. */
export const PRINT_TEXTURE_MAX_PIXELS = 4096 * 1024;

export interface PrintDrawContext {
  save(): void;
  restore(): void;
  scale(x: number, y: number): void;
  translate(x: number, y: number): void;
  rotate(radians: number): void;
  clearRect(x: number, y: number, width: number, height: number): void;
  fillRect(x: number, y: number, width: number, height: number): void;
  fillText(text: string, x: number, y: number): void;
  drawImage(image: unknown, x: number, y: number, width: number, height: number): void;
  font: string;
  fillStyle: string | CanvasGradient | CanvasPattern;
  textAlign: CanvasTextAlign | string;
  textBaseline: CanvasTextBaseline | string;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  beginPath(): void;
  rect(x: number, y: number, width: number, height: number): void;
  clip(): void;
  getImageData(sx: number, sy: number, sw: number, sh: number): ImageData;
  putImageData(imageData: ImageData, dx: number, dy: number): void;
}

/** Artwork that belongs on a print material. Rects supply the background colour, not extra shapes. */
export function printObjects(state?: DraftCanvasState | null): DraftCanvasObject[] {
  const objects = state?.objects || [];
  const art = objects.filter((obj) => obj.type !== 'rect' && obj.type !== 'image');
  const images = objects.filter((obj) => obj.type === 'image');
  return [...art, ...images];
}

export function printImageSources(state?: DraftCanvasState | null): string[] {
  return printObjects(state)
    .map((obj) => obj.src)
    .filter((src): src is string => Boolean(src));
}

export function printAreaFrame(template: any, regionIndex = 0): PrintFrame {
  const width = Number(template?.width) || DEFAULT_ARTBOARD.width;
  const height = Number(template?.height) || DEFAULT_ARTBOARD.height;
  const regions = regionsForRole(template?.customisationMap, 'print_area');
  const bbox = regions[regionIndex] || regions[0];
  const frameFor = (box: number[]) => {
    const frame = bboxToPixels(box, width, height);
    return frame.width > 0 && frame.height > 0 ? frame : null;
  };
  const print = bbox ? frameFor(bbox) : null;
  if (print) return print;
  // The model UV is the band. Without a print area, that band is the base-colour region,
  // not the whole template page.
  if (regionsForRole(template?.customisationMap, 'body_colour_fill').length) {
    const body = frameFor(bodyColourBounds(template));
    if (body) return body;
  }
  return { x: 0, y: 0, width, height };
}

export function textureSize(
  area: PrintFrame,
  maxEdge = 1024,
  maxPixels = PRINT_TEXTURE_MAX_PIXELS,
): {
  width: number;
  height: number;
} {
  const srcWidth = Math.max(1, area.width);
  const srcHeight = Math.max(1, area.height);
  const scale = Math.min(1, maxEdge / Math.max(srcWidth, srcHeight));
  let width = Math.max(2, Math.round(srcWidth * scale));
  let height = Math.max(2, Math.round(srcHeight * scale));
  const pixels = width * height;
  if (pixels > maxPixels) {
    const shrink = Math.sqrt(maxPixels / pixels);
    width = Math.max(2, Math.round(width * shrink));
    height = Math.max(2, Math.round(height * shrink));
  }
  return { width, height };
}

interface BandFillSlice {
  /** Destination interval along the band, in texture turns. */
  u0: number;
  u1: number;
  /** Pattern interval, in the same turns. Decreasing when the slice is mirrored. */
  su0: number;
  su1: number;
}

/** Splits one period of u into the slices that cover it, including the wrap. */
export function bandFillSlices(flipX: boolean, shiftU: number): BandFillSlice[] {
  let shift = shiftU - Math.floor(shiftU);
  if (shift > 1 - 1e-8) shift = 0;
  if (!flipX) {
    if (shift === 0) return [{ u0: 0, u1: 1, su0: 0, su1: 1 }];
    return [
      { u0: 0, u1: 1 - shift, su0: shift, su1: 1 },
      { u0: 1 - shift, u1: 1, su0: 0, su1: shift },
    ];
  }
  if (shift === 0) return [{ u0: 0, u1: 1, su0: 1, su1: 0 }];
  return [
    { u0: 0, u1: shift, su0: shift, su1: 0 },
    { u0: shift, u1: 1, su0: 1, su1: shift },
  ];
}

function drawMeasuredBandFill(
  ctx: PrintDrawContext,
  pattern: CanvasImageSource,
  area: PrintFrame,
  destWidth: number,
  destHeight: number,
  layout: BodyFillLayout,
): void {
  const pat = pattern as HTMLCanvasElement;
  const areaWidth = Math.max(area.width, 1);
  const areaHeight = Math.max(area.height, 1);
  const rowSpan = layout.rowEnd - layout.rowStart;
  if (!Number.isFinite(rowSpan) || rowSpan === 0) return;
  const scaleY = destHeight / (areaHeight * rowSpan);
  const originY = -scaleY * (area.y + layout.rowStart * areaHeight);
  bandFillSlices(layout.flipX, layout.shiftU).forEach((slice) => {
    const suSpan = slice.su1 - slice.su0;
    const uSpan = slice.u1 - slice.u0;
    if (suSpan === 0 || uSpan === 0) return;
    const scaleX = (uSpan / suSpan) * (destWidth / areaWidth);
    // A zero product can be -0, which would not match the unmirrored legacy translate.
    const originX = slice.u0 * destWidth - scaleX * (area.x + slice.su0 * areaWidth) || 0;
    const placedY = originY || 0;
    ctx.save();
    ctx.beginPath();
    ctx.rect(slice.u0 * destWidth, 0, uSpan * destWidth, destHeight);
    ctx.clip();
    ctx.translate(originX, placedY);
    ctx.scale(scaleX, scaleY);
    ctx.drawImage(pattern, 0, 0, pat.width, pat.height);
    ctx.restore();
  });
}

function drawBandFillPattern(
  ctx: PrintDrawContext,
  pattern: CanvasImageSource,
  area: PrintFrame,
  destWidth: number,
  destHeight: number,
  options?: {
    mirrorBodyFill?: boolean;
    transposeBodyFill?: boolean;
    bodyFillLayout?: BodyFillLayout | null;
  },
): void {
  if (options?.bodyFillLayout) {
    drawMeasuredBandFill(ctx, pattern, area, destWidth, destHeight, options.bodyFillLayout);
    return;
  }
  ctx.save();
  const scaleX = destWidth / Math.max(area.width, 1);
  const scaleY = destHeight / Math.max(area.height, 1);
  if (options?.mirrorBodyFill && options?.transposeBodyFill) {
    ctx.translate(destWidth, destHeight);
    ctx.scale(-scaleY, -scaleX);
    ctx.translate(-area.y, -area.x);
    const pat = pattern as HTMLCanvasElement;
    ctx.drawImage(pattern, 0, 0, pat.width, pat.height);
  } else if (options?.mirrorBodyFill) {
    ctx.translate(destWidth, 0);
    ctx.scale(-scaleX, scaleY);
    ctx.translate(-area.x, -area.y);
    const pat = pattern as HTMLCanvasElement;
    ctx.drawImage(pattern, 0, 0, pat.width, pat.height);
  } else {
    ctx.scale(scaleX, scaleY);
    ctx.translate(-area.x, -area.y);
    const pat = pattern as HTMLCanvasElement;
    ctx.drawImage(pattern, 0, 0, pat.width, pat.height);
  }
  ctx.restore();
}

export function drawBodyFillTexture(
  ctx: PrintDrawContext,
  state: DraftCanvasState | null | undefined,
  area: PrintFrame,
  destWidth: number,
  destHeight: number,
  background?: string,
  options?: {
    mirrorBodyFill?: boolean;
    transposeBodyFill?: boolean;
    bodyFillLayout?: BodyFillLayout | null;
  },
): void {
  ctx.clearRect(0, 0, destWidth, destHeight);
  ctx.fillStyle = background || bodyColourFromDesign(state);
  ctx.fillRect(0, 0, destWidth, destHeight);
  const pattern = paintBodyFillTexture(state);
  if (!pattern) return;
  drawBandFillPattern(ctx, pattern, area, destWidth, destHeight, options);
}

export function bodyColourFromDesign(
  state: DraftCanvasState | null | undefined,
  variations?: any[],
): string {
  const width = Number(state?.width) || DEFAULT_ARTBOARD.width;
  const height = Number(state?.height) || DEFAULT_ARTBOARD.height;
  const rects = (state?.objects || []).filter((obj) => obj.type === 'rect' && obj.fill);
  const full = rects.find((obj) => isFullArtboardFill(obj, width, height));
  if (full?.fill) return full.fill;
  const painted = rects[rects.length - 1];
  if (painted?.fill) return painted.fill;
  for (const variation of variations || []) {
    const content = variationCanvasContent(variation);
    if (content.kind === 'rect' && content.fill) return content.fill;
  }
  return '#f4f4f5';
}

export function drawPrintTexture(
  ctx: PrintDrawContext,
  state: DraftCanvasState | null | undefined,
  area: PrintFrame,
  images: Map<string, unknown>,
  destWidth: number,
  destHeight: number,
  background?: string,
  options?: PrintTextureDrawOptions,
): void {
  const hooks = options?.hooks;
  const knock = hooks?.renderKnockoutCanvas ?? renderKnockoutCanvas;
  const rasterText = hooks?.renderEngravedTextCanvas ?? renderEngravedTextCanvas;
  ctx.clearRect(0, 0, destWidth, destHeight);
  ctx.fillStyle = background || bodyColourFromDesign(state);
  ctx.fillRect(0, 0, destWidth, destHeight);
  const fillState = options?.bodyFillState ?? state;
  const pattern = paintBodyFillTexture(fillState);
  if (pattern) {
    drawBandFillPattern(ctx, pattern, area, destWidth, destHeight, {
      mirrorBodyFill: options?.mirrorBodyFill,
      transposeBodyFill: options?.transposeBodyFill,
      bodyFillLayout: options?.bodyFillLayout,
    });
  }
  ctx.save();
  ctx.scale(destWidth / Math.max(area.width, 1), destHeight / Math.max(area.height, 1));
  ctx.translate(-area.x, -area.y);
  const referenceHeight = Number(state?.height) || area.height;
  const reliefDetailScale = options?.reliefDetailScale ?? Math.max(
    area.width / Math.max(destWidth, 1),
    area.height / Math.max(destHeight, 1),
  );
  for (const obj of printObjects(state)) {
    drawObject(
      ctx,
      obj,
      images,
      state,
      options?.template,
      referenceHeight,
      hooks,
      reliefDetailScale,
    );
  }
  ctx.restore();
}

function drawObject(
  ctx: PrintDrawContext,
  obj: DraftCanvasObject,
  images: Map<string, unknown>,
  state: DraftCanvasState | null | undefined,
  template?: any,
  referenceHeight = DEFAULT_ARTBOARD.height,
  hooks?: PrintTextureHooks,
  reliefDetailScale = 1,
): void {
  const knock = hooks?.renderKnockoutCanvas ?? renderKnockoutCanvas;
  const rasterText = hooks?.renderEngravedTextCanvas ?? renderEngravedTextCanvas;
  ctx.save();
  ctx.translate(obj.x || 0, obj.y || 0);
  ctx.rotate(((obj.rotation || 0) * Math.PI) / 180);
  ctx.scale(obj.scaleX || 1, obj.scaleY || 1);
  if (obj.type === 'text') {
    const options = knockoutOptionsFromObject(obj, template);
    const engraved = knockoutHasRelief({
      engravedDepth: obj.engravedDepth ?? options.engravedDepth,
      relief: options.relief,
    });
    if (engraved && !hooks?.legacy193TextEngrave) {
      const band = state ? debossOptionsForObject(state, obj, template) : undefined;
      const raster = rasterText(
        { ...obj, engravedDepth: true, knockoutRelief: options.relief },
        referenceHeight,
        band ? { ...band, detailScale: reliefDetailScale } : undefined,
        engravedReliefForObject(obj, template),
      );
      if (raster) {
        ctx.drawImage(raster, 0, 0, obj.width || 0, obj.height || 0);
      } else {
        const size = obj.fontSize || 48;
        const align = obj.align === 'center' || obj.align === 'right' ? obj.align : 'left';
        ctx.font = `${size}px ${cssFontFamily(obj.fontFamily)}`;
        ctx.fillStyle = obj.fill || '#111111';
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        const x = align === 'center' ? (obj.width || 0) / 2 : align === 'right' ? (obj.width || 0) : 0;
        ctx.fillText(obj.text || '', x, (obj.height || size) / 2);
      }
    } else {
      const size = obj.fontSize || 48;
      const align = obj.align === 'center' || obj.align === 'right' ? obj.align : 'left';
      ctx.font = `${size}px ${cssFontFamily(obj.fontFamily)}`;
      ctx.fillStyle = obj.fill || '#111111';
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      const x = align === 'center' ? (obj.width || 0) / 2 : align === 'right' ? (obj.width || 0) : 0;
      if (engraved && hooks?.legacy193TextEngrave) {
        ctx.save();
        ctx.shadowColor = LEGACY_193_TEXT_SHADOW.shadowColor;
        ctx.shadowBlur = LEGACY_193_TEXT_SHADOW.shadowBlur;
        ctx.shadowOffsetX = LEGACY_193_TEXT_SHADOW.shadowOffsetX;
        ctx.shadowOffsetY = LEGACY_193_TEXT_SHADOW.shadowOffsetY;
        ctx.fillText(obj.text || '', x, (obj.height || size) / 2);
        ctx.restore();
      } else {
        ctx.fillText(obj.text || '', x, (obj.height || size) / 2);
      }
    }
  } else if (obj.type === 'image' && obj.src && images.has(obj.src)) {
    const source = images.get(obj.src);
    if (usesImageKnockout(obj)) {
      const knockout = knock(
        source as CanvasImageSource,
        obj.width || 0,
        obj.height || 0,
        obj.fill || '#111111',
        state ? knockoutOptionsForRender(state, obj, template) : knockoutOptionsFromObject(obj, template),
        referenceHeight,
        reliefDetailScale,
      );
      if (knockout) {
        ctx.drawImage(knockout, 0, 0, obj.width || 0, obj.height || 0);
      } else if (source) {
        ctx.drawImage(source, 0, 0, obj.width || 0, obj.height || 0);
      }
    } else if (source) {
      ctx.drawImage(source, 0, 0, obj.width || 0, obj.height || 0);
    }
  }
  ctx.restore();
}
