import { hasMultiColourBodyFill } from './draftTemplates';
import { mirrorBodyFillOnSurface, templateForSurface } from './previewSize';
import type { DraftCanvasState } from './types';

export interface PreviewSurfaceBinding {
  materialName: string;
  role?: string;
  regionIndex?: number;
  templateId?: number | null;
}

/**
 * Segmented and swirl fills come from the outside face template so the inner
 * Body wall matches the band customers see on Print_outside. Inside-only body
 * colours on Print_inside (e.g. products with dedicated inside colour fields)
 * stay on that print strip via the normal print texture path.
 */
export function outsideBandFillSource(
  surfaces: PreviewSurfaceBinding[],
  templates: any[],
  catalog: any[],
  states: Record<string, DraftCanvasState | undefined>,
  activeTemplateId: number | null | undefined,
): { template: any; state: DraftCanvasState } | null {
  for (const surface of surfaces || []) {
    if (surface.role !== 'print') continue;
    if (mirrorBodyFillOnSurface(surface.materialName)) continue;
    const template = templateForSurface(
      surface,
      templates,
      catalog,
      activeTemplateId,
      surfaces,
    );
    if (template?.id == null) continue;
    const canvasState = states[template.id] || states[String(template.id)];
    if (canvasState && hasMultiColourBodyFill(canvasState)) {
      return { template, state: canvasState };
    }
  }
  return null;
}