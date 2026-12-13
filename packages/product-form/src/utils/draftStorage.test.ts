import {
  artworkPathKey,
  clearDrafts,
  clearDraftWork,
  clearOtherProductDrafts,
  completeGroupCount,
  draftStorageKey,
  isPreviewComplete,
  checkoutClientFiles,
  templateCheckoutJob,
  loadArtworkPath,
  loadDesignMethod,
  loadDrafts,
  loadTemplateUploads,
  missingDesignSlots,
  nextUndoneDesignSlot,
  pruneDrafts,
  requiredDesignSlots,
  savedPreview,
  savedTemplatePreviews,
  saveArtworkPath,
  saveDesignMethod,
  saveDrafts,
  saveTemplateUploads,
  upsertGroupTemplateDraft,
} from './draftStorage';
import { FieldType } from './types';

const product = {
  needsDrafting: true,
  allowClientDraftContribution: true,
  groupVariationFields: [{ id: 9 }],
  draftTemplates: [
    { id: 1, selectedByVariationFieldOptions: [], editedByVariationFields: [] },
  ],
};

test('draftStorageKey is per product', () => {
  expect(draftStorageKey(44)).toBe('productDraftTemplate-44');
});

test('clearDrafts removes saved artwork for a product', () => {
  if (typeof window === 'undefined' || !window.localStorage) return;
  saveDrafts(44, [{ groupIndex: 0, productId: 44, templateData: [], previews: [] }]);
  expect(loadDrafts(44)).toHaveLength(1);
  clearDrafts(44);
  expect(loadDrafts(44)).toEqual([]);
});

test('clearDraftWork removes the canvas, uploads, and design choices', () => {
  if (typeof window === 'undefined' || !window.localStorage) return;
  saveDrafts(44, [{ groupIndex: 0, productId: 44, templateData: [], previews: [] }]);
  saveArtworkPath(44, 'service');
  saveDesignMethod(44, 'templates');
  saveTemplateUploads(44, [{ id: 9, name: 'front.png' }]);
  clearDraftWork(44);
  expect(loadDrafts(44)).toEqual([]);
  expect(loadArtworkPath(44)).toBe('self');
  expect(loadDesignMethod(44)).toBe('designer');
  expect(loadTemplateUploads(44)).toEqual([]);
});

test('clearOtherProductDrafts keeps only the product being designed', () => {
  if (typeof window === 'undefined' || !window.localStorage) return;
  saveDrafts(44, [{ groupIndex: 0, productId: 44, templateData: [], previews: [] }]);
  saveDrafts(45, [{ groupIndex: 0, productId: 45, templateData: [], previews: [] }]);
  saveTemplateUploads(45, [{ id: 2, name: 'back.png' }]);
  saveDesignMethod(45, 'templates');
  clearOtherProductDrafts(44);
  expect(loadDrafts(44)).toHaveLength(1);
  expect(loadDrafts(45)).toEqual([]);
  expect(loadTemplateUploads(45)).toEqual([]);
  expect(loadDesignMethod(45)).toBe('designer');
  clearDraftWork(44);
});

test('artwork path defaults to self and can switch to the free design service', () => {
  if (typeof window === 'undefined' || !window.localStorage) return;
  window.localStorage.removeItem(artworkPathKey(44));
  expect(loadArtworkPath(44)).toBe('self');
  saveArtworkPath(44, 'service');
  expect(loadArtworkPath(44)).toBe('service');
  saveArtworkPath(44, 'self');
  expect(loadArtworkPath(44)).toBe('self');
});

test('template uploads are remembered and shaped for checkout', () => {
  if (typeof window === 'undefined' || !window.localStorage) return;
  expect(loadDesignMethod(44)).toBe('designer');
  saveDesignMethod(44, 'templates');
  expect(loadDesignMethod(44)).toBe('templates');
  saveTemplateUploads(44, [{ id: 9, name: 'front.png', viewUrl: 'https://cdn.example/front.png' }]);
  expect(loadTemplateUploads(44)).toEqual([
    { id: 9, name: 'front.png', viewUrl: 'https://cdn.example/front.png' },
  ]);
  expect(checkoutClientFiles(loadTemplateUploads(44))).toEqual([
    { file: { id: 9 }, objectId: '9' },
  ]);
  const quoted = { quantity: 100, ownDrafts: [] as unknown[] };
  const withUpload = templateCheckoutJob(quoted, loadTemplateUploads(44));
  expect(withUpload.clientFiles).toEqual([{ file: { id: 9 }, objectId: '9' }]);
  expect(withUpload.ownDrafts).toEqual([
    { accepted: expect.any(Number), images: [{ id: 9 }] },
  ]);
  const withoutUpload = templateCheckoutJob(quoted, []);
  expect(withoutUpload.clientFiles).toEqual([]);
  expect(withoutUpload.ownDrafts).toBeUndefined();
  saveTemplateUploads(44, []);
  saveDesignMethod(44, 'designer');
});

