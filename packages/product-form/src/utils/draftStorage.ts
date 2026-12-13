import {
  DraftTemplateData,
  RenderedDraftPreview,
} from './types';
import {
  designGroupCount,
  templatesForGroup,
} from './draftTemplates';

export function draftStorageKey(productId: number | string): string {
  return `productDraftTemplate-${productId}`;
}

export function loadDrafts(productId: number | string): DraftTemplateData[] {
  if (typeof window === 'undefined' || productId == null) return [];
  try {
    const raw = window.localStorage.getItem(draftStorageKey(productId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDrafts(
  productId: number | string,
  drafts: DraftTemplateData[],
): void {
  if (typeof window === 'undefined' || productId == null) return;
  window.localStorage.setItem(draftStorageKey(productId), JSON.stringify(drafts));
}

export function clearDrafts(productId: number | string): void {
  if (typeof window === 'undefined' || productId == null) return;
  window.localStorage.removeItem(draftStorageKey(productId));
}

const DRAFT_WORK_PREFIXES = [
  'productDraftTemplate-',
  'productArtworkPath-',
  'productDesignMethod-',
  'productTemplateUploads-',
];

/** Drop every draft the browser remembered for one product. */
export function clearDraftWork(productId: number | string): void {
  if (typeof window === 'undefined' || productId == null) return;
  DRAFT_WORK_PREFIXES.forEach((prefix) => {
    window.localStorage.removeItem(`${prefix}${productId}`);
  });
}

/** Drop drafts saved for every product except the one being designed now. */
export function clearOtherProductDrafts(productId: number | string): void {
  if (typeof window === 'undefined' || productId == null) return;
  const keep = String(productId);
  try {
    const storage = window.localStorage;
    const stale: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key) continue;
      const prefix = DRAFT_WORK_PREFIXES.find((item) => key.startsWith(item));
      if (!prefix) continue;
      if (key.slice(prefix.length) !== keep) stale.push(key);
    }
    stale.forEach((key) => storage.removeItem(key));
  } catch {
    // Background cleanup is optional when browser storage is unavailable.
  }
}

export type ArtworkPath = 'self' | 'service';

export function artworkPathKey(productId: number | string): string {
  return `productArtworkPath-${productId}`;
}

export function loadArtworkPath(productId: number | string): ArtworkPath {
  if (typeof window === 'undefined' || productId == null) return 'self';
  try {
    return window.localStorage.getItem(artworkPathKey(productId)) === 'service'
      ? 'service'
      : 'self';
  } catch {
    return 'self';
  }
}

export function saveArtworkPath(
  productId: number | string,
  path: ArtworkPath,
): void {
  if (typeof window === 'undefined' || productId == null) return;
  try {
    window.localStorage.setItem(artworkPathKey(productId), path);
  } catch {
    // The artwork choice remains available in the open form.
  }
}

export type DesignMethod = 'designer' | 'templates';

export interface TemplateUpload {
  id: number | string;
  name: string;
  viewUrl?: string;
  downloadUrl?: string;
}

export function designMethodKey(productId: number | string): string {
  return `productDesignMethod-${productId}`;
}

export function loadDesignMethod(productId: number | string): DesignMethod {
  if (typeof window === 'undefined' || productId == null) return 'designer';
  try {
    return window.localStorage.getItem(designMethodKey(productId)) === 'templates'
      ? 'templates'
      : 'designer';
  } catch {
    return 'designer';
  }
}

export function saveDesignMethod(
  productId: number | string,
  method: DesignMethod,
): void {
  if (typeof window === 'undefined' || productId == null) return;
  try {
    window.localStorage.setItem(designMethodKey(productId), method);
  } catch {
    // The designer can open even when the browser cannot remember this preference.
  }
}

export function templateUploadsKey(productId: number | string): string {
  return `productTemplateUploads-${productId}`;
}

export function loadTemplateUploads(productId: number | string): TemplateUpload[] {
  if (typeof window === 'undefined' || productId == null) return [];
  try {
    const raw = window.localStorage.getItem(templateUploadsKey(productId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((file) => file?.id != null) : [];
  } catch {
    return [];
  }
}

export function saveTemplateUploads(
  productId: number | string,
  files: TemplateUpload[],
): void {
  if (typeof window === 'undefined' || productId == null) return;
  window.localStorage.setItem(templateUploadsKey(productId), JSON.stringify(files));
}

export function checkoutClientFiles(files: TemplateUpload[]) {
  return (files || [])
    .filter((file) => file?.id != null)
    .map((file) => ({
      file: { id: file.id },
      objectId: String(file.id),
    }));
}

/** Attach reuploaded templates as print files and as the job's client draft. */
export function templateCheckoutJob(jobData: any, files: TemplateUpload[]) {
  const clientFiles = checkoutClientFiles(files);
  const next = { ...jobData, clientFiles };
  if (!clientFiles.length) {
    delete next.ownDrafts;
    return next;
  }
  next.ownDrafts = [{
    accepted: Math.floor(Date.now() / 1000),
    images: clientFiles.map((entry) => ({ id: entry.file.id })),
  }];
  return next;
}

export function pruneDrafts(
  drafts: DraftTemplateData[],
  groupCount: number,
): DraftTemplateData[] {
  return (drafts || []).filter((draft) => draft.groupIndex < groupCount);
}

export function savedPreview(
  drafts: DraftTemplateData[],
  groupIndex: number,
  templateId: number,
): RenderedDraftPreview | undefined {
  const group = (drafts || []).find((draft) => draft.groupIndex === groupIndex);
  return (group?.templateData || []).find(
    (item) => item.templateId === templateId
  );
}

export function isPreviewComplete(preview?: RenderedDraftPreview | null): boolean {
  return Boolean(preview?.draft && preview?.canvasPreview);
}

export function upsertGroupTemplateDraft(
  drafts: DraftTemplateData[],
  productId: number,
  groupIndex: number,
  preview: RenderedDraftPreview,
): DraftTemplateData[] {
  const next = (drafts || []).map((draft) => ({
    ...draft,
    templateData: [...(draft.templateData || [])],
    previews: [...(draft.previews || [])],
  }));
  let group = next.find((draft) => draft.groupIndex === groupIndex);
  if (!group) {
    group = { groupIndex, productId, templateData: [], previews: [] };
    next.push(group);
  }
  const index = group.templateData.findIndex(
    (item) => item.templateId === preview.templateId
  );
  if (index >= 0) group.templateData[index] = preview;
  else group.templateData.push(preview);
  return next;
}

export function requiredDesignSlots(product: any, formValues: any) {
  const count = designGroupCount(product, formValues);
  const independent = formValues?.variations || [];
  const groups = formValues?.variationsGroups || [];
  const slots: { groupIndex: number; template: any }[] = [];
  for (let groupIndex = 0; groupIndex < count; groupIndex += 1) {
    const groupVars = groups[groupIndex]?.variations || [];
    for (const template of templatesForGroup(product, independent, groupVars)) {
      slots.push({ groupIndex, template });
    }
  }
  return slots;
}

export function missingDesignSlots(
  product: any,
  formValues: any,
  drafts: DraftTemplateData[],
) {
  const pruned = pruneDrafts(drafts, designGroupCount(product, formValues));
  return requiredDesignSlots(product, formValues).filter(
    ({ groupIndex, template }) =>
      !isPreviewComplete(savedPreview(pruned, groupIndex, template.id))
  );
}

/** Next template the shopper has not saved with Done, after the current one. */
export function nextUndoneDesignSlot(
  product: any,
  formValues: any,
  drafts: DraftTemplateData[],
  groupIndex: number,
  templateId: number,
): { groupIndex: number; templateIndex: number } | null {
  const slots = requiredDesignSlots(product, formValues);
  if (!slots.length) return null;
  const current = slots.findIndex(
    (slot) => slot.groupIndex === groupIndex
      && Number(slot.template?.id) === Number(templateId),
  );
  const start = current >= 0 ? current : -1;
  for (let step = 1; step <= slots.length; step += 1) {
    const slot = slots[(start + step) % slots.length];
    const id = Number(slot?.template?.id);
    if (!Number.isFinite(id)) continue;
    if (isPreviewComplete(savedPreview(drafts, slot.groupIndex, id))) continue;
    const templateIndex = slots
      .filter((item) => item.groupIndex === slot.groupIndex)
      .findIndex((item) => Number(item.template?.id) === id);
    return {
      groupIndex: slot.groupIndex,
      templateIndex: templateIndex >= 0 ? templateIndex : 0,
    };
  }
  return null;
}

export interface SavedTemplatePreview {
  groupIndex: number;
  templateId: number;
  name: string;
  canvasPreview: string;
}

/** Finished designs the shopper can reopen, in group and template order. */
export function savedTemplatePreviews(
  product: any,
  formValues: any,
  drafts: DraftTemplateData[],
): SavedTemplatePreview[] {
  return requiredDesignSlots(product, formValues).flatMap(({ groupIndex, template }) => {
    const templateId = Number(template?.id);
    const preview = savedPreview(drafts, groupIndex, templateId);
    if (!isPreviewComplete(preview) || !preview?.canvasPreview) return [];
    const name = String(template?.name || '').trim() || 'Artwork';
    return [{
      groupIndex,
      templateId,
      name,
      canvasPreview: preview.canvasPreview,
    }];
  });
}

export function completeGroupCount(product: any, formValues: any, drafts: DraftTemplateData[]) {
  const count = designGroupCount(product, formValues);
  const independent = formValues?.variations || [];
  const groups = formValues?.variationsGroups || [];
  let complete = 0;
  for (let groupIndex = 0; groupIndex < count; groupIndex += 1) {
    const templates = templatesForGroup(
      product,
      independent,
      groups[groupIndex]?.variations || [],
    );
    const allSaved = templates.every((template: any) =>
      isPreviewComplete(savedPreview(drafts, groupIndex, template.id))
    );
    if (allSaved) complete += 1;
  }
  return { complete, total: count };
}
