/** File Upload artwork measurement helpers shared by pricing and forms.
 * Sizes on the variation value are always millimetres.
 */

export const ARTWORK_ASPECT_TOLERANCE = 0.02;

export interface UploadSize {
  widthMm: number;
  heightMm: number;
}

export interface SizeBracketLike {
  id?: number | null;
  originalId?: number | null;
  position?: number | null;
  minMm?: number | null;
  maxMm?: number | null;
  archived?: unknown;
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
    /* istanbul ignore next -- JSON starting with `{` always parses to an object. */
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

/** Return width and height when both dimensions are positive millimetres. */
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

export function shapeModeLabel(value: unknown): string | null {
  const data = parseUploadValue(value);
  const mode = String(data?.shapeMode || '').toLowerCase();
  if (mode === 'cutout') return 'Cutout';
  if (mode === 'silhouette') return 'Silhouette';
  return null;
}

/** Human label for a File Upload value, including shape and size. */
export function uploadValueLabel(value: unknown): string | null {
  const parts: string[] = [];
  const shape = shapeModeLabel(value);
  if (shape) parts.push(shape);
  const size = parseUploadSize(value);
  if (size) parts.push(uploadSizeLabel(size.widthMm, size.heightMm));
  return parts.length ? parts.join(', ') : null;
}

/** Keep existing keys (including shape ids) and write millimetre size. */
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

function bracketSortKey(bracket: SizeBracketLike): [number, number, number] {
  return [
    Number(bracket.position) || 0,
    Number(bracket.minMm) || 0,
    Number(bracket.id) || 0,
  ];
}

export function activeSizeBrackets<T extends SizeBracketLike>(
  brackets: T[] | null | undefined,
): T[] {
  return (brackets || [])
    .filter((bracket) => bracket && (bracket as any).archived == null)
    .slice()
    .sort((a, b) => {
      const left = bracketSortKey(a);
      const right = bracketSortKey(b);
      return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
    });
}

/** First bracket by position whose inclusive min/max contains the longest side. */
export function matchSizeBracket<T extends SizeBracketLike>(
  brackets: T[] | null | undefined,
  longestMm: number,
): T | null {
  if (!Number.isFinite(longestMm)) return null;
  for (const bracket of activeSizeBrackets(brackets)) {
    const minimum = Number(bracket.minMm);
    const maximum = Number(bracket.maxMm);
    if (!Number.isFinite(minimum) || !Number.isFinite(maximum)) continue;
    if (minimum <= longestMm && longestMm <= maximum) return bracket;
  }
  return null;
}
