import { FieldType, type DraftCanvasObject } from './types';

/** Safety cap so a tiny tile cannot create millions of copies. */
export const MAX_PATTERN_TILES = 1600;

export interface PatternCoverage {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PatternPlacement {
  x: number;
  y: number;
}

const PATTERN_FIELD_TYPES = new Set<number>([
  FieldType.FILE_UPLOAD,
  FieldType.EMBROIDERY,
]);

export function patternRepeatFlagOn(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === '1';
}

function editorAllowsPatternRepeat(template: any, fieldId: any): boolean {
  const bindings = template?.customisationMap?.fieldBindings;
  if (!Array.isArray(bindings) || fieldId == null) return false;
  const id = Number(fieldId);
  const binding = bindings.find((item: any) => item && Number(item.fieldId) === id);
  return patternRepeatFlagOn(binding?.editor?.allowPatternRepeat);
}

/**
 * File upload (field type 3) and embroidery (field type 16) only.
 * Off unless the variation field or that field's editor policy turns it on.
 */
export function fieldAllowsPatternRepeat(field: any, template?: any): boolean {
  const type = parseInt(String(field?.fieldType), 10);
  if (!PATTERN_FIELD_TYPES.has(type)) return false;
  if (patternRepeatFlagOn(field?.allowPatternRepeat)) return true;
  return editorAllowsPatternRepeat(template, field?.id);
}

/** Largest gap the spacing field will store, in template pixels. */
export const MAX_PATTERN_GAP = 2000;

export function patternGapOf(obj: { patternGap?: number } | null | undefined): number {
  const gap = Number(obj?.patternGap);
  if (!Number.isFinite(gap) || gap <= 0) return 0;
  return Math.min(gap, MAX_PATTERN_GAP);
}

/**
 * Number typed into the spacing field.
 * Empty or unfinished text is null so the box can be cleared instead of
 * snapping back to 0.
 */
export function patternGapFromInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const next = Number(trimmed);
  if (!Number.isFinite(next)) return null;
  return Math.max(0, Math.min(MAX_PATTERN_GAP, next));
}

export function patternCellSize(obj: {
  width?: number;
  height?: number;
  scaleX?: number;
  scaleY?: number;
}): { width: number; height: number } {
  const width = Math.abs((Number(obj.width) || 0) * (Number(obj.scaleX) || 1));
  const height = Math.abs((Number(obj.height) || 0) * (Number(obj.scaleY) || 1));
  return {
    width: Math.max(width, 1),
    height: Math.max(height, 1),
  };
}

/** Print or text region the artwork is limited to, otherwise the whole template. */
export function patternCoverageForObject(
  artWidth: number,
  artHeight: number,
  limit?: PatternCoverage | null,
): PatternCoverage {
  if (limit && limit.width > 0 && limit.height > 0) return limit;
  const width = Number(artWidth) > 0 ? Number(artWidth) : 1;
  const height = Number(artHeight) > 0 ? Number(artHeight) : 1;
  return { x: 0, y: 0, width, height };
}

function gridStart(anchor: number, step: number, min: number): number {
  return anchor + Math.floor((min - anchor) / step) * step;
}

/** Top-left of each repeat. One placement, at the artwork, when pattern mode is off. */
export function patternPlacements(
  obj: {
    x: number;
    y: number;
    width?: number;
    height?: number;
    scaleX?: number;
    scaleY?: number;
    patternRepeat?: boolean;
    patternGap?: number;
  },
  coverage: PatternCoverage,
): PatternPlacement[] {
  if (!obj?.patternRepeat) return [{ x: obj.x, y: obj.y }];
  const cell = patternCellSize(obj);
  const gap = patternGapOf(obj);
  let stepX = cell.width + gap;
  let stepY = cell.height + gap;
  const minX = coverage.x - stepX;
  const minY = coverage.y - stepY;
  const maxX = coverage.x + Math.max(coverage.width, 0) + stepX;
  const maxY = coverage.y + Math.max(coverage.height, 0) + stepY;
  let startX = gridStart(obj.x, stepX, minX);
  let startY = gridStart(obj.y, stepY, minY);
  let countX = Math.max(1, Math.ceil((maxX - startX) / stepX));
  let countY = Math.max(1, Math.ceil((maxY - startY) / stepY));
  if (countX * countY > MAX_PATTERN_TILES) {
    const factor = Math.ceil(Math.sqrt((countX * countY) / MAX_PATTERN_TILES));
    stepX *= factor;
    stepY *= factor;
    startX = gridStart(obj.x, stepX, coverage.x - stepX);
    startY = gridStart(obj.y, stepY, coverage.y - stepY);
    const grownMaxX = coverage.x + Math.max(coverage.width, 0) + stepX;
    const grownMaxY = coverage.y + Math.max(coverage.height, 0) + stepY;
    countX = Math.max(1, Math.ceil((grownMaxX - startX) / stepX));
    countY = Math.max(1, Math.ceil((grownMaxY - startY) / stepY));
    while (countX * countY > MAX_PATTERN_TILES && (countX > 1 || countY > 1)) {
      if (countX >= countY && countX > 1) countX -= 1;
      else countY -= 1;
    }
  }
  const places: PatternPlacement[] = [];
  for (let iy = 0; iy < countY; iy += 1) {
    for (let ix = 0; ix < countX; ix += 1) {
      places.push({ x: startX + ix * stepX, y: startY + iy * stepY });
    }
  }
  return places;
}

export interface PatternDrawContext {
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(radians: number): void;
  scale(x: number, y: number): void;
  drawImage(image: unknown, x: number, y: number, width: number, height: number): void;
  beginPath?(): void;
  rect?(x: number, y: number, width: number, height: number): void;
  clip?(): void;
}

/** Draw the artwork once per grid cell, clipped to the coverage rectangle. */
export function paintRepeatingPattern(
  ctx: PatternDrawContext,
  source: unknown,
  obj: DraftCanvasObject,
  coverage: PatternCoverage,
): void {
  if (!source || !obj.patternRepeat) return;
  const width = Number(obj.width) || 0;
  const height = Number(obj.height) || 0;
  if (width <= 0 || height <= 0) return;
  ctx.save();
  if (ctx.beginPath && ctx.rect && ctx.clip) {
    ctx.beginPath();
    ctx.rect(coverage.x, coverage.y, coverage.width, coverage.height);
    ctx.clip();
  }
  const rotation = ((Number(obj.rotation) || 0) * Math.PI) / 180;
  const scaleX = Number(obj.scaleX) || 1;
  const scaleY = Number(obj.scaleY) || 1;
  for (const place of patternPlacements(obj, coverage)) {
    ctx.save();
    ctx.translate(place.x, place.y);
    ctx.rotate(rotation);
    ctx.scale(scaleX, scaleY);
    ctx.drawImage(source, 0, 0, width, height);
    ctx.restore();
  }
  ctx.restore();
}

export function renderRepeatingPatternCanvas(
  source: CanvasImageSource,
  obj: DraftCanvasObject,
  coverage: PatternCoverage,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || !obj.patternRepeat) return null;
  const width = Math.max(1, Math.round(coverage.width));
  const height = Math.max(1, Math.round(coverage.height));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.save();
  ctx.translate(-coverage.x, -coverage.y);
  paintRepeatingPattern(ctx, source, obj, coverage);
  ctx.restore();
  return canvas;
}
