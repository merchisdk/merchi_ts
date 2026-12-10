import type { PreviewSurfaceBinding } from './previewBandFill';
import { faceKey } from './previewSize';
import { SLAP_BAND_MATERIALS } from './slapBandGeometry';

/** Built-in preview solid. Anything else keeps loading the product's glTF. */
export const SLAP_BAND_PREVIEW_SHAPE = 'slap_band';

const KNOWN_MATERIALS = new Set<string>([
  SLAP_BAND_MATERIALS.body,
  SLAP_BAND_MATERIALS.outside,
  SLAP_BAND_MATERIALS.inside,
]);

function tokensOf(value: unknown): string[] {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Accepts `slap_band`, `slap band`, `silicone slap bracelet`, and the same words
 * with a file extension. A closed wristband file such as `band-fixed.glb` does not match.
 */
export function normalizePreviewShape(value: unknown): typeof SLAP_BAND_PREVIEW_SHAPE | null {
  const tokens = tokensOf(value);
  if (!tokens.length) return null;
  const slap = tokens.includes('slap') || tokens.includes('slapband');
  const band = tokens.some((token) => (
    token === 'band' || token === 'bands' || token === 'bracelet' || token === 'bracelets'
  ));
  if (slap && (band || tokens.includes('slapband'))) return SLAP_BAND_PREVIEW_SHAPE;
  return null;
}

function shapeFromMap(map: any): typeof SLAP_BAND_PREVIEW_SHAPE | null {
  if (!map || typeof map !== 'object') return null;
  return normalizePreviewShape(map.previewShape)
    || normalizePreviewShape(map.preview_shape)
    || normalizePreviewShape(map.preview?.shape)
    || normalizePreviewShape(map.preview?.model)
    || null;
}

/** True when the designer is editing the inside face, so the preview can turn it toward the camera. */
export function slapBandShowsInside(
  templates: any[] | null | undefined,
  activeTemplateId?: number | null,
): boolean {
  if (activeTemplateId == null) return false;
  const template = (templates || []).find((item) => Number(item?.id) === Number(activeTemplateId));
  return faceKey(template?.name) === 'back';
}

export function previewShapeFromTemplate(template: any): typeof SLAP_BAND_PREVIEW_SHAPE | null {
  return shapeFromMap(template?.customisationMap || template?.customisation_map);
}

/**
 * Opt in from the preview model name or any draft template customisation map.
 * Product ids are not consulted. Unset means the uploaded glTF, including the closed ring.
 */
export function resolvePreviewShape(input: {
  modelName?: string | null;
  templates?: any[] | null;
}): typeof SLAP_BAND_PREVIEW_SHAPE | null {
  const fromName = normalizePreviewShape(input.modelName);
  if (fromName) return fromName;
  for (const template of input.templates || []) {
    const shape = previewShapeFromTemplate(template);
    if (shape) return shape;
  }
  return null;
}

function bindingsForFace(
  templates: any[],
  face: 'front' | 'back',
  materialName: string,
): PreviewSurfaceBinding[] {
  return (templates || [])
    .filter((template) => faceKey(template?.name) === face && template?.id != null)
    .map((template) => ({
      materialName,
      role: 'print',
      regionIndex: 0,
      templateId: Number(template.id),
    }));
}

/**
 * Keeps surfaces already wired to Body / Print_outside / Print_inside.
 * Missing faces are filled from draft templates named outside or inside.
 */
export function slapBandPreviewSurfaces(
  existing: PreviewSurfaceBinding[] | null | undefined,
  templates: any[] | null | undefined,
): PreviewSurfaceBinding[] {
  const kept = (existing || []).filter((surface) => KNOWN_MATERIALS.has(surface.materialName));
  const has = (name: string) => kept.some((surface) => surface.materialName === name);
  const surfaces = [...kept];
  if (!has(SLAP_BAND_MATERIALS.body)) {
    surfaces.unshift({
      materialName: SLAP_BAND_MATERIALS.body,
      role: 'body',
      regionIndex: 0,
    });
  }
  if (!has(SLAP_BAND_MATERIALS.outside)) {
    surfaces.push(...bindingsForFace(templates || [], 'front', SLAP_BAND_MATERIALS.outside));
  }
  if (!has(SLAP_BAND_MATERIALS.inside)) {
    surfaces.push(...bindingsForFace(templates || [], 'back', SLAP_BAND_MATERIALS.inside));
  }
  return surfaces;
}
