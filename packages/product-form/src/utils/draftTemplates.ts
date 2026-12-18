import {
  BLANK_TEMPLATE_ID,
  DEFAULT_ARTBOARD,
  DraftArtworkRole,
  DraftCanvasObject,
  DraftCanvasObjectType,
  DraftCanvasState,
  DraftEditorPermissions,
  DraftFieldBinding,
  DraftKnockoutOptions,
  FieldType,
} from './types';
import {
  DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
  knockoutBindingForFields,
  knockoutHasRelief,
  knockoutOptionsFromObject,
  readKnockoutReliefNumbers,
  resolveKnockoutRelief,
} from './imageKnockout';
import { DEFAULT_DEBOSS_INSIDE_BLEND } from './engravedEffect';
import { DEFAULT_DRAFT_FONT, cssFontFamily } from './draftFonts';
import { embroideryPixels, parseEmbroideryValue } from './embroidery';
import { productHasGroups } from './products';
import { pantoneByCode } from './pantoneColours';
import { colourPickerList } from './colourRepeat';
import { fieldAllowsPatternRepeat } from './patternRepeat';
import { faceKey } from './previewSize';
import { artworkImageSrc, parseShapeChoice } from './shapeTemplate';

function templateFaceRank(template: any): number {
  const key = faceKey(template?.name);
  if (key === 'front') return 0;
  if (key === 'back') return 1;
  return 2;
}

function compareVisibleTemplates(a: any, b: any): number {
  const rankDiff = templateFaceRank(a) - templateFaceRank(b);
  if (rankDiff !== 0) return rankDiff;
  return Number(a?.id) - Number(b?.id);
}

export function productHasDraftTemplates(product: any): boolean {
  return Array.isArray(product?.draftTemplates) && product.draftTemplates.length > 0;
}

export function productAllowsClientDesign(product: any): boolean {
  return Boolean(
    product?.needsDrafting
    && product?.allowClientDraftContribution,
  );
}

export function productHasVariationGroups(product: any): boolean {
  return productHasGroups(product);
}

export function designGroupCount(product: any, formValues: any): number {
  if (!productHasVariationGroups(product)) return 1;
  const groups = formValues?.variationsGroups;
  return Array.isArray(groups) && groups.length > 0 ? groups.length : 1;
}

export function parseSelectedOptionIds(value: any): number[] {
  if (value === undefined || value === null || value === '') return [];
  return String(value)
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => !isNaN(n));
}

export function selectedOptionIdsFromVariations(variations: any[]): Set<number> {
  const ids = new Set<number>();
  for (const variation of variations || []) {
    for (const id of parseSelectedOptionIds(variation?.value)) {
      ids.add(id);
    }
  }
  return ids;
}

export function isTemplateVisible(
  template: any,
  selectedOptionIds: Set<number>,
): boolean {
  const required = template?.selectedByVariationFieldOptions;
  if (!Array.isArray(required) || required.length === 0) return true;
  return required.every((opt: any) => opt?.id && selectedOptionIds.has(opt.id));
}

export function visibleTemplatesForGroup(
  product: any,
  independentVariations: any[],
  groupVariations: any[],
): any[] {
  const selected = selectedOptionIdsFromVariations([
    ...(independentVariations || []),
    ...(groupVariations || []),
  ]);
  return (product?.draftTemplates || [])
    .filter((template: any) => isTemplateVisible(template, selected))
    .slice()
    .sort(compareVisibleTemplates);
}

export function blankTemplate(product?: any) {
  const fromProduct = Number(product?.draftTemplates?.[0]?.width)
    || Number(product?.featureImage?.width)
    || DEFAULT_ARTBOARD.width;
  const height = Number(product?.draftTemplates?.[0]?.height)
    || Number(product?.featureImage?.height)
    || DEFAULT_ARTBOARD.height;
  return {
    id: BLANK_TEMPLATE_ID,
    name: 'Artwork',
    width: fromProduct,
    height,
    file: null,
    editedByVariationFields: [],
    selectedByVariationFieldOptions: [],
  };
}

export function templatesForGroup(
  product: any,
  independentVariations: any[],
  groupVariations: any[],
): any[] {
  const visible = visibleTemplatesForGroup(
    product,
    independentVariations,
    groupVariations,
  );
  return visible.length ? visible : [blankTemplate(product)];
}

function templateHasFile(template: any): boolean {
  const file = template?.file;
  if (!file) return false;
  return Boolean(
    file.id
    || file.downloadUrl
    || file.cachedDownloadUrl
    || file.viewUrl
    || file.cachedViewUrl,
  );
}

function uniqueFileTemplates(templates: any[]): any[] {
  const seen = new Set<string>();
  const result: any[] = [];
  for (const template of templates) {
    if (!templateHasFile(template)) continue;
    const file = template.file || {};
    const key = template?.id != null
      ? `id:${template.id}`
      : `file:${file.id || file.downloadUrl || file.viewUrl}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(template);
  }
  return result;
}

/** Blank templates the customer can download for the options currently selected. */
export function downloadableDraftTemplates(product: any, formValues: any): any[] {
  const independent = formValues?.variations || [];
  const groups = productHasVariationGroups(product)
    && Array.isArray(formValues?.variationsGroups)
    && formValues.variationsGroups.length
    ? formValues.variationsGroups
    : [{}];
  const matched: any[] = [];
  for (const group of groups) {
    matched.push(...visibleTemplatesForGroup(
      product,
      independent,
      group?.variations || [],
    ));
  }
  if (matched.length) return uniqueFileTemplates(matched);
  return uniqueFileTemplates(product?.draftTemplates || []);
}

export function canvasKindForField(field: any): DraftCanvasObjectType | null {
  if (parseInt(String(field?.fieldType), 10) === FieldType.EMBROIDERY) {
    return field?.embroideryInputMode === 'text' ? 'text' : 'image';
  }
  return canvasKindForFieldType(field?.fieldType);
}

export function canvasKindForFieldType(
  fieldType: any,
): DraftCanvasObjectType | null {
  switch (parseInt(String(fieldType), 10)) {
    case FieldType.TEXT_INPUT:
    case FieldType.TEXT_AREA:
    case FieldType.NUMBER_INPUT:
    case FieldType.SELECT:
    case FieldType.RADIO:
    case FieldType.CHECKBOX:
      return 'text';
    case FieldType.FILE_UPLOAD:
    case FieldType.IMAGE_SELECT:
      return 'image';
    case FieldType.COLOUR_PICKER:
    case FieldType.COLOUR_SELECT:
    case FieldType.COLOUR_EXTRACT:
    case FieldType.PANTONE_COLOUR_SELECT:
      return 'rect';
    default:
      return null;
  }
}

function optionById(variation: any, id: number): any | undefined {
  const fromSelectable = (variation?.selectableOptions || []).find(
    (option: any) => option.optionId === id || option.id === id
  );
  if (fromSelectable) return fromSelectable;
  return (variation?.variationField?.options || []).find(
    (option: any) => option.id === id || option.optionId === id
  );
}

export function variationCanvasContent(variation: any): {
  kind: DraftCanvasObjectType | null;
  text?: string;
  src?: string;
  fill?: string;
} {
  const field = variation?.variationField;
  const kind = canvasKindForField(field);
  if (!kind) return { kind: null };

  const type = parseInt(String(field.fieldType), 10);

  if (type === FieldType.EMBROIDERY) {
    const parsed = parseEmbroideryValue(variation?.value);
    if (kind === 'image') {
      const file = (variation?.variationFiles || [])[0];
      return { kind, src: file?.viewUrl || file?.cachedViewUrl || '' };
    }
    return { kind, text: parsed?.text || '' };
  }

  if (kind === 'text') {
    if (
      type === FieldType.SELECT
      || type === FieldType.RADIO
      || type === FieldType.CHECKBOX
    ) {
      const names = parseSelectedOptionIds(variation.value)
        .map((id) => optionById(variation, id)?.value)
        .filter(Boolean);
      return { kind, text: names.join(', ') };
    }
    return {
      kind,
      text: variation?.value != null && variation.value !== ''
        ? String(variation.value)
        : '',
    };
  }

  if (kind === 'image') {
    if (type === FieldType.FILE_UPLOAD) {
      const file = (variation?.variationFiles || [])[0];
      return {
        kind,
        src: file?.viewUrl || file?.cachedViewUrl || '',
      };
    }
    const ids = parseSelectedOptionIds(variation.value);
    const option = ids.length ? optionById(variation, ids[0]) : null;
    const file = option?.linkedFile;
    return { kind, src: file?.viewUrl || file?.cachedViewUrl || '' };
  }

  if (type === FieldType.COLOUR_PICKER) {
    const list = colourPickerList(variation?.value);
    if (list) return { kind, fill: list[0] || '#000000' };
    return { kind, fill: normaliseCssColour(variation?.value) || '#000000' };
  }
  if (type === FieldType.PANTONE_COLOUR_SELECT && field?.allowAllPantones) {
    return { kind, fill: pantoneByCode(variation?.value)?.hex || '#cccccc' };
  }
  const ids = parseSelectedOptionIds(variation.value);
  const option = ids.length ? optionById(variation, ids[0]) : null;
  const selected = (variation?.selectedOptions || [])[0];
  return {
    kind,
    fill: normaliseCssColour(
      option?.colour,
      selected?.colour,
      option?.value,
      selected?.value,
      variation?.value,
    ),
  };
}

const HEX_COLOUR = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const CSS_FUNCTION_COLOUR = /^(rgba?|hsla?)\(/i;

export function normaliseCssColour(...candidates: any[]): string | undefined {
  for (const value of candidates) {
    if (value == null || value === '') continue;
    const raw = String(value).trim();
    if (!raw || /^\d+$/.test(raw)) continue;
    if (HEX_COLOUR.test(raw)) {
      if (raw.length === 4) {
        return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`;
      }
      return raw;
    }
    if (CSS_FUNCTION_COLOUR.test(raw)) return raw;
    if (/^[a-z][a-z\s-]{2,}$/i.test(raw)) return raw;
  }
  return undefined;
}

export function linkedVariationsForTemplate(
  template: any,
  variations: any[],
): any[] {
  const linkedIds = new Set(
    (template?.editedByVariationFields || [])
      .map((field: any) => field?.id)
      .filter((id: any) => id != null)
  );
  if (!linkedIds.size) return [];
  return (variations || []).filter((variation) =>
    linkedIds.has(variation?.variationField?.id)
  );
}

