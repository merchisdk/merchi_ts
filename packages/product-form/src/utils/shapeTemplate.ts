export type ShapeMode = 'cutout' | 'silhouette';

export interface ShapeChoice {
  shapeMode: ShapeMode;
  sourceFileId: string;
  previewFileId: string;
  cutFileId?: string;
  widthMm?: number;
  heightMm?: number;
}

export interface ShapeControls {
  modes: ShapeMode[];
  borderMm: number;
}

const SHAPE_NOTE = 'Use a transparent PNG or art on white. A photo on a busy background will not cut cleanly. A cut shape needs one PNG or JPG.';

export function shapeBorderMm(field: any): number {
  const value = Number(field?.shapeBorderMm);
  if (!Number.isFinite(value) || value < 0) return 2.5;
  return value;
}

/** Shopper controls, or null when this field does not cut a shape. */
export function shapeControls(field: any): ShapeControls | null {
  if (!field?.shapeFromArtwork) return null;
  return {
    modes: ['cutout', 'silhouette'],
    borderMm: shapeBorderMm(field),
  };
}

export function isShapeImageFile(file: any): boolean {
  const type = String(file?.mimetype || file?.type || '').toLowerCase();
  const name = String(file?.name || '').toLowerCase();
  if (type.includes('png') || type.includes('jpeg') || type.includes('jpg')) return true;
  return /\.(png|jpe?g)$/.test(name);
}

export function shapeFormState(field: any, files: any[]) {
  const controls = shapeControls(field);
  if (!controls) {
    return { visible: false, ready: false, controls: null, note: '', file: null };
  }
  const list = Array.isArray(files) ? files : [];
  const file = list.length === 1 ? list[0] : null;
  const ready = Boolean(file && isShapeImageFile(file));
  return {
    visible: true,
    ready,
    controls,
    note: SHAPE_NOTE,
    file: ready ? file : null,
  };
}

export function parseShapeChoice(value: any): ShapeChoice | null {
  let data = value;
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text.startsWith('{')) return null;
    try {
      data = JSON.parse(text);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== 'object') return null;
  const mode = String(data.shapeMode || '').toLowerCase();
  if (mode !== 'cutout' && mode !== 'silhouette') return null;
  if (data.previewFileId == null || data.previewFileId === '') return null;
  const widthMm = Number(data.widthMm);
  const heightMm = Number(data.heightMm);
  return {
    shapeMode: mode,
    sourceFileId: String(data.sourceFileId || ''),
    previewFileId: String(data.previewFileId),
    cutFileId: data.cutFileId != null && data.cutFileId !== ''
      ? String(data.cutFileId)
      : undefined,
    widthMm: Number.isFinite(widthMm) && widthMm > 0 ? widthMm : undefined,
    heightMm: Number.isFinite(heightMm) && heightMm > 0 ? heightMm : undefined,
  };
}

/** The upload whose cut should be extruded, or null when 3D is off. */
export function preview3dVariation(variations: any[]): any | null {
  const match = (variations || []).find((item) => {
    const choice = parseShapeChoice(item?.value);
    return Boolean(choice?.cutFileId) && Boolean(item?.variationField?.shapePreview3d);
  });
  return match || null;
}

export function shapeChoiceLabel(value: any): string | null {
  const choice = parseShapeChoice(value);
  if (!choice) return null;
  return choice.shapeMode === 'cutout' ? 'Cutout' : 'Silhouette';
}

export function shapeChoiceValue(choice: ShapeChoice): string {
  const payload: Record<string, unknown> = {
    shapeMode: choice.shapeMode,
    sourceFileId: String(choice.sourceFileId),
    previewFileId: String(choice.previewFileId),
    cutFileId: choice.cutFileId != null ? String(choice.cutFileId) : '',
  };
  if (choice.widthMm != null && choice.widthMm > 0) payload.widthMm = choice.widthMm;
  if (choice.heightMm != null && choice.heightMm > 0) payload.heightMm = choice.heightMm;
  return JSON.stringify(payload);
}

/** Merge a new cut choice onto any size already stored on the upload value. */
export function withPreservedUploadSize(choice: ShapeChoice, currentValue: any): ShapeChoice {
  const current = parseShapeChoice(currentValue);
  const parsed = (() => {
    if (current?.widthMm && current?.heightMm) return current;
    try {
      const data = typeof currentValue === 'string' ? JSON.parse(currentValue) : currentValue;
      const widthMm = Number(data?.widthMm);
      const heightMm = Number(data?.heightMm);
      if (widthMm > 0 && heightMm > 0) return { widthMm, heightMm };
    } catch {
      return null;
    }
    return null;
  })();
  return {
    ...choice,
    widthMm: choice.widthMm ?? parsed?.widthMm,
    heightMm: choice.heightMm ?? parsed?.heightMm,
  };
}

export function previewFromShapeResponse(body: any): string {
  const preview = body?.preview || {};
  return String(preview.viewUrl || preview.cachedViewUrl || '');
}

export function publicFileViewUrl(fileId: any, apiUrl?: string): string {
  if (fileId == null || fileId === '' || !apiUrl) return '';
  const base = String(apiUrl).replace(/\/?$/, '/');
  return `${base}public-files/${encodeURIComponent(String(fileId))}/view/`;
}

/** Cutout or silhouette when one exists, otherwise the uploaded file. */
export function artworkImageSrc(variation: any, apiUrl?: string): string {
  const choice = parseShapeChoice(variation?.value);
  const preview = publicFileViewUrl(choice?.previewFileId, apiUrl);
  if (preview) return preview;
  const file = (variation?.variationFiles || [])[0];
  const direct = file?.viewUrl || file?.cachedViewUrl || '';
  if (direct) return direct;
  return publicFileViewUrl(file?.id, apiUrl);
}

export function choiceFromShapeResponse(body: any, sourceFileId: string): ShapeChoice | null {
  const previewId = body?.preview?.id;
  if (previewId == null || previewId === '') return null;
  const mode = body?.shapeMode === 'silhouette' ? 'silhouette' : 'cutout';
  return {
    shapeMode: mode,
    sourceFileId: String(sourceFileId),
    previewFileId: String(previewId),
    cutFileId: body?.cut?.id != null ? String(body.cut.id) : undefined,
  };
}

function eachVariation(source: any, visit: (variation: any) => void) {
  (source?.variations || []).forEach(visit);
  (source?.variationsGroups || []).forEach((group: any) => {
    (group?.variations || []).forEach(visit);
  });
}

/** Attach the shaped preview as the client draft and the SVG as a client file. */
export function withShapeCheckout(jobData: any, formValues?: any) {
  const previews: string[] = [];
  const cuts: string[] = [];
  const seen = new Set<string>();
  const take = (variation: any) => {
    const choice = parseShapeChoice(variation?.value);
    if (!choice) return;
    if (seen.has(choice.previewFileId)) return;
    seen.add(choice.previewFileId);
    previews.push(choice.previewFileId);
    if (choice.cutFileId) cuts.push(choice.cutFileId);
  };
  eachVariation(formValues, take);
  eachVariation(jobData, take);
  if (!previews.length) return jobData;
  const existing = Array.isArray(jobData?.clientFiles) ? jobData.clientFiles : [];
  return {
    ...jobData,
    clientFiles: [
      ...existing,
      ...cuts.map((id) => ({ file: { id }, objectId: id })),
    ],
    ownDrafts: [{
      accepted: Math.floor(Date.now() / 1000),
      images: previews.map((id) => ({ id })),
    }],
  };
}
