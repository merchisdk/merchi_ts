import {
  AreaUnit,
  DisplayModality,
  clamp,
  clampWithAspectRatio,
  defaultModalityForAreaUnit,
  displayToMm,
  mmToDisplay,
  unitLabel,
} from './area';

export const ARTWORK_MEASURE_FAILED = 'ARTWORK_MEASURE_FAILED';
export const ARTWORK_ASPECT_TOLERANCE = 0.02;

export interface UploadSize {
  widthMm: number;
  heightMm: number;
}

export interface ArtworkMeasurement {
  artworkWidthPx?: number;
  artworkHeightPx?: number;
  cutWidthPx?: number;
  cutHeightPx?: number;
  widthPx?: number;
  heightPx?: number;
  aspectRatio?: number;
  longestSidePx?: number;
  sizeIncludesBorder?: boolean;
  pixelWidth?: number;
  pixelHeight?: number;
}

export function parseUploadValue(value: unknown): Record<string, any> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return { ...(value as Record<string, any>) };
  }
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (!text.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function positiveNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function parseUploadSize(value: unknown): UploadSize | null {
  const data = parseUploadValue(value);
  if (!data) return null;
  const widthMm = positiveNumber(data.widthMm ?? data.width_mm);
  const heightMm = positiveNumber(data.heightMm ?? data.height_mm);
  if (widthMm == null || heightMm == null) return null;
  return { widthMm, heightMm };
}

export function longestSideMm(widthMm: number, heightMm: number): number {
  return widthMm >= heightMm ? widthMm : heightMm;
}

export function formatMm(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return String(Number(value.toFixed(6)));
}

export function uploadSizeLabel(widthMm: number, heightMm: number): string {
  return `${formatMm(widthMm)} x ${formatMm(heightMm)} mm`;
}

export function uploadValueLabel(value: unknown): string | null {
  const data = parseUploadValue(value);
  const parts: string[] = [];
  const mode = String(data?.shapeMode || '').toLowerCase();
  if (mode === 'cutout') parts.push('Cutout');
  if (mode === 'silhouette') parts.push('Silhouette');
  const size = parseUploadSize(value);
  if (size) parts.push(uploadSizeLabel(size.widthMm, size.heightMm));
  return parts.length ? parts.join(', ') : null;
}

export function mergeUploadSize(
  value: unknown,
  widthMm: number,
  heightMm: number,
): Record<string, any> {
  const data = parseUploadValue(value) || {};
  data.widthMm = widthMm;
  data.heightMm = heightMm;
  return data;
}

export function writeUploadValue(data: Record<string, any>): string {
  return JSON.stringify(data);
}

export function writeMeasuredUploadValue(
  current: unknown,
  widthMm: number,
  heightMm: number,
): string {
  return writeUploadValue(mergeUploadSize(current, widthMm, heightMm));
}

export function aspectRatioMatches(
  widthMm: number,
  heightMm: number,
  aspectRatio: number,
  tolerance: number = ARTWORK_ASPECT_TOLERANCE,
): boolean {
  if (!(heightMm > 0) || !(aspectRatio > 0) || !(widthMm > 0)) return false;
  const actual = widthMm / heightMm;
  return Math.abs(actual - aspectRatio) / aspectRatio <= tolerance;
}

export function matchSizeBracket(brackets: any[] | null | undefined, longestMm: number) {
  const ordered = (brackets || [])
    .filter((bracket) => bracket && bracket.archived == null)
    .slice()
    .sort((a, b) =>
      (Number(a.position) || 0) - (Number(b.position) || 0) ||
      (Number(a.minMm) || 0) - (Number(b.minMm) || 0) ||
      (Number(a.id) || 0) - (Number(b.id) || 0),
    );
  for (const bracket of ordered) {
    const minimum = Number(bracket.minMm);
    const maximum = Number(bracket.maxMm);
    if (!Number.isFinite(minimum) || !Number.isFinite(maximum)) continue;
    if (minimum <= longestMm && longestMm <= maximum) return bracket;
  }
  return null;
}

export function measureArtworkEnabled(field: any): boolean {
  return Boolean(field?.measureArtwork);
}

export function sizeIncludesBorder(field: any): boolean {
  if (field?.sizeIncludesBorder == null) return true;
  return Boolean(field.sizeIncludesBorder);
}

export function uploadAspectLocked(field: any, aspectRatio?: number | null): boolean {
  if (!(Number(aspectRatio) > 0)) return false;
  if (field?.aspectRatioLock === false) return false;
  return true;
}

export function measurementAspectRatio(
  measurement: ArtworkMeasurement | null | undefined,
): number | null {
  const ratio = Number(measurement?.aspectRatio);
  if (ratio > 0) return ratio;
  const width = Number(measurement?.widthPx);
  const height = Number(measurement?.heightPx);
  if (width > 0 && height > 0) return width / height;
  return null;
}

function bound(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function uploadSizeBounds(field: any) {
  return {
    widthMin: bound(field?.widthFieldMin),
    widthMax: bound(field?.widthFieldMax),
    heightMin: bound(field?.heightFieldMin),
    heightMax: bound(field?.heightFieldMax),
  };
}

function roundMm(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function snapStep(value: number, stepMm?: number | null): number {
  const step = Number(stepMm);
  if (!(step > 0) || !Number.isFinite(value)) return value;
  return Math.round(value / step) * step;
}

/** Keep Width x Height linked to the measured ratio and inside the field bounds. */
export function fitUploadSize(args: {
  widthMm: number;
  heightMm: number;
  changed: 'width' | 'height';
  lock: boolean;
  aspectRatio?: number | null;
  widthMin?: number | null;
  widthMax?: number | null;
  heightMin?: number | null;
  heightMax?: number | null;
  stepMm?: number | null;
}): { widthMm: number; heightMm: number } {
  let widthMm = snapStep(args.widthMm, args.stepMm);
  let heightMm = snapStep(args.heightMm, args.stepMm);
  if (args.lock && Number(args.aspectRatio) > 0) {
    const fitted = clampWithAspectRatio({
      widthMm,
      heightMm,
      changed: args.changed,
      aspectRatio: Number(args.aspectRatio),
      widthMin: args.widthMin,
      widthMax: args.widthMax,
      heightMin: args.heightMin,
      heightMax: args.heightMax,
    });
    return { widthMm: roundMm(fitted.widthMm), heightMm: roundMm(fitted.heightMm) };
  }
  return {
    widthMm: roundMm(clamp(widthMm, args.widthMin, args.widthMax)),
    heightMm: roundMm(clamp(heightMm, args.heightMin, args.heightMax)),
  };
}

function sizeFitsBounds(
  widthMm: number,
  heightMm: number,
  bounds: ReturnType<typeof uploadSizeBounds>,
): boolean {
  if (!(widthMm > 0) || !(heightMm > 0)) return false;
  if (bounds.widthMin != null && widthMm < bounds.widthMin) return false;
  if (bounds.widthMax != null && widthMm > bounds.widthMax) return false;
  if (bounds.heightMin != null && heightMm < bounds.heightMin) return false;
  if (bounds.heightMax != null && heightMm > bounds.heightMax) return false;
  return true;
}

/** Pick a starting size from the measured ratio, field bounds, and brackets. */
export function defaultUploadSize(args: {
  aspectRatio: number;
  field: any;
  preferredWidthMm?: number | null;
}): { widthMm: number; heightMm: number } | null {
  const ratio = Number(args.aspectRatio);
  if (!(ratio > 0)) return null;
  const bounds = uploadSizeBounds(args.field);
  const preferred = Number(args.preferredWidthMm);
  let widthMm = preferred > 0 ? preferred : (bounds.widthMax || 50);
  let heightMm = widthMm / ratio;
  const fitted = fitUploadSize({
    widthMm,
    heightMm,
    changed: 'width',
    lock: true,
    aspectRatio: ratio,
    stepMm: args.field?.areaStep,
    ...bounds,
  });
  widthMm = fitted.widthMm;
  heightMm = fitted.heightMm;
  const brackets = args.field?.sizeBrackets || [];
  if (brackets.length && !matchSizeBracket(brackets, longestSideMm(widthMm, heightMm))) {
    const ordered = [...brackets].sort(
      (a: any, b: any) => (Number(a.position) || 0) - (Number(b.position) || 0),
    );
    for (const bracket of ordered) {
      const target = Number(bracket.maxMm) || Number(bracket.minMm);
      if (!(target > 0)) continue;
      const nextWidth = ratio >= 1 ? target : target * ratio;
      const nextHeight = nextWidth / ratio;
      const candidate = fitUploadSize({
        widthMm: nextWidth,
        heightMm: nextHeight,
        changed: 'width',
        lock: true,
        aspectRatio: ratio,
        stepMm: args.field?.areaStep,
        ...bounds,
      });
      if (
        sizeFitsBounds(candidate.widthMm, candidate.heightMm, bounds) &&
        matchSizeBracket(brackets, longestSideMm(candidate.widthMm, candidate.heightMm))
      ) {
        return candidate;
      }
    }
  }
  return sizeFitsBounds(widthMm, heightMm, bounds) ? { widthMm, heightMm } : fitted;
}

export function uploadSizeError(
  field: any,
  value: unknown,
  options?: { aspectRatio?: number | null; requireSize?: boolean },
): string | null {
  if (!measureArtworkEnabled(field)) return null;
  const size = parseUploadSize(value);
  if (!size) {
    return options?.requireSize === false
      ? null
      : 'Enter a width and height in millimetres for this upload.';
  }
  const bounds = uploadSizeBounds(field);
  if (bounds.widthMin != null && size.widthMm < bounds.widthMin) {
    return 'Width is below the minimum.';
  }
  if (bounds.widthMax != null && size.widthMm > bounds.widthMax) {
    return 'Width is above the maximum.';
  }
  if (bounds.heightMin != null && size.heightMm < bounds.heightMin) {
    return 'Height is below the minimum.';
  }
  if (bounds.heightMax != null && size.heightMm > bounds.heightMax) {
    return 'Height is above the maximum.';
  }
  const brackets = field?.sizeBrackets || [];
  if (
    brackets.length &&
    !matchSizeBracket(brackets, longestSideMm(size.widthMm, size.heightMm))
  ) {
    return 'That size is outside the available size brackets.';
  }
  if (
    options?.aspectRatio &&
    uploadAspectLocked(field, options.aspectRatio) &&
    !aspectRatioMatches(size.widthMm, size.heightMm, options.aspectRatio)
  ) {
    return 'Dimensions do not match the artwork aspect ratio.';
  }
  return null;
}

export function apiBase(apiUrl?: string): string {
  const base = String(apiUrl || '');
  return base.endsWith('/') ? base : `${base}/`;
}

export function isUnmeasurableResponse(status: number, body: any): boolean {
  const code = String(body?.code || body?.error || '');
  return status === 400 && (
    code === ARTWORK_MEASURE_FAILED ||
    /cannot be measured/i.test(String(body?.message || ''))
  );
}

export async function postJson(url: string, payload: Record<string, unknown>) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

export function uploadDisplayHelpers(field: any) {
  const areaUnit = (field?.areaUnit || 'mm') as AreaUnit;
  const modality: DisplayModality = defaultModalityForAreaUnit(areaUnit);
  return {
    areaUnit,
    modality,
    unit: unitLabel(modality, areaUnit),
    toDisplay: (mm: number) => mmToDisplay(mm, modality, areaUnit),
    toMm: (value: number) => displayToMm(value, modality, areaUnit),
  };
}