export function variationsForGroup(
  formValues: any,
  groupIndex: number,
): any[] {
  const independent = formValues?.variations || [];
  const group = formValues?.variationsGroups?.[groupIndex]?.variations || [];
  return [...independent, ...group];
}

function variationIndex(variations: any[], fieldId: number): number {
  return (variations || []).findIndex(
    (variation: any) => Number(variation?.variationField?.id) === Number(fieldId)
  );
}

export function variationValuePathForGroup(
  formValues: any,
  fieldId: number,
  groupIndex: number,
): string | null {
  const inGroup = variationIndex(
    formValues?.variationsGroups?.[groupIndex]?.variations,
    fieldId,
  );
  if (inGroup >= 0) {
    return `variationsGroups[${groupIndex}].variations[${inGroup}].value`;
  }
  const top = variationIndex(formValues?.variations, fieldId);
  if (top >= 0) return `variations[${top}].value`;
  return null;
}

function colourKey(value: any): string {
  return (normaliseCssColour(value) || '').toLowerCase();
}

function colourOptions(variation: any): any[] {
  const options = variation?.selectableOptions?.length
    ? variation.selectableOptions
    : variation?.variationField?.options || [];
  return options.filter((option: any) => option && option.available !== false && option.isVisible !== false);
}

function optionColour(option: any): string {
  return colourKey(option?.colour || option?.color || option?.value);
}

export function textColourSwatches(variation: any): { colour: string; label: string }[] | null {
  const type = parseInt(String(variation?.variationField?.fieldType), 10);
  if (type !== FieldType.COLOUR_SELECT && type !== FieldType.PANTONE_COLOUR_SELECT) return null;
  if (type === FieldType.PANTONE_COLOUR_SELECT && variation?.variationField?.allowAllPantones) {
    return null;
  }
  const swatches = colourOptions(variation).map((option: any) => {
    const colour = normaliseCssColour(option?.colour || option?.color || option?.value);
    if (!colour || /^\d+$/.test(colour)) return null;
    return { colour, label: String(option?.value || colour) };
  }).filter(Boolean) as { colour: string; label: string }[];
  return swatches.length ? swatches : null;
}

export function colourChoiceFromFill(variation: any, fill: string): { value: string } | null {
  const field = variation?.variationField;
  const type = parseInt(String(field?.fieldType), 10);
  const colour = colourKey(fill);
  if (!field || !colour) return null;

  if (type === FieldType.COLOUR_PICKER) {
    if (colourPickerList(variation?.value)) return null;
    if (colourKey(variation?.value) === colour) return null;
    return { value: colour };
  }

  if (type !== FieldType.COLOUR_SELECT && type !== FieldType.PANTONE_COLOUR_SELECT) return null;
  if (type === FieldType.PANTONE_COLOUR_SELECT && field.allowAllPantones) return null;
  const match = colourOptions(variation).find((option: any) => optionColour(option) === colour);
  const id = match?.optionId ?? match?.id;
  if (id == null) return null;
  const value = String(id);
  if (String(variation?.value ?? '') === value) return null;
  return { value };
}

function isValidBbox(bbox: any): bbox is number[] {
  if (!Array.isArray(bbox) || bbox.length !== 4) return false;
  const [x, y, w, h] = bbox.map(Number);
  return w > 0 && h > 0 && x >= 0 && x <= 1 && y >= 0 && y <= 1;
}

export function regionsForRole(customisationMap: any, role: string): number[][] {
  const regions = customisationMap?.regions;
  if (!Array.isArray(regions)) return [];
  return regions
    .filter((region: any) => region?.role === role && isValidBbox(region.bbox))
    .map((region: any) => region.bbox.map(Number));
}

export function bboxToPixels(
  bbox: number[],
  width: number,
  height: number,
): { x: number; y: number; width: number; height: number } {
  const [x, y, w, h] = bbox;
  return {
    x: x * width,
    y: y * height,
    width: w * width,
    height: h * height,
  };
}

export type PixelBox = { x: number; y: number; width: number; height: number };

