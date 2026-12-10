import { bodyColourFromDesign } from './printTexture';
import { hasMultiColourBodyFill } from './draftTemplates';
import { mirrorBodyFillOnSurface, templateForSurface } from './previewSize';
import type { DraftCanvasState } from './types';

export type BodyFillMode = 'outside_pattern' | 'inside_colour' | 'flat';

export interface PreviewSurfaceBinding {
  materialName: string;
  role?: string;
  regionIndex?: number;
  templateId?: number | null;
  /** When set, controls non-print surfaces with role `body`. Snake case `body_fill` is accepted from the API. */
  bodyFill?: BodyFillMode | string | null;
}

export function parseBodyFillMode(
  raw?: string | null,
): BodyFillMode | 'auto' {
  if (raw === 'outside_pattern' || raw === 'inside_colour' || raw === 'flat') {
    return raw;
  }
  return 'auto';
}

export function printFaceSource(
  inside: boolean,
  surfaces: PreviewSurfaceBinding[],
  templates: any[],
  catalog: any[],
  states: Record<string, DraftCanvasState | undefined>,
  activeTemplateId: number | null | undefined,
): { template: any; state: DraftCanvasState } | null {
  for (const surface of surfaces || []) {
    if (surface.role !== 'print') continue;
    const isInside = mirrorBodyFillOnSurface(surface.materialName);
    if (isInside !== inside) continue;
    const template = templateForSurface(
      surface,
      templates,
      catalog,
      activeTemplateId,
      surfaces,
    );
    if (template?.id == null) continue;
    const canvasState = states[template.id] || states[String(template.id)];
    if (canvasState) return { template, state: canvasState };
  }
  return null;
}

export type BodyFillRenderPlan =
  | { kind: 'flat'; fill: string }
  | { kind: 'texture'; template: any; state: DraftCanvasState; mirror: boolean };

/**
 * Resolves how a `body` preview surface should be painted. Unset `bodyFill` keeps
 * legacy behaviour: outside band pattern when multi-colour, otherwise flat.
 */
export function bodyFillRenderPlan(
  mode: BodyFillMode | 'auto',
  surfaces: PreviewSurfaceBinding[],
  templates: any[],
  catalog: any[],
  states: Record<string, DraftCanvasState | undefined>,
  activeTemplateId: number | null | undefined,
  variations: any[] | undefined,
  activeState: DraftCanvasState | null,
): BodyFillRenderPlan {
  const flatFallback = (): BodyFillRenderPlan => ({
    kind: 'flat',
    fill: bodyColourFromDesign(activeState, variations),
  });

  if (mode === 'flat') {
    return flatFallback();
  }

  if (mode === 'inside_colour') {
    const source = printFaceSource(true, surfaces, templates, catalog, states, activeTemplateId);
    if (!source) return flatFallback();
    if (hasMultiColourBodyFill(source.state)) {
      return { kind: 'texture', ...source, mirror: true };
    }
    return {
      kind: 'flat',
      fill: bodyColourFromDesign(source.state, variations),
    };
  }

  const source = printFaceSource(false, surfaces, templates, catalog, states, activeTemplateId);
  if (!source) return flatFallback();
  if (mode === 'auto' && !hasMultiColourBodyFill(source.state)) {
    return flatFallback();
  }
  if (mode === 'outside_pattern' && !hasMultiColourBodyFill(source.state)) {
    return flatFallback();
  }
  return { kind: 'texture', ...source, mirror: true };
}

/**
 * Segment and swirl fills belong to the silicone, not one print face.
 * Prefer the outside design. If that face is a single colour and another
 * face carries the pattern, use the pattern so the body and the other face
 * match. Closed wristbands do not call this.
 */
export function sharedMultiColourFill(
  surfaces: PreviewSurfaceBinding[],
  templates: any[],
  catalog: any[],
  states: Record<string, DraftCanvasState | undefined>,
  activeTemplateId: number | null | undefined,
): { template: any; state: DraftCanvasState } | null {
  const outside = printFaceSource(
    false,
    surfaces,
    templates,
    catalog,
    states,
    activeTemplateId,
  );
  if (outside && hasMultiColourBodyFill(outside.state)) return outside;
  const inside = printFaceSource(
    true,
    surfaces,
    templates,
    catalog,
    states,
    activeTemplateId,
  );
  if (inside && hasMultiColourBodyFill(inside.state)) return inside;
  return null;
}

export function bodyFillModeForSurface(surface?: PreviewSurfaceBinding): BodyFillMode | 'auto' {
  const raw = surface?.bodyFill
    ?? (surface as { body_fill?: string } | undefined)?.body_fill;
  return parseBodyFillMode(raw ?? null);
}

/**
 * Inside print layers reuse the outside swirl or segmented fill when the inside
 * template has no multi-colour band of its own.
 */
export function multiColourBodyFillStateForPrint(
  materialName: string,
  surfaces: PreviewSurfaceBinding[],
  templates: any[],
  catalog: any[],
  states: Record<string, DraftCanvasState | undefined>,
  activeTemplateId: number | null | undefined,
  canvasState: DraftCanvasState,
): DraftCanvasState {
  if (!mirrorBodyFillOnSurface(materialName)) return canvasState;
  if (hasMultiColourBodyFill(canvasState)) return canvasState;
  const outside = printFaceSource(
    false,
    surfaces,
    templates,
    catalog,
    states,
    activeTemplateId,
  );
  if (outside && hasMultiColourBodyFill(outside.state)) return outside.state;
  return canvasState;
}