import { costsAtQuantity } from './quantityAdjustedCosts';

export const EMBROIDERY = 16;
export const MIN_EMBROIDERY_DPI = 100;

export interface EmbroideryValue {
  text?: string;
  widthMm?: number;
  heightMm?: number;
  /** Thread colours the buyer chose. One per detected source colour. */
  colours?: string[];
  /** Colours measured from the artwork. Stays put while the buyer recolours. */
  sourceColours?: string[];
  coverage?: number;
  pixelWidth?: number;
  pixelHeight?: number;
}

export function embroideryHex(value: string): string {
  const text = String(value || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(text)) {
    return `#${text.split('').map((part) => part + part).join('')}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(text)) return `#${text.toUpperCase()}`;
  return '#111111';
}

/** Absent, null, and true keep the height and width inputs visible. */
export function embroideryShowsSize(
  field: { showEmbroiderySize?: boolean | null } | null | undefined,
): boolean {
  return field?.showEmbroiderySize !== false;
}

export function parseEmbroideryValue(value: any): EmbroideryValue | null {
  if (value == null || value === '') return null;
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function embroideryValueJson(value: EmbroideryValue): string {
  return JSON.stringify(value);
}

export function roundMm(value: number): number {
  return Math.round(value * 10) / 10;
}

export function fitEmbroiderySize({
  width,
  height,
  changed,
  maxWidth,
  maxHeight,
  lock,
  ratio,
}: {
  width?: number;
  height?: number;
  changed?: 'width' | 'height';
  maxWidth?: number | null;
  maxHeight?: number | null;
  lock: boolean;
  ratio?: number | null;
}): { width?: number; height?: number } {
  let nextWidth = width;
  let nextHeight = height;
  if (lock && ratio && ratio > 0) {
    if (changed === 'width' && nextWidth) nextHeight = nextWidth / ratio;
    if (changed === 'height' && nextHeight) nextWidth = nextHeight * ratio;
  }
  if (!(nextWidth && nextHeight && nextWidth > 0 && nextHeight > 0)) {
    return { width: nextWidth, height: nextHeight };
  }
  if (lock) {
    let scale = 1;
    if (maxWidth && nextWidth > maxWidth) scale = Math.min(scale, maxWidth / nextWidth);
    if (maxHeight && nextHeight > maxHeight) scale = Math.min(scale, maxHeight / nextHeight);
    if (scale < 1) {
      nextWidth *= scale;
      nextHeight *= scale;
    }
  } else {
    if (maxWidth && nextWidth > maxWidth) nextWidth = maxWidth;
    if (maxHeight && nextHeight > maxHeight) nextHeight = maxHeight;
  }
  return { width: roundMm(nextWidth), height: roundMm(nextHeight) };
}

export function effectiveDpi(pixels?: number, mm?: number): number | null {
  if (!pixels || !mm || mm <= 0) return null;
  return pixels / (mm / 25.4);
}

export function embroideryQualityWarning(value: EmbroideryValue | null): string | null {
  if (!value) return null;
  const dpiW = effectiveDpi(value.pixelWidth, value.widthMm);
  const dpiH = effectiveDpi(value.pixelHeight, value.heightMm);
  const values = [dpiW, dpiH].filter((item): item is number => item != null);
  if (!values.length) return null;
  const dpi = Math.round(Math.min(...values));
  if (dpi >= MIN_EMBROIDERY_DPI) return null;
  return `Low quality at this size (${dpi} dpi). Upload a larger image, or reduce the size.`;
}

export function embroiderySummary(value: any): string {
  const parsed = parseEmbroideryValue(value);
  if (!parsed) return value ? String(value) : '';
  const parts: string[] = [];
  if (parsed.text) parts.push(String(parsed.text));
  if (parsed.widthMm && parsed.heightMm) {
    parts.push(`${parsed.widthMm} × ${parsed.heightMm} mm`);
  }
  const colours = parsed.colours?.length || 0;
  if (colours) parts.push(colours === 1 ? '1 colour' : `${colours} colours`);
  return parts.join(' · ');
}

export function variationValuePath(formValues: any, fieldId: number): string | null {
  const independent = formValues?.variations || [];
  const top = independent.findIndex(
    (variation: any) => Number(variation?.variationField?.id) === Number(fieldId)
  );
  if (top >= 0) return `variations.${top}.value`;
  const groups = formValues?.variationsGroups || [];
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    const variations = groups[groupIndex]?.variations || [];
    const index = variations.findIndex(
      (variation: any) => Number(variation?.variationField?.id) === Number(fieldId)
    );
    if (index >= 0) return `variationsGroups.${groupIndex}.variations.${index}.value`;
  }
  return null;
}

export function embroideryMillimetres(
  widthPx: number,
  heightPx: number,
  template: any,
): { widthMm: number; heightMm: number } | null {
  const artW = Number(template?.width);
  const artH = Number(template?.height);
  const realW = Number(template?.widthMm);
  const realH = Number(template?.heightMm);
  if (!(artW > 0 && artH > 0 && realW > 0 && realH > 0)) return null;
  if (!(widthPx > 0 && heightPx > 0)) return null;
  return {
    widthMm: roundMm((widthPx / artW) * realW),
    heightMm: roundMm((heightPx / artH) * realH),
  };
}

export function embroideryPixels(
  widthMm: number,
  heightMm: number,
  template: any,
): { width: number; height: number } | null {
  const artW = Number(template?.width);
  const artH = Number(template?.height);
  const realW = Number(template?.widthMm);
  const realH = Number(template?.heightMm);
  if (!(artW > 0 && artH > 0 && realW > 0 && realH > 0)) return null;
  if (!(widthMm > 0 && heightMm > 0)) return null;
  return {
    width: (widthMm / realW) * artW,
    height: (heightMm / realH) * artH,
  };
}

export interface EmbroideryCostEstimate {
  onceOffCost: number;
  unitCost: number;
}

export interface EmbroideryCostOptions {
  /** Uploaded artwork. A file with an id counts as a design. */
  variationFiles?: unknown;
  /** Explicit colour count, including 0, wins over the saved colour list. */
  colourCount?: number | null;
  /** Overrides coverage stored on the value. */
  coverage?: number | null;
  /**
   * Quantity used for digitizing, stitch, and colour discount tiers.
   * Omitted quantities are priced as 1.
   */
  quantity?: number;
}

/** Same file check as pricing selections: an id or nested file means artwork is attached. */
function embroideryArtworkPresent(files: unknown): boolean {
  if (!Array.isArray(files)) return false;
  return files.some((file) => file && (file.id || file.file));
}

function pricedComponent(
  field: any,
  costKey: string,
  unitKey: string,
  costGroupKey: string,
  unitGroupKey: string,
  quantity: number,
) {
  return costsAtQuantity(
    {
      variationCost: field?.[costKey] || 0,
      variationUnitCost: field?.[unitKey] || 0,
      variationCostDiscountGroup: field?.[costGroupKey] ?? null,
      variationUnitCostDiscountGroup: field?.[unitGroupKey] ?? null,
    },
    quantity,
  );
}

/**
 * Live once-off and per-unit cost for an Embroidery field.
 *
 * Matches `@merchi/sdk` `embroideryCostFactor`: no charge until the design has
 * a size, coverage, and wording, artwork, or at least one colour; stitch count
 * is width × height × coverage × density (default 2.5) per thousand stitches;
 * digitizing, stitch, and colour rates (including negative digitizing offsets
 * and their discount tiers) are added together.
 */
export function estimateEmbroideryCosts(
  variationField: any,
  value: any,
  options: EmbroideryCostOptions = {},
): EmbroideryCostEstimate {
  const zeros = { onceOffCost: 0, unitCost: 0 };
  const parsed = parseEmbroideryValue(value);
  const width = Number(parsed?.widthMm);
  const height = Number(parsed?.heightMm);
  const coverage = Number(options.coverage ?? parsed?.coverage);
  const savedColours = parsed?.colours;
  const colourCount = Number(
    options.colourCount ?? (Array.isArray(savedColours) ? savedColours.length : 0),
  );
  const hasDesign =
    Boolean(String(parsed?.text || '').trim()) ||
    embroideryArtworkPresent(options.variationFiles) ||
    colourCount > 0;
  if (!(width > 0) || !(height > 0) || !(coverage > 0) || !hasDesign) return zeros;

  const density = Number(variationField?.stitchDensity) > 0
    ? Number(variationField.stitchDensity)
    : 2.5;
  const thousands = Math.round(width * height * coverage * density) / 1000;
  const requestedQuantity = Number(options.quantity);
  const quantity = Number.isFinite(requestedQuantity) ? requestedQuantity : 1;
  const field = variationField || {};
  const digitizing = costsAtQuantity(field, quantity);
  const stitch = pricedComponent(
    field,
    'stitchVariationCost',
    'stitchVariationUnitCost',
    'stitchVariationCostDiscountGroup',
    'stitchVariationUnitCostDiscountGroup',
    quantity,
  );
  const colour = pricedComponent(
    field,
    'colourVariationCost',
    'colourVariationUnitCost',
    'colourVariationCostDiscountGroup',
    'colourVariationUnitCostDiscountGroup',
    quantity,
  );
  return {
    onceOffCost:
      digitizing.onceOffCost +
      stitch.onceOffCost * thousands +
      colour.onceOffCost * colourCount,
    unitCost:
      digitizing.unitCost +
      stitch.unitCost * thousands +
      colour.unitCost * colourCount,
  };
}