export function objectBounds(obj: {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
}): PixelBox {
  const w = (Number(obj.width) || 0) * Math.abs(Number(obj.scaleX) || 1);
  const h = (Number(obj.height) || 0) * Math.abs(Number(obj.scaleY) || 1);
  const rad = ((Number(obj.rotation) || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const signX = (Number(obj.scaleX) || 1) < 0 ? -1 : 1;
  const signY = (Number(obj.scaleY) || 1) < 0 ? -1 : 1;
  const points = [
    [0, 0],
    [w * signX, 0],
    [w * signX, h * signY],
    [0, h * signY],
  ].map(([px, py]) => [
    obj.x + px * cos - py * sin,
    obj.y + px * sin + py * cos,
  ]);
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function shiftInside(start: number, size: number, limitStart: number, limitSize: number): number {
  if (!(size > 0) || !(limitSize > 0)) return 0;
  if (size >= limitSize) {
    return (limitStart + limitSize / 2) - (start + size / 2);
  }
  if (start < limitStart) return limitStart - start;
  if (start + size > limitStart + limitSize) return limitStart + limitSize - (start + size);
  return 0;
}

export function clampOrigin<T extends {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
}>(obj: T, limit: PixelBox): { x: number; y: number } {
  const bounds = objectBounds(obj);
  return {
    x: obj.x + shiftInside(bounds.x, bounds.width, limit.x, limit.width),
    y: obj.y + shiftInside(bounds.y, bounds.height, limit.y, limit.height),
  };
}

export function confineToRegion<T extends {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
}>(obj: T, limit: PixelBox): T {
  const bounds = objectBounds(obj);
  const fit = Math.min(
    1,
    limit.width / Math.max(bounds.width, 1),
    limit.height / Math.max(bounds.height, 1),
  );
  const scaled = fit < 0.999
    ? {
      ...obj,
      scaleX: (Number(obj.scaleX) || 1) * fit,
      scaleY: (Number(obj.scaleY) || 1) * fit,
    }
    : obj;
  const pos = clampOrigin(scaled, limit);
  if (pos.x === obj.x && pos.y === obj.y && scaled === obj) return obj;
  return { ...scaled, x: pos.x, y: pos.y };
}

export function movementRegionRole(
  template: any,
  kind: string,
  preferred?: string,
): 'print_area' | 'text_placeholder' | null {
  const map = template?.customisationMap;
  const prefer = preferred === 'print_area' || preferred === 'text_placeholder' ? preferred : null;
  if (prefer && regionsForRole(map, prefer).length) return prefer;
  if (kind === 'text' && regionsForRole(map, 'text_placeholder').length) return 'text_placeholder';
  if ((kind === 'text' || kind === 'image') && regionsForRole(map, 'print_area').length) return 'print_area';
  return null;
}

export function movementLimitForObject(template: any, obj: any): PixelBox | null {
  if (!obj || obj.type === 'rect') return null;
  const binding = obj.merchiFieldId != null
    ? bindingForField(fieldBindingsFrom(template), obj.merchiFieldId)
    : undefined;
  const extraRole = obj.merchiFieldId == null && obj.type === 'text'
    ? additionalEditorFrom(template).textRegionRole
    : undefined;
  const role = movementRegionRole(
    template,
    obj.type,
    binding?.regionRole || extraRole || obj.regionRole,
  );
  if (!role) return null;
  const boxes = regionsForRole(template?.customisationMap, role);
  const index = Number.isInteger(Number(obj?.regionIndex)) ? Number(obj.regionIndex) : 0;
  const box = boxes[index] || boxes[0];
  if (!box) return null;
  const width = Number(template?.width) || DEFAULT_ARTBOARD.width;
  const height = Number(template?.height) || DEFAULT_ARTBOARD.height;
  return bboxToPixels(box, width, height);
}

export function fieldBindingsFrom(template: any): DraftFieldBinding[] {
  const raw = template?.customisationMap?.fieldBindings;
  if (!Array.isArray(raw)) return [];
  return raw.filter((item: any) => item && item.fieldId != null);
}

export function bindingForField(
  bindings: DraftFieldBinding[],
  fieldId: any,
): DraftFieldBinding | undefined {
  const id = Number(fieldId);
  return bindings.find((item) => Number(item.fieldId) === id);
}

export function bindingsForField(
  bindings: DraftFieldBinding[],
  fieldId: any,
): DraftFieldBinding[] {
  const id = Number(fieldId);
  return bindings.filter((item) => Number(item.fieldId) === id);
}

function bindingRoleForField(
  bindings: DraftFieldBinding[],
  field: any,
): DraftArtworkRole | undefined {
  const kind = canvasKindForField(field);
  const explicit = bindings.filter((item) => item.role && item.role !== 'auto');
  if (!explicit.length) return undefined;
  const prefer = (roles: DraftArtworkRole[]) => {
    for (const role of roles) {
      if (explicit.some((item) => item.role === role)) return role;
    }
    return undefined;
  };
  if (kind === 'image') {
    return prefer(['image_fill', 'image']) || explicit[0].role;
  }
  if (kind === 'text') {
    return prefer(['text_fill', 'text']) || explicit[0].role;
  }
  if (kind === 'rect') {
    return prefer(['text_fill', 'image_fill', 'body_colour_fill']) || explicit[0].role;
  }
  return explicit[0].role;
}

export function fieldHasFillSourceRole(template: any, fieldId: any): boolean {
  return bindingsForField(fieldBindingsFrom(template), fieldId).some(
    (item) => item.role === 'text_fill' || item.role === 'image_fill',
  );
}

export function editorPolicyForField(template: any, fieldId: any): DraftEditorPermissions {
  const editor = bindingForField(fieldBindingsFrom(template), fieldId)?.editor;
  if (!editor || typeof editor !== 'object') return {};
  return editor;
}

export function additionalEditorFrom(template: any): any {
  const raw = template?.customisationMap?.additionalEditor;
  return raw && typeof raw === 'object' ? raw : {};
}

export function editorPolicyForObject(template: any, obj: any): DraftEditorPermissions {
  if (obj?.merchiFieldId != null) return editorPolicyForField(template, obj.merchiFieldId);
  const extra = additionalEditorFrom(template);
  const editor = obj?.type === 'text' ? extra.text : obj?.type === 'image' ? extra.image : null;
  if (!editor || typeof editor !== 'object') return {};
  return editor;
}

export function editorAllows(
  policy: DraftEditorPermissions | undefined,
  key: 'allowRotation' | 'allowScale' | 'allowTextColour' | 'allowTextAlign' | 'allowTextSize',
): boolean {
  return policy?.[key] !== false;
}

export function normaliseAllowedColours(colours: any): string[] {
  if (!Array.isArray(colours)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const colour of colours) {
    const normalised = normaliseCssColour(colour);
    if (!normalised) continue;
    const key = normalised.toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(key)) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(key);
  }
  return result;
}

export function allowedColoursForText(
  template: any,
  textFieldId: any,
  colourFieldId: any,
): string[] {
  const lists = [
    normaliseAllowedColours(editorPolicyForField(template, textFieldId).allowedColours),
    colourFieldId == null
      ? []
      : normaliseAllowedColours(editorPolicyForField(template, colourFieldId).allowedColours),
  ].filter((list) => list.length > 0);
  if (lists.length === 0) return [];
  return lists.slice(1).reduce(
    (current, list) => current.filter((colour) => list.includes(colour)),
    lists[0],
  );
}

export function restrictedColourSwatches(
  swatches: { colour: string; label: string }[] | null,
  allowed: string[],
): { colour: string; label: string }[] | null {
  if (allowed.length === 0) return swatches;
  if (!swatches?.length) {
    return allowed.map((colour) => ({ colour, label: colour }));
  }
  const filtered = swatches.filter((swatch) => (
    allowed.includes(String(swatch.colour || '').toLowerCase())
  ));
  return filtered.length > 0 ? filtered : swatches;
}

function fieldName(field: any): string {
  return String(field?.name || '').toLowerCase();
}

function isColourKind(kind: DraftCanvasObjectType | null): boolean {
  return kind === 'rect';
}

export function inferArtworkRole(
  field: any,
  linkedFields: any[] = [],
): DraftArtworkRole {
  const kind = canvasKindForField(field);
  if (kind === 'image') return 'image';
  if (kind === 'text') return 'text';
  if (!isColourKind(kind)) return 'auto';
  const name = fieldName(field);
  if (/(text|font|letter|copy)/.test(name)) return 'text_fill';
  if (/(wrist|band|base|body|ground|blank)/.test(name)) return 'body_colour_fill';
  const hasText = linkedFields.some(
    (item) => canvasKindForField(item) === 'text'
  );
  return hasText ? 'text_fill' : 'body_colour_fill';
}

export function resolveArtworkRole(
  field: any,
  template: any,
  linkedFields: any[] = [],
): DraftArtworkRole {
  const inferred = inferArtworkRole(field, linkedFields);
  const bindings = bindingsForField(fieldBindingsFrom(template), field?.id);
  if (inferred === 'body_colour_fill') {
    if (bindings.some((item) => item.role === 'text_fill')) return 'body_colour_fill';
    const role = bindingRoleForField(bindings, field);
    if (role && role !== 'auto') return role;
    return 'body_colour_fill';
  }
  const role = bindingRoleForField(bindings, field);
  if (role && role !== 'auto') return role;
  return inferred;
}

export function countsAsBackgroundColour(
  field: any,
  template: any,
  linkedFields: any[] = [],
): boolean {
  const binding = bindingForField(fieldBindingsFrom(template), field?.id);
  const role = binding?.role;
  if (role && role !== 'auto') {
    return role === 'body_colour_fill' && canvasKindForField(field) === 'rect';
  }
  return inferArtworkRole(field, linkedFields) === 'body_colour_fill';
}

export type BodyColourMode = 'segmentation' | 'mix';

export function bodyColourStrategy(template: any): BodyColourMode | null {
  const strategy = template?.customisationMap?.bodyColourStrategy;
  return strategy === 'segmentation' || strategy === 'mix' ? strategy : null;
}

function listedBodyColourModes(value: any): BodyColourMode[] {
  if (!Array.isArray(value)) return [];
  const modes: BodyColourMode[] = [];
  value.forEach((item) => {
    if ((item === 'segmentation' || item === 'mix') && !modes.includes(item)) {
      modes.push(item);
    }
  });
  return modes;
}

/** Styles the product builder turned on. A saved strategy counts when no list is stored. */
export function allowedBodyColourModes(template: any): BodyColourMode[] {
  const listed = listedBodyColourModes(template?.customisationMap?.bodyColourModes);
  if (listed.length) return listed;
  const strategy = bodyColourStrategy(template);
  return strategy ? [strategy] : [];
}

function styleModeFromOptionValue(value: any): BodyColourMode | null {
  const text = String(value || '').toLowerCase();
  if (text.includes('segment')) return 'segmentation';
  if (text.includes('swirl') || /\bmix\b/.test(text)) return 'mix';
  return null;
}

/** A select whose options include both Segmentation and Swirl, such as Band style. */
export function bodyColourStyleChoice(
  variations: any[],
  mode: BodyColourMode,
): { fieldId: number; value: string } | null {
  for (const variation of variations || []) {
    const options = colourOptions(variation);
    const match = options.find((option: any) => styleModeFromOptionValue(option?.value) === mode);
    const fieldId = Number(variation?.variationField?.id);
    const id = match?.optionId ?? match?.id;
    const hasBoth = options.some((option: any) => styleModeFromOptionValue(option?.value) === 'segmentation')
      && options.some((option: any) => styleModeFromOptionValue(option?.value) === 'mix');
    if (!hasBoth || !match || id == null || !Number.isFinite(fieldId)) continue;
    return { fieldId, value: String(id) };
  }
  return null;
}

/** The style selected on the product form, when that field offers both styles. */
export function bodyColourModeFromVariations(variations: any[]): BodyColourMode | null {
  for (const variation of variations || []) {
    if (!bodyColourStyleChoice([variation], 'segmentation')) continue;
    const options = colourOptions(variation);
    const ids = parseSelectedOptionIds(variation?.value);
    const selected = options.find((option: any) => (
      ids.includes(Number(option?.optionId ?? option?.id))
    )) || options.find((option: any) => (
      String(option?.value || '').trim().toLowerCase() === String(variation?.value || '').trim().toLowerCase()
    ));
    return styleModeFromOptionValue(selected?.value);
  }
  return null;
}

/** One colour field holding several colours, such as Band color on Segmented. */
function repeatingColourList(template: any, variations: any[] | null | undefined): boolean {
  const counts = new Map<number, number>();
  backgroundPaints(backgroundColourVariations(template, variations || [])).forEach((paint) => {
    counts.set(paint.fieldId, (counts.get(paint.fieldId) || 0) + 1);
  });
  return Array.from(counts.values()).some((count) => count > 1);
}

export function activeBodyColourMode(
  template: any,
  state?: { bodyColourMode?: string | null } | null,
  variations?: any[] | null,
): BodyColourMode | null {
  const allowed = allowedBodyColourModes(template);
  const fromForm = bodyColourModeFromVariations(variations || []);
  if (!allowed.length) {
    return fromForm && repeatingColourList(template, variations) ? fromForm : null;
  }
  if (fromForm && allowed.includes(fromForm)) return fromForm;
  const chosen = state?.bodyColourMode;
  if ((chosen === 'segmentation' || chosen === 'mix') && allowed.includes(chosen)) {
    return chosen;
  }
  const strategy = bodyColourStrategy(template);
  if (strategy && allowed.includes(strategy)) return strategy;
  return allowed[0];
}

export function backgroundColourVariations(
  template: any,
  variations: any[],
  detached?: Set<number> | number[],
): any[] {
  const detachedIds = detached instanceof Set ? detached : new Set(detached || []);
  const linked = linkedVariationsForTemplate(template, variations);
  const linkedFields = linked.map((variation) => variation?.variationField).filter(Boolean);
  const linkOrder = (template?.editedByVariationFields || [])
    .map((field: any) => Number(field?.id))
    .filter((id: number) => !Number.isNaN(id));
  return linked
    .filter((variation) => {
      const field = variation?.variationField;
      const fieldId = field?.id;
      if (fieldId == null || detachedIds.has(fieldId)) return false;
      return countsAsBackgroundColour(field, template, linkedFields);
    })
    .sort((a, b) => {
      const aIndex = linkOrder.indexOf(Number(a?.variationField?.id));
      const bIndex = linkOrder.indexOf(Number(b?.variationField?.id));
      return (aIndex < 0 ? linkOrder.length : aIndex) - (bIndex < 0 ? linkOrder.length : bIndex);
    });
}

export interface BodyColourPaint {
  fieldId: number;
  index: number;
  name: string;
  fill: string;
  variation: any;
}

export function backgroundPaints(variations: any[]): BodyColourPaint[] {
  const paints: BodyColourPaint[] = [];
  (variations || []).forEach((variation) => {
    const field = variation?.variationField;
    const fieldId = Number(field?.id);
    if (!Number.isFinite(fieldId)) return;
    const type = parseInt(String(field?.fieldType), 10);
    const list = type === FieldType.COLOUR_PICKER ? colourPickerList(variation?.value) : null;
    if (list && list.length) {
      list.forEach((fill, index) => {
        paints.push({
          fieldId,
          index,
          name: list.length > 1
            ? `${field?.name || 'Base colour'} ${index + 1}`
            : String(field?.name || 'Base colour'),
          fill,
          variation,
        });
      });
      return;
    }
    const fill = variationCanvasContent(variation).fill;
    if (!fill) return;
    paints.push({
      fieldId,
      index: 0,
      name: String(field?.name || 'Base colour'),
      fill,
      variation,
    });
  });
  return paints;
}

export interface BodyColourPanel {
  colours: BodyColourPaint[];
  modes: BodyColourMode[];
  mode: BodyColourMode | null;
}

/** One entry per assigned base colour, plus the styles the builder allows. */
export function bodyColourPanel(
  template: any,
  variations: any[],
  state?: DraftCanvasState | null,
): BodyColourPanel | null {
  if (!template) return null;
  const colours = backgroundPaints(
    backgroundColourVariations(template, variations, state?.detachedFieldIds),
  );
  if (colours.length < 2) return null;
  return {
    colours,
    modes: allowedBodyColourModes(template),
    mode: activeBodyColourMode(template, state, variations),
  };
}

export function splitBbox(bbox: number[], count: number): number[][] {
  if (count <= 1) return [bbox];
  const [x, y, w, h] = bbox;
  const alongWidth = w >= h;
  const slices: number[][] = [];
  for (let index = 0; index < count; index += 1) {
    if (alongWidth) {
      const sliceW = w / count;
      slices.push([x + sliceW * index, y, sliceW, h]);
    } else {
      const sliceH = h / count;
      slices.push([x, y + sliceH * index, w, sliceH]);
    }
  }
  return slices;
}

export function bodyColourBounds(template: any): number[] {
  const body = regionsForRole(template?.customisationMap, 'body_colour_fill');
  if (!body.length) {
    const print = regionsForRole(template?.customisationMap, 'print_area');
    return print[0] || [0, 0, 1, 1];
  }
  if (body.length === 1) return body[0];
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  body.forEach(([x, y, w, h]) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + w);
    y1 = Math.max(y1, y + h);
  });
  return [x0, y0, x1 - x0, y1 - y0];
}

