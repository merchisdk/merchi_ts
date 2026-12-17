export type ShapeMode = 'cutout' | 'silhouette';

export interface ShapeChoice {
  shapeMode: ShapeMode;
  keyringHole: boolean;
  sourceFileId: string;
  previewFileId: string;
  cutFileId?: string;
}

export interface ShapeControls {
  modes: ShapeMode[];
  allowKeyringHole: boolean;
  borderMm: number;
}

const SHAPE_NOTE = 'Use a transparent PNG or art on white. A photo on a busy background will not cut cleanly. A cut shape needs one PNG or JPG.';

export function shapeBorderMm(field: any): number {
  const value = Number(field?.shapeBorderMm);
  return Number.isFinite(value) && value > 0 ? value : 2.5;
}

/** Shopper controls, or null when this field does not cut a shape. */
export function shapeControls(field: any): ShapeControls | null {
  if (!field?.shapeFromArtwork) return null;
  return {
    modes: ['cutout', 'silhouette'],
    allowKeyringHole: Boolean(field.allowKeyringHole),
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
  return {
    shapeMode: mode,
    keyringHole: data.keyringHole === true,
    sourceFileId: String(data.sourceFileId || ''),
    previewFileId: String(data.previewFileId),
    cutFileId: data.cutFileId != null && data.cutFileId !== ''
      ? String(data.cutFileId)
      : undefined,
  };
}

export function shapeChoiceLabel(value: any): string | null {
  const choice = parseShapeChoice(value);
  if (!choice) return null;
  const name = choice.shapeMode === 'cutout' ? 'Cutout' : 'Silhouette';
  return choice.keyringHole ? `${name}, keyring hole` : name;
}

export function shapeChoiceValue(choice: ShapeChoice): string {
  return JSON.stringify({
    shapeMode: choice.shapeMode,
    keyringHole: Boolean(choice.keyringHole),
    sourceFileId: String(choice.sourceFileId),
    previewFileId: String(choice.previewFileId),
    cutFileId: choice.cutFileId != null ? String(choice.cutFileId) : '',
  });
}

export function previewFromShapeResponse(body: any): string {
  const preview = body?.preview || {};
  return String(preview.viewUrl || preview.cachedViewUrl || '');
}

export function choiceFromShapeResponse(body: any, sourceFileId: string): ShapeChoice | null {
  const previewId = body?.preview?.id;
  if (previewId == null || previewId === '') return null;
  const mode = body?.shapeMode === 'silhouette' ? 'silhouette' : 'cutout';
  return {
    shapeMode: mode,
    keyringHole: body?.keyringHole === true,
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