test('upsert and prune keep per-group template drafts', () => {
  let drafts = upsertGroupTemplateDraft([], 44, 0, {
    templateId: 1,
    draft: 'data:a',
    canvasPreview: 'data:b',
  });
  drafts = upsertGroupTemplateDraft(drafts, 44, 1, {
    templateId: 1,
    draft: 'data:c',
    canvasPreview: 'data:d',
  });
  expect(drafts).toHaveLength(2);
  expect(savedPreview(drafts, 1, 1)?.draft).toBe('data:c');
  expect(pruneDrafts(drafts, 1)).toHaveLength(1);
});

test('missingDesignSlots reports unsaved group templates', () => {
  const formValues = {
    variations: [],
    variationsGroups: [{ variations: [] }, { variations: [] }],
  };
  expect(requiredDesignSlots(product, formValues)).toHaveLength(2);
  expect(missingDesignSlots(product, formValues, [])).toHaveLength(2);
  const saved = upsertGroupTemplateDraft([], 1, 0, {
    templateId: 1,
    draft: 'x',
    canvasPreview: 'y',
  });
  expect(missingDesignSlots(product, formValues, saved)).toHaveLength(1);
  expect(completeGroupCount(product, formValues, saved)).toEqual({
    complete: 1,
    total: 2,
  });
});

test('savedTemplatePreviews lists finished templates in slot order', () => {
  const formValues = {
    variations: [],
    variationsGroups: [{ variations: [] }, { variations: [] }],
  };
  const named = {
    ...product,
    draftTemplates: [
      { id: 1, name: 'Front', selectedByVariationFieldOptions: [], editedByVariationFields: [] },
      { id: 2, name: 'Back', selectedByVariationFieldOptions: [], editedByVariationFields: [] },
    ],
  };
  let drafts = upsertGroupTemplateDraft([], 1, 0, {
    templateId: 2,
    draft: 'back',
    canvasPreview: 'data:back',
  });
  drafts = upsertGroupTemplateDraft(drafts, 1, 1, {
    templateId: 1,
    draft: '',
    canvasPreview: 'data:incomplete',
  });
  drafts = upsertGroupTemplateDraft(drafts, 1, 1, {
    templateId: 2,
    draft: 'back-2',
    canvasPreview: 'data:back-2',
  });
  expect(savedTemplatePreviews(named, formValues, drafts)).toEqual([
    { groupIndex: 0, templateId: 2, name: 'Back', canvasPreview: 'data:back' },
    { groupIndex: 1, templateId: 2, name: 'Back', canvasPreview: 'data:back-2' },
  ]);
});

test('nextUndoneDesignSlot walks to the next template that has not been saved', () => {
  const formValues = {
    variations: [],
    variationsGroups: [{ variations: [] }],
  };
  const named = {
    ...product,
    draftTemplates: [
      { id: 1, name: 'Outside', selectedByVariationFieldOptions: [], editedByVariationFields: [] },
      { id: 2, name: 'Inside', selectedByVariationFieldOptions: [], editedByVariationFields: [] },
    ],
  };
  const savedOutside = upsertGroupTemplateDraft([], 1, 0, {
    templateId: 1,
    draft: 'outside',
    canvasPreview: 'data:outside',
  });
  expect(nextUndoneDesignSlot(named, formValues, savedOutside, 0, 1)).toEqual({
    groupIndex: 0,
    templateIndex: 1,
  });
  const bothSaved = upsertGroupTemplateDraft(savedOutside, 1, 0, {
    templateId: 2,
    draft: 'inside',
    canvasPreview: 'data:inside',
  });
  expect(nextUndoneDesignSlot(named, formValues, bothSaved, 0, 1)).toBeNull();
  const savedInside = upsertGroupTemplateDraft([], 1, 0, {
    templateId: 2,
    draft: 'inside',
    canvasPreview: 'data:inside',
  });
  expect(nextUndoneDesignSlot(named, formValues, savedInside, 0, 2)).toEqual({
    groupIndex: 0,
    templateIndex: 0,
  });
});

test('isPreviewComplete requires both pngs', () => {
  expect(isPreviewComplete({ templateId: 1, draft: '', canvasPreview: 'a' })).toBe(false);
  expect(isPreviewComplete({ templateId: 1, draft: 'a', canvasPreview: 'b' })).toBe(true);
});

test('gated templates drop out of required slots', () => {
  const gated = {
    ...product,
    draftTemplates: [{
      id: 2,
      selectedByVariationFieldOptions: [{ id: 77 }],
      editedByVariationFields: [{ id: 3, fieldType: FieldType.TEXT_INPUT }],
    }],
  };
  const hidden = missingDesignSlots(gated, {
    variations: [],
    variationsGroups: [{ variations: [] }],
  }, []);
  expect(hidden[0].template.id).toBe(0);
  const shown = missingDesignSlots(gated, {
    variations: [{ value: '77' }],
    variationsGroups: [{ variations: [] }],
  }, []);
  expect(shown[0].template.id).toBe(2);
});