/** The part of the template the customer should approve: the band, plus any artwork on it. */
export function approvalPreviewFrame(
  template: any,
  state?: { width?: number; height?: number; objects?: Array<{
    type?: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    rotation?: number;
    scaleX?: number;
    scaleY?: number;
  }> } | null,
): PixelBox {
  const width = Math.max(1, Number(state?.width) || Number(template?.width) || DEFAULT_ARTBOARD.width);
  const height = Math.max(1, Number(state?.height) || Number(template?.height) || DEFAULT_ARTBOARD.height);
  const full = { x: 0, y: 0, width, height };
  const regions = [
    ...regionsForRole(template?.customisationMap, 'body_colour_fill'),
    ...regionsForRole(template?.customisationMap, 'print_area'),
  ];
  const boxes = regions
    .map((bbox) => bboxToPixels(bbox, width, height))
    .filter((box) => box.width > 1 && box.height > 1);
  for (const obj of state?.objects || []) {
    if (!obj || obj.type === 'rect') continue;
    const bounds = objectBounds({
      x: Number(obj.x) || 0,
      y: Number(obj.y) || 0,
      width: Number(obj.width) || 0,
      height: Number(obj.height) || 0,
      rotation: obj.rotation,
      scaleX: obj.scaleX,
      scaleY: obj.scaleY,
    });
    if (bounds.width > 1 && bounds.height > 1) boxes.push(bounds);
  }
  if (!boxes.length) return full;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  boxes.forEach((box) => {
    x0 = Math.min(x0, box.x);
    y0 = Math.min(y0, box.y);
    x1 = Math.max(x1, box.x + box.width);
    y1 = Math.max(y1, box.y + box.height);
  });
  x0 = Math.max(0, Math.floor(x0));
  y0 = Math.max(0, Math.floor(y0));
  x1 = Math.min(width, Math.ceil(x1));
  y1 = Math.min(height, Math.ceil(y1));
  if (x1 - x0 < 2 || y1 - y0 < 2) return full;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function bodyColourSliceBoxes(template: any, count: number): number[][] {
  const body = regionsForRole(template?.customisationMap, 'body_colour_fill');
  if (body.length === count && count > 1) return body;
  return splitBbox(bodyColourBounds(template), count);
}

export function swirlUnit(nx: number, ny: number): number {
  const wave = Math.sin(nx * 6 + Math.sin(ny * 4) * 2) * 0.5
    + Math.sin(ny * 5 + nx * 3) * 0.5;
  return Math.min(1, Math.max(0, (wave + 1) / 2));
}

function channel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function parseCssColour(value: string): [number, number, number] | null {
  const raw = String(value || '').trim();
  const hex = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const text = hex[1].length === 3
      ? hex[1].split('').map((part) => part + part).join('')
      : hex[1];
    return [
      parseInt(text.slice(0, 2), 16),
      parseInt(text.slice(2, 4), 16),
      parseInt(text.slice(4, 6), 16),
    ];
  }
  const rgb = raw.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return null;
}

export function swirlRgb(
  nx: number,
  ny: number,
  colours: Array<[number, number, number]>,
): [number, number, number] {
  if (colours.length <= 1) return colours[0] || [204, 204, 204];
  const position = swirlUnit(nx, ny) * (colours.length - 1);
  const index = Math.min(colours.length - 2, Math.floor(position));
  const fraction = position - index;
  const start = colours[index];
  const end = colours[index + 1];
  return [
    channel(start[0] + (end[0] - start[0]) * fraction),
    channel(start[1] + (end[1] - start[1]) * fraction),
    channel(start[2] + (end[2] - start[2]) * fraction),
  ];
}

