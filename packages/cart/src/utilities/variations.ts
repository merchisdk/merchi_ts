import { formatAreaSummary, localePrefersImperial } from './area';

export enum FieldType {
  TEXT_INPUT = 1,
  SELECT = 2,
  FILE_UPLOAD = 3,
  TEXT_AREA = 4,
  NUMBER_INPUT = 5,
  CHECKBOX = 6,
  RADIO = 7,
  FIELD_INSTRUCTIONS = 8,
  IMAGE_SELECT = 9,
  COLOUR_PICKER = 10,
  COLOUR_SELECT = 11,
  TURNAROUND_TIME = 12,
  COLOUR_EXTRACT = 13,
  AREA = 14,
  EMBROIDERY = 16,
}


export function isSelectable(fieldType: number) {
  return [
    FieldType.SELECT,
    FieldType.CHECKBOX,
    FieldType.RADIO,
    FieldType.IMAGE_SELECT,
    FieldType.COLOUR_SELECT,
    FieldType.COLOUR_EXTRACT,
  ].includes(fieldType);
}

function concatinatedSelectedOptionValues(variation: any) {
  const { selectableOptions, value } = variation;
  const optionIds = value ? value.split(',') : [];
  const optionIdsLength = optionIds.length - 1;
  let option
  let i = 0;
  let val = '';
  for (i; i < optionIds.length; i++) {
    option = selectableOptions.find(
      (o: any) => String(o.optionId) === String(optionIds[i]));
    val += option ? option.value : '';
    if (optionIdsLength > i) {
      val += ', ';
    }
  }
  return val;
}

function uploadMeasureLabel(value: any): string | null {
  if (value == null || value === '') return null;
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    if (!parsed || typeof parsed !== 'object') return null;
    const parts: string[] = [];
    const mode = String(parsed.shapeMode || '').toLowerCase();
    if (mode === 'cutout') parts.push('Cutout');
    if (mode === 'silhouette') parts.push('Silhouette');
    const widthMm = Number(parsed.widthMm);
    const heightMm = Number(parsed.heightMm);
    if (widthMm > 0 && heightMm > 0) {
      parts.push(`${widthMm} x ${heightMm} mm`);
    }
    return parts.length ? parts.join(', ') : null;
  } catch {
    return null;
  }
}

export function valueString(variation: any) {
  const {
    variationField: field,
    variationFiles,
    value,
  } = variation;
  if (isSelectable(field.fieldType)) {
    return concatinatedSelectedOptionValues(variation);
  } else if (
    (field.fieldType === FieldType.FILE_UPLOAD ||
      field.fieldType === FieldType.COLOUR_EXTRACT) &&
    variationFiles
  ) {
    if (field.fieldType === FieldType.COLOUR_EXTRACT) {
      const colours = concatinatedSelectedOptionValues(variation);
      const fileLabel =
        variationFiles.length > 1 ? 'uploaded files' : 'uploaded file';
      return colours ? `${fileLabel} (${colours})` : fileLabel;
    }
    const fileLabel =
      variationFiles.length > 1 ? 'uploaded files' : 'uploaded file';
    if (field.measureArtwork) {
      const sizeLabel = uploadMeasureLabel(value);
      return sizeLabel ? `${fileLabel}, ${sizeLabel}` : fileLabel;
    }
    return fileLabel;
  } else if (field.fieldType === FieldType.EMBROIDERY) {
    try {
      const parsed = JSON.parse(String(value || ''));
      const parts = [];
      if (parsed?.text) parts.push(parsed.text);
      if (parsed?.widthMm && parsed?.heightMm) {
        parts.push(`${parsed.widthMm} × ${parsed.heightMm} mm`);
      }
      if (Array.isArray(parsed?.colours) && parsed.colours.length) {
        parts.push(
          parsed.colours.length === 1 ? '1 colour' : `${parsed.colours.length} colours`
        );
      }
      if (parts.length) return parts.join(' · ');
    } catch {
      // Fall through to the raw value.
    }
    return value;
  } else if (field.fieldType === FieldType.AREA) {
    return (
      formatAreaSummary(
        value,
        localePrefersImperial() ? 'imperial' : 'metric',
        field.areaUnit || 'mm'
      ) || value
    );
  }
  return value;
}