export function renderSwirlCanvas(
  width: number,
  height: number,
  fills: string[],
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const colours = fills
    .map((fill) => parseCssColour(fill))
    .filter((colour): colour is [number, number, number] => Boolean(colour));
  if (colours.length < 2) {
    ctx.fillStyle = fills[0] || '#cccccc';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas;
  }
  const image = ctx.createImageData(canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y += 1) {
    const ny = y / Math.max(canvas.height, 1);
    for (let x = 0; x < canvas.width; x += 1) {
      const nx = x / Math.max(canvas.width, 1);
      const [r, g, b] = swirlRgb(nx, ny, colours);
      const offset = (y * canvas.width + x) * 4;
      image.data[offset] = r;
      image.data[offset + 1] = g;
      image.data[offset + 2] = b;
      image.data[offset + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export function hasMultiColourBodyFill(
  state: DraftCanvasState | null | undefined,
): boolean {
  if (!state) return false;
  const swirls = (state.objects || []).filter(
    (obj) => obj.fillStyle === 'swirl' && (obj.fills || []).length > 1,
  );
  const slices = (state.objects || []).filter(
    (obj) => obj.type === 'rect'
      && obj.artworkRole === 'body_colour_fill'
      && obj.fill
      && obj.fillStyle !== 'swirl',
  );
  return swirls.length > 0 || slices.length >= 2;
}

export function paintBodyFillTexture(
  state: DraftCanvasState | null | undefined,
): HTMLCanvasElement | null {
  if (!state || typeof document === 'undefined') return null;
  const swirls = (state.objects || []).filter(
    (obj) => obj.fillStyle === 'swirl' && (obj.fills || []).length > 1,
  );
  const slices = (state.objects || []).filter(
    (obj) => obj.type === 'rect'
      && obj.artworkRole === 'body_colour_fill'
      && obj.fill
      && obj.fillStyle !== 'swirl',
  );
  if (!swirls.length && slices.length < 2) return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(state.width));
  canvas.height = Math.max(1, Math.round(state.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  swirls.forEach((obj) => {
    const pattern = renderSwirlCanvas(obj.width, obj.height, obj.fills || []);
    if (pattern) ctx.drawImage(pattern, obj.x, obj.y, obj.width, obj.height);
  });
  slices.forEach((obj) => {
    ctx.fillStyle = obj.fill || '#cccccc';
    ctx.fillRect(obj.x, obj.y, obj.width, obj.height);
  });
  return canvas;
}

export function inferTextTargetFieldId(
  field: any,
  template: any,
  linkedFields: any[] = [],
): number | undefined {
  const binding = bindingForField(fieldBindingsFrom(template), field?.id);
  if (binding?.targetFieldId != null) return Number(binding.targetFieldId);
  const textField = linkedFields.find(
    (item) => canvasKindForField(item) === 'text' && item?.id != null
  );
  return textField?.id != null ? Number(textField.id) : undefined;
}

export function mergeKnockoutOptions(
  template: any,
  colourFieldId?: number,
  targetFieldId?: number,
): DraftKnockoutOptions {
  const defaults = template?.customisationMap?.knockoutDefaults || {};
  const merged: DraftKnockoutOptions = {
    whiteThreshold: Number.isFinite(Number(defaults.whiteThreshold))
      ? Number(defaults.whiteThreshold)
      : DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
    engravedDepth: Boolean(defaults.engravedDepth),
    relief: defaults.relief,
    ...readKnockoutReliefNumbers(defaults),
    ...(Number.isFinite(Number(defaults.insideBlend))
      ? { insideBlend: Number(defaults.insideBlend) }
      : {}),
    ...(Number.isFinite(Number(defaults.darkenFactor))
      ? { darkenFactor: Number(defaults.darkenFactor) }
      : {}),
    ...(Number.isFinite(Number(defaults.lightenFactor))
      ? { lightenFactor: Number(defaults.lightenFactor) }
      : {}),
  };
  const binding = knockoutBindingForFields(template, colourFieldId, targetFieldId);
  if (!binding?.knockout) return merged;
  if (Number.isFinite(Number(binding.knockout.whiteThreshold))) {
    merged.whiteThreshold = Number(binding.knockout.whiteThreshold);
  }
  if (typeof binding.knockout.engravedDepth === 'boolean') {
    merged.engravedDepth = binding.knockout.engravedDepth;
  }
  if (binding.knockout.relief === 'deboss' || binding.knockout.relief === 'emboss') {
    merged.relief = binding.knockout.relief;
  }
  if (binding.knockout.colourMode === 'auto' || binding.knockout.colourMode === 'flat') {
    merged.colourMode = binding.knockout.colourMode;
  }
  if (Number.isFinite(Number(binding.knockout.insideBlend))) {
    merged.insideBlend = Number(binding.knockout.insideBlend);
  }
  if (Number.isFinite(Number(binding.knockout.darkenFactor))) {
    merged.darkenFactor = Number(binding.knockout.darkenFactor);
  }
  if (Number.isFinite(Number(binding.knockout.lightenFactor))) {
    merged.lightenFactor = Number(binding.knockout.lightenFactor);
  }
  if (typeof binding.knockout.keepImageColours === 'boolean') {
    merged.keepImageColours = binding.knockout.keepImageColours;
  }
  Object.assign(merged, readKnockoutReliefNumbers(binding.knockout));
  if (knockoutHasRelief(merged)) {
    merged.engravedDepth = true;
    if (!merged.colourMode) merged.colourMode = 'auto';
  }
  return merged;
}

export function inferImageTargetFieldId(
  field: any,
  template: any,
  linkedFields: any[] = [],
): number | undefined {
  const fieldId = Number(field?.id);
  const binding = bindingForField(fieldBindingsFrom(template), field?.id);
  if (binding?.role === 'image_fill' && binding?.targetFieldId != null) {
    const targetId = Number(binding.targetFieldId);
    if (canvasKindForField(field) === 'image') return fieldId;
    return targetId;
  }
  const reverse = fieldBindingsFrom(template).find((item) => (
    item.role === 'image_fill'
    && Number(item.targetFieldId) === fieldId
  ));
  if (reverse?.fieldId != null) return Number(reverse.fieldId);
  const imageField = linkedFields.find(
    (item) => canvasKindForField(item) === 'image' && item?.id != null,
  );
  return imageField?.id != null ? Number(imageField.id) : undefined;
}

/** Colour variation that drives knockout fill for an image field, if any. */
export function imageFillSourceFieldId(
  imageFieldId: any,
  template: any,
): number | undefined {
  const binding = bindingForField(fieldBindingsFrom(template), imageFieldId);
  if (binding?.role === 'image_fill' && binding?.targetFieldId != null) {
    return Number(binding.targetFieldId);
  }
  const reverse = fieldBindingsFrom(template).find((item) => (
    item.role === 'image_fill'
    && Number(item.targetFieldId) === Number(imageFieldId)
  ));
  return reverse?.fieldId != null ? Number(reverse.fieldId) : undefined;
}

function cssHexFromRgb(r: number, g: number, b: number): string {
  const byte = (value: number) => Math.min(255, Math.max(0, Math.round(value)))
    .toString(16)
    .padStart(2, '0');
  return `#${byte(r)}${byte(g)}${byte(b)}`;
}

function unitScale(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n !== 0 ? n : 1;
}

export type ArtboardSamplePoint = { x: number; y: number };

export type ArtboardTransform = {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
  offsetX?: number;
  offsetY?: number;
};

/**
 * Konva draws a bitmap as translate(x, y), rotate, scale, then translate(-offset).
 * Local (0, 0) is the bitmap corner before that transform, not the visual top-left
 * once scale is negative or the offset is the center.
 */
export function objectPointToArtboard(
  obj: ArtboardTransform,
  localX: number,
  localY: number,
): ArtboardSamplePoint {
  const scaleX = unitScale(obj.scaleX);
  const scaleY = unitScale(obj.scaleY);
  const offsetX = Number(obj.offsetX) || 0;
  const offsetY = Number(obj.offsetY) || 0;
  const dx = (localX - offsetX) * scaleX;
  const dy = (localY - offsetY) * scaleY;
  const rad = ((Number(obj.rotation) || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: (Number(obj.x) || 0) + dx * cos - dy * sin,
    y: (Number(obj.y) || 0) + dx * sin + dy * cos,
  };
}

/** Mirror horizontally around the bitmap centre so the artwork does not jump. */
export function flipHorizontalAboutCenter<T extends ArtboardTransform>(
  obj: T,
): { x: number; y: number; scaleX: number } {
  const width = Number(obj.width) || 0;
  const height = Number(obj.height) || 0;
  const scaleX = unitScale(obj.scaleX);
  const scaleY = unitScale(obj.scaleY);
  const nextScaleX = -scaleX;
  const offsetX = Number(obj.offsetX) || 0;
  const offsetY = Number(obj.offsetY) || 0;
  const center = objectPointToArtboard(obj, width / 2, height / 2);
  const rad = ((Number(obj.rotation) || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = (width / 2 - offsetX) * nextScaleX;
  const dy = (height / 2 - offsetY) * scaleY;
  return {
    x: center.x - (dx * cos - dy * sin),
    y: center.y - (dx * sin + dy * cos),
    scaleX: nextScaleX,
  };
}

function sampleBodyFillAtPoint(
  state: DraftCanvasState,
  x: number,
  y: number,
  fallback: string,
): string {
  const texture = paintBodyFillTexture(state);
  if (!texture) return fallback;
  const ctx = texture.getContext('2d');
  if (!ctx) return fallback;
  const px = Math.min(texture.width - 1, Math.max(0, Math.round(x)));
  const py = Math.min(texture.height - 1, Math.max(0, Math.round(y)));
  const data = ctx.getImageData(px, py, 1, 1).data;
  return cssHexFromRgb(data[0], data[1], data[2]);
}

/**
 * Band pixels under a logo bitmap.
 *
 * Konva paints that bitmap with scale (a negative scaleX is a flip), rotation,
 * and offset. Copying width by height from (x, y) ignores that transform.
 * Uploads are often stored with the placement width and a scale below 1
 * (print-area fit, or a resize that keeps scale separate from width). The old
 * crop then covers a wider strip of the band than the logo, so segment colours
 * slide to the right and the tail runs off the texture (transparent, seen as black).
 *
 * Stage zoom is a view around the whole artboard. Object x/y are already artboard
 * pixels, matching the band texture, so stage scale is not applied here. If the
 * texture resolution ever differs from the artboard, texture pixels are mapped
 * with texture.width / state.width.
 *
 * The result is in bitmap space (the same pixels renderKnockoutCanvas draws),
 * not in on-canvas pixels. The node scale is applied later, once, at draw time.
 */
export function bandColourSourceForObject(
  state: DraftCanvasState,
  obj: DraftCanvasObject & { offsetX?: number; offsetY?: number },
  width?: number,
  height?: number,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || !hasMultiColourBodyFill(state)) return null;
  const texture = paintBodyFillTexture(state);
  if (!texture) return null;
  const geomW = Math.max(1, Number(width ?? obj.width) || 1);
  const geomH = Math.max(1, Number(height ?? obj.height) || 1);
  const outW = Math.max(1, Math.round(geomW));
  const outH = Math.max(1, Math.round(geomH));
  const crop = document.createElement('canvas');
  crop.width = outW;
  crop.height = outH;
  const ctx = crop.getContext('2d');
  if (!ctx) return null;
  const scaleX = unitScale(obj.scaleX);
  const scaleY = unitScale(obj.scaleY);
  const rotation = Number(obj.rotation) || 0;
  const offsetX = Number(obj.offsetX) || 0;
  const offsetY = Number(obj.offsetY) || 0;
  const artW = Math.max(Number(state.width) || texture.width, 1);
  const artH = Math.max(Number(state.height) || texture.height, 1);
  const texScaleX = texture.width / artW;
  const texScaleY = texture.height / artH;
  const axisAligned = scaleX === 1
    && scaleY === 1
    && rotation === 0
    && offsetX === 0
    && offsetY === 0
    && Math.abs(texScaleX - 1) < 1e-6
    && Math.abs(texScaleY - 1) < 1e-6;
  if (axisAligned) {
    ctx.drawImage(
      texture,
      Number(obj.x) || 0,
      Number(obj.y) || 0,
      geomW,
      geomH,
      0,
      0,
      outW,
      outH,
    );
    return crop;
  }
  const tex = texture.getContext('2d');
  if (!tex) return null;
  const source = tex.getImageData(0, 0, texture.width, texture.height);
  const output = ctx.createImageData(outW, outH);
  const sample = { ...obj, width: geomW, height: geomH };
  for (let py = 0; py < outH; py += 1) {
    const localY = (py + 0.5) * (geomH / outH);
    for (let px = 0; px < outW; px += 1) {
      const localX = (px + 0.5) * (geomW / outW);
      const art = objectPointToArtboard(sample, localX, localY);
      const tx = Math.floor(art.x * texScaleX);
      const ty = Math.floor(art.y * texScaleY);
      if (tx < 0 || ty < 0 || tx >= source.width || ty >= source.height) continue;
      const from = (ty * source.width + tx) * 4;
      const to = (py * outW + px) * 4;
      output.data[to] = source.data[from];
      output.data[to + 1] = source.data[from + 1];
      output.data[to + 2] = source.data[from + 2];
      output.data[to + 3] = source.data[from + 3];
    }
  }
  ctx.putImageData(output, 0, 0);
  return crop;
}

export function bandSurfaceColourForObject(
  state: DraftCanvasState,
  obj?: DraftCanvasObject,
): string {
  const width = Number(state.width) || 1000;
  const height = Number(state.height) || 500;
  const rects = (state.objects || []).filter((item) => item.type === 'rect' && item.fill);
  if (obj && hasMultiColourBodyFill(state)) {
    const center = objectPointToArtboard(
      obj,
      Math.max(1, obj.width || 1) / 2,
      Math.max(1, obj.height || 1) / 2,
    );
    const sampled = sampleBodyFillAtPoint(state, center.x, center.y, '');
    if (sampled) return sampled;
  }
  if (obj) {
    const atPoint = rects.find((item) => (
      obj.x >= item.x
      && obj.y >= item.y
      && obj.x < item.x + item.width
      && obj.y < item.y + item.height
    ));
    if (atPoint?.fill) return atPoint.fill;
  }
  const body = rects.find((item) => item.artworkRole === 'body_colour_fill')
    || rects.find((item) => isFullArtboardFill(item, width, height))
    || rects[0];
  return body?.fill || '#f4f4f5';
}

export function usesImageKnockout(obj: DraftCanvasObject | null | undefined): boolean {
  return obj?.type === 'image'
    && obj.artworkRole === 'image_fill'
    && Boolean(obj.fill);
}

export function usesDebossedArtwork(obj: DraftCanvasObject | null | undefined): boolean {
  return knockoutHasRelief({
    engravedDepth: obj?.engravedDepth,
    relief: obj?.knockoutRelief,
  })
    && ((obj?.type === 'image' && obj.artworkRole === 'image_fill')
      || obj?.type === 'text');
}

export function knockoutOptionsForRender(
  state: DraftCanvasState,
  obj: DraftCanvasObject,
  template?: any,
): DraftKnockoutOptions {
  const options = knockoutOptionsFromObject(obj, template);
  if (resolveKnockoutRelief(options) === 'flat') return options;
  const deboss = debossOptionsForObject(state, obj, template);
  return {
    ...options,
    engravedDepth: true,
    bandColour: deboss.bandColour,
    insideColourHint: deboss.insideColourHint,
    insideBlend: deboss.insideBlend ?? options.insideBlend,
    darkenFactor: deboss.darkenFactor ?? options.darkenFactor,
    lightenFactor: deboss.lightenFactor ?? options.lightenFactor,
    keepImageColours: options.keepImageColours,
    bandColourSource: deboss.colourSource,
  };
}

export function engravedReliefForObject(
  obj: DraftCanvasObject,
  template?: any,
): 'deboss' | 'emboss' {
  const mode = resolveKnockoutRelief(knockoutOptionsFromObject(obj, template));
  return mode === 'emboss' ? 'emboss' : 'deboss';
}

function bodySliceColours(state: DraftCanvasState): string[] {
  return (state.objects || [])
    .filter((item) => item.type === 'rect'
      && item.artworkRole === 'body_colour_fill'
      && item.fill
      && item.fillStyle !== 'swirl')
    .map((item) => String(item.fill).toLowerCase());
}

export function engravedFillTracksBodyBand(
  state: DraftCanvasState,
  obj: DraftCanvasObject,
  template?: any,
): boolean {
  if (!hasMultiColourBodyFill(state)) return false;
  const fill = obj.fill?.toLowerCase();
  if (!fill) return false;
  const colourFieldId = obj.colourFieldId;
  if (template && colourFieldId != null) {
    const binding = bindingForField(fieldBindingsFrom(template), colourFieldId);
    if (binding?.role === 'body_colour_fill') return true;
    const field = { id: colourFieldId };
    if (countsAsBackgroundColour(field, template)) return true;
  }
  return bodySliceColours(state).includes(fill);
}

export function debossOptionsForObject(
  state: DraftCanvasState,
  obj: DraftCanvasObject,
  template?: any,
): {
  bandColour: string;
  insideColourHint?: string;
  insideBlend?: number;
  darkenFactor?: number;
  lightenFactor?: number;
  rimWidth?: number;
  rimShadow?: number;
  rimHighlight?: number;
  bevelStrength?: number;
  colourSource?: HTMLCanvasElement;
} {
  const bandColour = bandSurfaceColourForObject(state, obj);
  const insideColourHint = obj.fill;
  const bodyBandPixels = engravedFillTracksBodyBand(state, obj, template);
  const dualLayerHint = Boolean(
    insideColourHint
    && bandColour.toLowerCase() !== insideColourHint.toLowerCase()
    && !bodyBandPixels,
  );
  let insideBlend: number | undefined;
  let darkenFactor: number | undefined;
  let lightenFactor: number | undefined;
  const fromKnockout = template
    ? mergeKnockoutOptions(template, obj.colourFieldId, obj.merchiFieldId)
    : undefined;
  if (dualLayerHint || template) {
    if (dualLayerHint) {
      const fromBinding = fromKnockout?.insideBlend;
      insideBlend = Number.isFinite(Number(fromBinding))
        ? Number(fromBinding)
        : DEFAULT_DEBOSS_INSIDE_BLEND;
    }
    if (Number.isFinite(Number(fromKnockout?.darkenFactor))) {
      darkenFactor = Number(fromKnockout.darkenFactor);
    }
    if (Number.isFinite(Number(fromKnockout?.lightenFactor))) {
      lightenFactor = Number(fromKnockout.lightenFactor);
    }
  }
  const colourSource = bodyBandPixels || (!dualLayerHint && hasMultiColourBodyFill(state))
    ? bandColourSourceForObject(state, obj)
    : undefined;
  return {
    bandColour,
    insideColourHint: dualLayerHint ? insideColourHint : undefined,
    insideBlend,
    darkenFactor,
    lightenFactor,
    rimWidth: fromKnockout?.rimWidth,
    rimShadow: fromKnockout?.rimShadow,
    rimHighlight: fromKnockout?.rimHighlight,
    bevelStrength: fromKnockout?.bevelStrength,
    colourSource: colourSource ?? undefined,
  };
}

/** Stamp designer-added images with image_fill knockout when the template defines that binding. */
export function engravedImagePatchForTemplate(
  template: any,
  variations: any[] = [],
): Partial<DraftCanvasObject> | null {
  const binding = fieldBindingsFrom(template).find((item) => item.role === 'image_fill');
  if (!binding) return null;
  const fields = variations.map((item) => item?.variationField).filter(Boolean);
  let imageFieldId: number | undefined;
  let colourFieldId: number | undefined;
  const uploadField = fields.find((field) => canvasKindForField(field) === 'image');
  if (Number(binding.fieldId) === uploadField?.id) {
    imageFieldId = Number(binding.fieldId);
    colourFieldId = Number(binding.targetFieldId);
  } else if (Number(binding.targetFieldId) === uploadField?.id) {
    imageFieldId = Number(binding.targetFieldId);
    colourFieldId = Number(binding.fieldId);
  } else {
    const colourFromBinding = fields.find(
      (field) => Number(field.id) === Number(binding.fieldId) && canvasKindForField(field) === 'rect',
    );
    const uploadFromBinding = fields.find(
      (field) => Number(field.id) === Number(binding.targetFieldId) && canvasKindForField(field) === 'image',
    );
    if (colourFromBinding && uploadFromBinding) {
      colourFieldId = Number(binding.fieldId);
      imageFieldId = Number(binding.targetFieldId);
    } else if (uploadFromBinding) {
      imageFieldId = Number(binding.targetFieldId);
      colourFieldId = imageFillSourceFieldId(imageFieldId, template);
    } else if (colourFromBinding) {
      colourFieldId = Number(binding.fieldId);
      imageFieldId = inferImageTargetFieldId(colourFromBinding, template, fields);
    } else if (uploadField?.id != null) {
      imageFieldId = Number(uploadField.id);
      colourFieldId = imageFillSourceFieldId(imageFieldId, template);
    }
  }
  if (colourFieldId == null) return null;
  const colourVar = variations.find(
    (item) => Number(item?.variationField?.id) === Number(colourFieldId),
  );
  const fill = colourVar ? variationCanvasContent(colourVar).fill : undefined;
  const options = mergeKnockoutOptions(
    template,
    colourFieldId,
    imageFieldId ?? colourFieldId,
  );
  return {
    merchiFieldId: imageFieldId,
    artworkRole: 'image_fill',
    colourFieldId,
    fill,
    engravedDepth: knockoutHasRelief(options),
    knockoutRelief: options.relief,
    knockoutWhiteThreshold: options.whiteThreshold,
  };
}

export function fitInside(
  box: { x: number; y: number; width: number; height: number },
  contentWidth: number,
  contentHeight: number,
  lockAspectRatio = true,
): { x: number; y: number; width: number; height: number } {
  if (
    !lockAspectRatio
    || !(contentWidth > 0)
    || !(contentHeight > 0)
    || !(box.width > 0)
    || !(box.height > 0)
  ) {
    return { ...box };
  }
  const scale = Math.min(box.width / contentWidth, box.height / contentHeight);
  const width = contentWidth * scale;
  const height = contentHeight * scale;
  return {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) / 2,
    width,
    height,
  };
}

/**
 * Explicit unlock lives on the template, not on variationField.aspectRatioLock.
 * The API sends aspectRatioLock:false on fields that were never configured,
 * which used to unlock every upload.
 */
function explicitImageAspectLock(field: any, template?: any): boolean | undefined {
  const bindings = fieldBindingsFrom(template);
  const own = bindingForField(bindings, field?.id);
  if (typeof own?.lockAspectRatio === 'boolean') return own.lockAspectRatio;
  const fieldId = Number(field?.id);
  const targeted = bindings.find((item) => (
    Number(item.targetFieldId) === fieldId
    && typeof item.lockAspectRatio === 'boolean'
  ));
  if (targeted) return targeted.lockAspectRatio;
  const templateLock = template?.customisationMap?.lockImageAspectRatio;
  if (typeof templateLock === 'boolean') return templateLock;
  return undefined;
}

export function shouldLockImageAspect(
  field: any,
  template?: any,
  current?: boolean,
): boolean {
  const explicit = explicitImageAspectLock(field, template);
  if (typeof explicit === 'boolean') return explicit;
  if (typeof current === 'boolean') return current;
  return true;
}

export function isBackgroundFill(obj: { type?: string }): boolean {
  return obj?.type === 'rect';
}

/** Text or an uploaded image. Band-colour rectangles do not count. */
export function canvasHasCustomerArt(
  state?: { objects?: Array<{ type?: string; text?: string; src?: string }> } | null,
): boolean {
  return (state?.objects || []).some((obj) => {
    if (obj.type === 'image') return Boolean(obj.src);
    if (obj.type === 'text') return Boolean(String(obj.text || '').trim());
    return false;
  });
}

export function canvasPaintOrder<T extends { type?: string }>(objects: T[]): T[] {
  const fills = objects.filter(isBackgroundFill);
  const content = objects.filter((obj) => !isBackgroundFill(obj));
  return [...fills, ...content];
}

export function isFullArtboardFill(
  obj: { x?: number; y?: number; width?: number; height?: number },
  artWidth: number,
  artHeight: number,
): boolean {
  return (
    Number(obj.width) >= artWidth * 0.9
    && Number(obj.height) >= artHeight * 0.9
    && Number(obj.x) <= artWidth * 0.05
    && Number(obj.y) <= artHeight * 0.05
  );
}

export function measureDraftText(
  text: string,
  fontSize = 48,
  fontFamily?: string,
): { width: number; height: number; measured: boolean } {
  const lines = String(text ?? '').split('\n');
  const size = Math.max(12, Number(fontSize) || 48);
  let width = 0;
  let measured = false;
  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.font = `normal ${size}px ${cssFontFamily(fontFamily)}`;
        width = Math.max(...lines.map((line) => ctx.measureText(line || ' ').width), 0);
        measured = width > 0;
      }
    } catch {
      measured = false;
    }
  }
  if (!(width > 0)) {
    width = Math.max(...lines.map((line) => (line || ' ').length), 1) * size * 0.62;
  }
  return {
    width: Math.ceil(width + size * 0.16),
    height: Math.ceil(Math.max(1, lines.length) * size * 1.15),
    measured,
  };
}

export function expandTextBox<T extends { x?: number; y?: number; width?: number; height?: number }>(
  obj: T,
  minWidth: number,
  minHeight: number,
): T {
  const currentWidth = Number(obj.width) || 0;
  const currentHeight = Number(obj.height) || 0;
  const width = Math.max(currentWidth, minWidth);
  const height = Math.max(currentHeight, minHeight);
  if (width === currentWidth && height === currentHeight) return obj;
  return {
    ...obj,
    width,
    height,
    x: (Number(obj.x) || 0) + (currentWidth - width) / 2,
    y: (Number(obj.y) || 0) + (currentHeight - height) / 2,
  };
}

export function unclipTextBox<T extends DraftCanvasObject>(obj: T): T {
  if (obj.type !== 'text') return obj;
  const measured = measureDraftText(obj.text ?? '', obj.fontSize, obj.fontFamily);
  if (!measured.measured) return obj;
  const lines = String(obj.text ?? '').split('\n').length || 1;
  const lineHeight = Math.max(12, Number(obj.fontSize) || 48);
  const currentHeight = Number(obj.height) || 0;
  const minHeight = currentHeight + 0.5 >= lines * lineHeight ? currentHeight : measured.height;
  return expandTextBox(obj, measured.width, minHeight);
}

export function fitTextBox(
  obj: Pick<DraftCanvasObject, 'x' | 'y' | 'width' | 'height' | 'text' | 'fontSize' | 'fontFamily'>,
): { x: number; y: number; width: number; height: number } {
  const measured = measureDraftText(obj.text ?? '', obj.fontSize, obj.fontFamily);
  const width = Math.max(24, measured.width);
  const height = Math.max(20, measured.height);
  const prevW = Number(obj.width) > 0 ? Number(obj.width) : width;
  const prevH = Number(obj.height) > 0 ? Number(obj.height) : height;
  return {
    width,
    height,
    x: (Number(obj.x) || 0) + (prevW - width) / 2,
    y: (Number(obj.y) || 0) + (prevH - height) / 2,
  };
}

function placementBoxes(
  role: DraftArtworkRole,
  kind: DraftCanvasObjectType,
  template: any,
  preferred?: string,
): number[][] {
  if (kind !== 'rect' && role !== 'body_colour_fill') {
    const movement = movementRegionRole(template, kind, preferred);
    if (movement) return regionsForRole(template?.customisationMap, movement);
  }
  if (role === 'body_colour_fill' || kind === 'rect') {
    const body = regionsForRole(template?.customisationMap, 'body_colour_fill');
    if (body.length) return body;
    const print = regionsForRole(template?.customisationMap, 'print_area');
    if (print.length) return print;
    return [[0, 0, 1, 1]];
  }
  if (kind === 'text') {
    const placeholders = regionsForRole(template?.customisationMap, 'text_placeholder');
    if (placeholders.length) return placeholders;
    return regionsForRole(template?.customisationMap, 'print_area');
  }
  return regionsForRole(template?.customisationMap, 'print_area');
}

export function defaultPlacement(
  kind: DraftCanvasObjectType,
  index: number,
  artWidth: number,
  artHeight: number,
): { x: number; y: number; width: number; height: number } {
  const pad = Math.max(24, artWidth * 0.04);
  if (kind === 'image') {
    return {
      x: artWidth * 0.2,
      y: artHeight * 0.2,
      width: artWidth * 0.6,
      height: artHeight * 0.6,
    };
  }
  if (kind === 'rect') {
    return { x: 0, y: 0, width: artWidth, height: artHeight };
  }
  return {
    x: pad,
    y: pad + index * Math.max(64, artHeight * 0.08),
    width: artWidth - pad * 2,
    height: Math.max(56, artHeight * 0.07),
  };
}

export function createObjectId(): string {
  return `obj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Placement saved on Variation.textStyle. Only keys the variation actually has. */
export function canvasPatchFromTextStyle(style: any): Partial<DraftCanvasObject> {
  if (!style || typeof style !== 'object' || Array.isArray(style)) return {};
  const patch: Partial<DraftCanvasObject> = {};
  const colour = String(style.colour || style.color || '').trim();
  if (colour) patch.fill = colour;
  const font = String(style.font || style.fontFamily || '').trim();
  if (font) patch.fontFamily = font;
  const align = String(style.align || '').trim();
  if (align) patch.align = align;
  const textSize = Number(style.textSize ?? style.fontSize);
  if (Number.isFinite(textSize)) patch.fontSize = textSize;
  for (const key of ['x', 'y', 'width', 'height', 'rotation', 'scaleX', 'scaleY'] as const) {
    const number = Number(style[key]);
    if (Number.isFinite(number)) patch[key] = number;
  }
  return patch;
}

/** Every face that already has a design, using the live canvas for the open template. */
export function confirmationCanvases(
  templates: any[],
  groupIndex: number,
  activeTemplateId: number | null | undefined,
  activeState: DraftCanvasState,
  remembered: Record<string, DraftCanvasState | undefined>,
  savedCanvas: (templateId: number) => DraftCanvasState | null | undefined,
  variations: any[],
  apiUrl?: string,
): Array<{ template: any; state: DraftCanvasState }> {
  const faces = [];
  for (const template of templates || []) {
    const id = template?.id;
    if (id == null) continue;
    const active = Number(id) === Number(activeTemplateId);
    const memory = remembered[`${groupIndex}:${id}`];
    const saved = savedCanvas(Number(id));
    if (!active && !memory && !saved) continue;
    faces.push({
      template,
      state: active
        ? activeState
        : seedOrSyncCanvas(memory || saved || null, template, variations, apiUrl),
    });
  }
  return faces;
}

function canvasVariations(template: any, variations: any[], apiUrl?: string): any[] {
  const links = template?.editedByVariationFields;
  if (Array.isArray(links) && links.length) {
    return linkedVariationsForTemplate(template, variations);
  }
  return (variations || []).filter((variation) => (
    parseInt(String(variation?.variationField?.fieldType), 10) === FieldType.FILE_UPLOAD
    && Boolean(artworkImageSrc(variation, apiUrl))
  ));
}

function uploadArtboardBox(artWidth: number, artHeight: number) {
  const pad = Math.round(Math.min(artWidth, artHeight) * 0.04);
  return {
    x: pad,
    y: pad,
    width: Math.max(1, artWidth - pad * 2),
    height: Math.max(1, artHeight - pad * 2),
  };
}

export function seedOrSyncCanvas(
  existing: DraftCanvasState | null | undefined,
  template: any,
  variations: any[],
  apiUrl?: string,
): DraftCanvasState {
  const width = Number(template?.width) || DEFAULT_ARTBOARD.width;
  const height = Number(template?.height) || DEFAULT_ARTBOARD.height;
  const detached = new Set(existing?.detachedFieldIds || []);
  const linked = canvasVariations(template, variations, apiUrl);
  const linkedFields = linked.map((variation) => variation?.variationField).filter(Boolean);
  const backgroundVariations = backgroundColourVariations(template, variations, detached);
  const paints = backgroundPaints(backgroundVariations);
  const mode = activeBodyColourMode(template, existing, variations);
  const multiBackground = Boolean(mode) && paints.length >= 2;
  const multiIds = new Set(
    multiBackground ? paints.map((paint) => paint.fieldId) : [],
  );
  const objects: DraftCanvasObject[] = (existing?.objects || [])
    .filter((obj) => obj.fillStyle !== 'swirl')
    .filter((obj) => obj.merchiFieldId == null || !multiIds.has(Number(obj.merchiFieldId)))
    .map((obj) => {
      if (obj.type !== 'text') return { ...obj };
      if (Number(obj.width) > 1 && Number(obj.height) > 1) return { ...obj };
      return { ...obj, ...fitTextBox(obj) };
    });
  const usedRegions: Record<string, number> = {};

  for (const variation of linked) {
    const field = variation?.variationField;
    if (field?.id == null || !fieldHasFillSourceRole(template, field.id)) continue;
    const index = objects.findIndex(
      (obj) => obj.merchiFieldId === field?.id && obj.type === 'rect'
    );
    if (index >= 0) objects.splice(index, 1);
  }

  const applyKnockoutStyle = (
    targetFieldId: number | undefined,
    fill?: string,
    colourFieldId?: number,
    imageFieldId?: number,
  ) => {
    if (colourFieldId == null || targetFieldId == null) return {};
    const options = mergeKnockoutOptions(template, colourFieldId, imageFieldId ?? targetFieldId);
    return {
      engravedDepth: knockoutHasRelief(options),
      knockoutRelief: options.relief,
      knockoutWhiteThreshold: options.whiteThreshold,
    };
  };

  const applyColourToText = (targetFieldId: number | undefined, fill?: string, colourFieldId?: number) => {
    if (!fill || targetFieldId == null) return false;
    const textObj = objects.find((obj) => obj.merchiFieldId === targetFieldId && obj.type === 'text');
    if (!textObj) return false;
    textObj.fill = fill;
    textObj.colourFieldId = colourFieldId;
    Object.assign(textObj, applyKnockoutStyle(targetFieldId, fill, colourFieldId, targetFieldId));
    return true;
  };

  const applyKnockoutToImage = (
    targetFieldId: number | undefined,
    fill?: string,
    colourFieldId?: number,
  ) => {
    if (!fill || targetFieldId == null) return false;
    const imageObj = objects.find((obj) => obj.merchiFieldId === targetFieldId && obj.type === 'image');
    if (!imageObj) return false;
    imageObj.fill = fill;
    imageObj.colourFieldId = colourFieldId;
    imageObj.artworkRole = 'image_fill';
    Object.assign(imageObj, applyKnockoutStyle(targetFieldId, fill, colourFieldId, targetFieldId));
    return true;
  };

  const syncImageKnockoutFromSource = (imageObj: DraftCanvasObject, imageFieldId: number) => {
    const sourceId = imageFillSourceFieldId(imageFieldId, template);
    if (sourceId == null) return;
    const colourVar = linked.find((item) => Number(item?.variationField?.id) === Number(sourceId));
    const colourContent = variationCanvasContent(colourVar);
    if (!colourContent.fill) return;
    imageObj.fill = colourContent.fill;
    imageObj.colourFieldId = sourceId;
    imageObj.artworkRole = 'image_fill';
    Object.assign(imageObj, applyKnockoutStyle(imageFieldId, colourContent.fill, sourceId, imageFieldId));
  };

  const placeObject = (
    kind: DraftCanvasObjectType,
    role: DraftArtworkRole,
    field: any,
    fieldId: number,
    content: ReturnType<typeof variationCanvasContent>,
    textStyle?: any,
  ) => {
    const binding = bindingForField(fieldBindingsFrom(template), fieldId);
    const boxes = placementBoxes(role, kind, template, binding?.regionRole);
    const movement = movementRegionRole(template, kind, binding?.regionRole);
    const key = `${movement || role}:${kind}`;
    const regionIndex = usedRegions[key] || 0;
    usedRegions[key] = regionIndex + 1;
    const box = boxes[regionIndex] || boxes[0];
    const place = box
      ? bboxToPixels(box, width, height)
      : (!template?.file && kind === 'image'
        ? uploadArtboardBox(width, height)
        : defaultPlacement(kind, objects.length, width, height));
    const lockAspectRatio = kind === 'image' ? shouldLockImageAspect(field, template) : undefined;
    const next: DraftCanvasObject = {
      id: createObjectId(),
      type: kind,
      merchiFieldId: fieldId,
      artworkRole: role,
      regionRole: movement || undefined,
      regionIndex: movement ? regionIndex : undefined,
      locked: kind === 'rect',
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      lockAspectRatio,
      ...place,
      text: content.text,
      src: content.src,
      shapedArtwork: Boolean((content as { shapedArtwork?: boolean }).shapedArtwork),
      fill: content.fill || (kind === 'text' ? '#111111' : undefined),
      fontFamily: kind === 'text' ? DEFAULT_DRAFT_FONT : undefined,
      fontSize: Math.max(28, Math.round(place.height * 0.62)),
    };
    if (kind === 'text') {
      const saved = canvasPatchFromTextStyle(textStyle);
      Object.assign(next, saved);
      if (saved.width == null && saved.height == null) {
        const fitted = fitTextBox(next);
        next.width = fitted.width;
        next.height = fitted.height;
        if (saved.x == null) next.x = fitted.x;
        if (saved.y == null) next.y = fitted.y;
      }
    }
    const limit = movementLimitForObject(template, next);
    if (limit && kind !== 'rect') {
      const embroidery = parseInt(String(field?.fieldType), 10) === FieldType.EMBROIDERY;
      Object.assign(
        next,
        embroidery ? { ...clampOrigin(next, limit) } : confineToRegion(next, limit),
      );
    }
    if (kind === 'rect') objects.unshift(next);
    else objects.push(next);
  };

  const holdInside = (
    obj: DraftCanvasObject,
    kind: DraftCanvasObjectType,
    field: any,
    shrink: boolean,
  ) => {
    if (kind === 'rect') return;
    const binding = bindingForField(fieldBindingsFrom(template), field?.id);
    const movement = movementRegionRole(template, kind, binding?.regionRole);
    if (!movement) return;
    const key = `${movement}:${kind}`;
    const regionIndex = usedRegions[key] || 0;
    usedRegions[key] = regionIndex + 1;
    obj.regionRole = movement;
    obj.regionIndex = regionIndex;
    const limit = movementLimitForObject(template, obj);
    if (!limit) return;
    if (shrink) {
      Object.assign(obj, confineToRegion(obj, limit));
      return;
    }
    const pos = clampOrigin(obj, limit);
    obj.x = pos.x;
    obj.y = pos.y;
  };

  for (const variation of linked) {
    const field = variation?.variationField;
    const fieldId = field?.id;
    let content: ReturnType<typeof variationCanvasContent> & { shapedArtwork?: boolean } = (
      variationCanvasContent(variation)
    );
    if (!content.kind || fieldId == null || detached.has(fieldId) || multiIds.has(Number(fieldId))) continue;
    const role = resolveArtworkRole(field, template, linkedFields);
    if (role === 'image' && parseInt(String(field?.fieldType), 10) === FieldType.FILE_UPLOAD) {
      const src = artworkImageSrc(variation, apiUrl) || content.src || '';
      content = src
        ? { kind: 'image', src, shapedArtwork: Boolean(parseShapeChoice(variation?.value)) }
        : { kind: null };
    }
    if (!content.kind) continue;
    if (role === 'text_fill' || (role === 'image_fill' && content.kind !== 'image')) continue;

    const found = objects.find((obj) => obj.merchiFieldId === fieldId);
    if (found) {
      if (parseInt(String(field?.fieldType), 10) === FieldType.EMBROIDERY) {
        const parsed = parseEmbroideryValue(variation?.value);
        const px = embroideryPixels(
          Number(parsed?.widthMm),
          Number(parsed?.heightMm),
          template,
        );
        if (px) {
          found.width = px.width;
          found.height = px.height;
          found.scaleX = (Number(found.scaleX) || 1) < 0 ? -1 : 1;
          found.scaleY = (Number(found.scaleY) || 1) < 0 ? -1 : 1;
        }
        if (content.kind === 'text') found.text = content.text || found.text;
        if (content.kind === 'image' && content.src) {
          found.src = content.src;
          found.shapedArtwork = Boolean((content as { shapedArtwork?: boolean }).shapedArtwork);
        }
        holdInside(found, content.kind, field, false);
        continue;
      }
      if (content.kind === 'text') {
        const nextText = content.text ?? '';
        const textChanged = found.text !== nextText;
        found.text = nextText;
        if (textChanged) Object.assign(found, fitTextBox(found));
      }
      if (content.kind === 'image' && content.src) {
        found.src = content.src;
        found.shapedArtwork = Boolean((content as { shapedArtwork?: boolean }).shapedArtwork);
      }
      if (content.kind === 'rect' && content.fill) found.fill = content.fill;
      if (found.type === 'image') {
        found.lockAspectRatio = shouldLockImageAspect(
          field,
          template,
          found.lockAspectRatio,
        );
        if (fieldId != null) syncImageKnockoutFromSource(found, Number(fieldId));
      }
      if (found.type === 'rect') {
        found.locked = true;
        found.artworkRole = role;
      }
      holdInside(found, content.kind, field, content.kind === 'text');
      continue;
    }

    if (content.kind === 'text' && !content.text) continue;
    if (content.kind === 'image' && !content.src) continue;
    if (content.kind === 'rect' && !content.fill) continue;
    const placedRole = role === 'image' && imageFillSourceFieldId(fieldId, template) != null
      ? 'image_fill'
      : role;
    placeObject(content.kind, placedRole, field, fieldId, content, variation?.textStyle);
    if (content.kind === 'image') {
      const placed = objects.find((obj) => obj.merchiFieldId === fieldId && obj.type === 'image');
      if (placed) syncImageKnockoutFromSource(placed, Number(fieldId));
    }
  }

  for (const variation of linked) {
    const field = variation?.variationField;
    const fieldId = field?.id;
    const content = variationCanvasContent(variation);
    if (fieldId == null || detached.has(fieldId) || !content.fill) continue;
    const fillRoles = new Set<DraftArtworkRole>();
    bindingsForField(fieldBindingsFrom(template), fieldId).forEach((item) => {
      if (item.role === 'text_fill' || item.role === 'image_fill') fillRoles.add(item.role);
    });
    if (fillRoles.size === 0) {
      const role = resolveArtworkRole(field, template, linkedFields);
      if (role === 'text_fill' || role === 'image_fill') fillRoles.add(role);
    }
    const reverseImageFill = fieldBindingsFrom(template).some((item) => (
      item.role === 'image_fill' && Number(item.targetFieldId) === Number(fieldId)
    ));
    if (reverseImageFill) fillRoles.add('image_fill');
    if (fillRoles.has('text_fill')) {
      const targetId = inferTextTargetFieldId(field, template, linkedFields);
      applyColourToText(targetId, content.fill, fieldId);
    }
    if (fillRoles.has('image_fill')) {
      const targetId = inferImageTargetFieldId(field, template, linkedFields);
      applyKnockoutToImage(targetId, content.fill, fieldId);
    }
  }

  if (multiBackground) {
    const bounds = bodyColourBounds(template);
    const boundsPx = bboxToPixels(bounds, width, height);
    const multiplyFill = isFullArtboardFill(boundsPx, width, height);
    const previousObjects = existing?.objects || [];
    if (mode === 'mix' && paints.length >= 2) {
      const previous = previousObjects.find((obj) => obj.fillStyle === 'swirl');
      objects.unshift({
        id: previous?.id || createObjectId(),
        type: 'rect',
        artworkRole: 'body_colour_fill',
        fillStyle: 'swirl',
        fills: paints.map((item) => item.fill as string),
        fill: paints[0].fill,
        multiplyFill,
        locked: true,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        ...boundsPx,
      });
    } else if (mode === 'segmentation' && paints.length >= 2) {
      const boxes = bodyColourSliceBoxes(template, paints.length);
      const slices = paints.map((item, index) => {
        const box = boxes[index] || boxes[0];
        const sharedField = paints.filter((paint) => paint.fieldId === item.fieldId).length > 1;
        const previous = previousObjects.find((obj) => (
          obj.type === 'rect'
          && Number(obj.merchiFieldId) === item.fieldId
          && (!sharedField || obj.fill === item.fill)
        ));
        return {
          id: previous?.id || createObjectId(),
          type: 'rect' as const,
          merchiFieldId: item.fieldId,
          artworkRole: 'body_colour_fill' as const,
          fill: item.fill,
          multiplyFill,
          locked: true,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          ...bboxToPixels(box, width, height),
        };
      });
      objects.unshift(...slices);
    }
  }

  for (const obj of objects) {
    if (obj.type !== 'image' || !obj.patternRepeat || obj.merchiFieldId == null) continue;
    const field = linked.find(
      (item) => Number(item?.variationField?.id) === Number(obj.merchiFieldId),
    )?.variationField;
    if (!fieldAllowsPatternRepeat(field, template)) obj.patternRepeat = false;
  }

  return {
    width,
    height,
    objects,
    detachedFieldIds: Array.from(detached),
    bodyColourMode: multiBackground ? mode || undefined : undefined,
  };
}

export function detachField(
  state: DraftCanvasState,
  objectId: string,
): DraftCanvasState {
  const target = state.objects.find((obj) => obj.id === objectId);
  const detachedFieldIds = [...(state.detachedFieldIds || [])];
  if (target?.merchiFieldId != null && !detachedFieldIds.includes(target.merchiFieldId)) {
    detachedFieldIds.push(target.merchiFieldId);
  }
  return {
    ...state,
    objects: state.objects.filter((obj) => obj.id !== objectId),
    detachedFieldIds,
  };
}

export function printAreaGuides(template: any): Array<{
  x: number;
  y: number;
  width: number;
  height: number;
  stroke: string;
}> {
  const width = Number(template?.width) || DEFAULT_ARTBOARD.width;
  const height = Number(template?.height) || DEFAULT_ARTBOARD.height;
  const guides = [
    ...regionsForRole(template?.customisationMap, 'print_area').map((bbox) => ({
      ...bboxToPixels(bbox, width, height),
      stroke: '#2563eb',
    })),
    ...regionsForRole(template?.customisationMap, 'text_placeholder').map((bbox) => ({
      ...bboxToPixels(bbox, width, height),
      stroke: '#d97706',
    })),
  ];
  return guides;
}
