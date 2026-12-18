import { FieldType } from './types';
import {
  blankTemplate,
  bboxToPixels,
  canvasKindForFieldType,
  clampOrigin,
  confineToRegion,
  movementLimitForObject,
  allowedColoursForText,
  colourChoiceFromFill,
  editorAllows,
  editorPolicyForField,
  editorPolicyForObject,
  normaliseAllowedColours,
  restrictedColourSwatches,
  defaultPlacement,
  designGroupCount,
  downloadableDraftTemplates,
  detachField,
  expandTextBox,
  fitInside,
  fitTextBox,
  inferArtworkRole,
  isTemplateVisible,
  normaliseCssColour,
  resolveArtworkRole,
  linkedVariationsForTemplate,
  productAllowsClientDesign,
  regionsForRole,
  approvalPreviewFrame,
  bodyColourPanel,
  confirmationCanvases,
  canvasHasCustomerArt,
  seedOrSyncCanvas,
  splitBbox,
  selectedOptionIdsFromVariations,
  textColourSwatches,
  variationCanvasContent,
  variationValuePathForGroup,
  visibleTemplatesForGroup,
  flipHorizontalAboutCenter,
  objectPointToArtboard,
  shouldLockImageAspect,
} from './draftTemplates';

test('productAllowsClientDesign requires drafting and client contribution', () => {
  expect(productAllowsClientDesign({})).toBe(false);
  expect(productAllowsClientDesign({ needsDrafting: true })).toBe(false);
  expect(productAllowsClientDesign({ allowClientDraftContribution: true })).toBe(false);
  expect(productAllowsClientDesign({
    needsDrafting: true,
    allowClientDraftContribution: true,
  })).toBe(true);
  expect(productAllowsClientDesign({
    needsDrafting: true,
    allowClientDraftContribution: true,
    draftTemplates: [],
  })).toBe(true);
  expect(productAllowsClientDesign({
    needsDrafting: true,
    allowClientDraftContribution: true,
    draftTemplates: [{ id: 1 }],
  })).toBe(true);
});

test('designGroupCount is 1 without group fields', () => {
  expect(designGroupCount({}, { variationsGroups: [{}, {}] })).toBe(1);
  expect(designGroupCount(
    { groupVariationFields: [{ id: 1 }] },
    { variationsGroups: [{}, {}, {}] }
  )).toBe(3);
});

test('isTemplateVisible requires every selectedBy option', () => {
  const selected = new Set([10, 20]);
  expect(isTemplateVisible({ selectedByVariationFieldOptions: [] }, selected)).toBe(true);
  expect(isTemplateVisible(
    { selectedByVariationFieldOptions: [{ id: 10 }] },
    selected
  )).toBe(true);
  expect(isTemplateVisible(
    { selectedByVariationFieldOptions: [{ id: 10 }, { id: 20 }] },
    selected
  )).toBe(true);
  expect(isTemplateVisible(
    { selectedByVariationFieldOptions: [{ id: 10 }, { id: 30 }] },
    selected
  )).toBe(false);
});

test('visibleTemplatesForGroup uses independent and group selections', () => {
  const product = {
    draftTemplates: [
      { id: 1, selectedByVariationFieldOptions: [] },
      { id: 2, selectedByVariationFieldOptions: [{ id: 99 }] },
    ],
  };
  expect(visibleTemplatesForGroup(product, [], []).map((t: any) => t.id)).toEqual([1]);
  expect(visibleTemplatesForGroup(
    product,
    [{ value: '99' }],
    []
  ).map((t: any) => t.id)).toEqual([1, 2]);
});

test('visibleTemplatesForGroup sorts outside before inside then by id', () => {
  const halfInch = 7101;
  const insideYes = 7102;
  const fullInch = 7103;
  const quarterInch = 9992;
  const threeQuarterInch = 9991;
  const requiresHalfInside = [{ id: halfInch }, { id: insideYes }];
  const requiresHalf = [{ id: halfInch }];
  const requiresFull = [{ id: fullInch }];
  const requiresFullInside = [{ id: fullInch }, { id: insideYes }];
  const requiresQuarter = [{ id: quarterInch }];
  const requiresQuarterInside = [{ id: quarterInch }, { id: insideYes }];
  const requiresThreeQuarter = [{ id: threeQuarterInch }];
  const requiresThreeQuarterInside = [{ id: threeQuarterInch }, { id: insideYes }];
  const draftTemplates = [
    { id: 3849, name: 'Inside 1 inch', selectedByVariationFieldOptions: requiresFullInside },
    { id: 3844, name: 'Outside 3/4 inch', selectedByVariationFieldOptions: requiresThreeQuarter },
    { id: 3846, name: 'Inside 1/2 inch', selectedByVariationFieldOptions: requiresHalfInside },
    { id: 3847, name: 'Inside 1/4 inch', selectedByVariationFieldOptions: requiresQuarterInside },
    { id: 3845, name: 'Outside 1 inch', selectedByVariationFieldOptions: requiresFull },
    { id: 3843, name: 'Outside 1/4 inch', selectedByVariationFieldOptions: requiresQuarter },
    { id: 3842, name: 'Outside 1/2 inch', selectedByVariationFieldOptions: requiresHalf },
    { id: 3848, name: 'Inside 3/4 inch', selectedByVariationFieldOptions: requiresThreeQuarterInside },
  ];
  const product = { draftTemplates };
  const apiOrder = draftTemplates.map((template) => template.id);
  const variations = [{ value: `${halfInch},${insideYes}` }];
  expect(visibleTemplatesForGroup(product, variations, []).map((t: any) => t.id)).toEqual([
    3842,
    3846,
  ]);
  expect(product.draftTemplates.map((template: any) => template.id)).toEqual(apiOrder);
});

test('downloadableDraftTemplates uses the templates for the current selection', () => {
  const product = {
    draftTemplates: [
      { id: 1, name: 'Shared', file: { downloadUrl: 'https://cdn.example/shared.png' } },
      {
        id: 2,
        name: 'Youth',
        file: { downloadUrl: 'https://cdn.example/youth.png' },
        selectedByVariationFieldOptions: [{ id: 9 }],
      },
    ],
  };
  expect(downloadableDraftTemplates(product, {}).map((template: any) => template.id)).toEqual([1]);
  expect(downloadableDraftTemplates(product, {
    variations: [{ value: '9' }],
  }).map((template: any) => template.id)).toEqual([1, 2]);
});

test('downloadableDraftTemplates offers every file when no template matches yet', () => {
  const product = {
    draftTemplates: [
      {
        id: 2,
        file: { id: 8 },
        selectedByVariationFieldOptions: [{ id: 9 }],
      },
    ],
  };
  expect(downloadableDraftTemplates(product, {}).map((template: any) => template.id)).toEqual([2]);
});

test('downloadableDraftTemplates skips templates without a file', () => {
  expect(downloadableDraftTemplates({
    draftTemplates: [{ id: 1, file: null }, { id: 2 }],
  }, {})).toEqual([]);
});

test('canvasKindForFieldType maps injectable types and skips the rest', () => {
  expect(canvasKindForFieldType(FieldType.TEXT_INPUT)).toBe('text');
  expect(canvasKindForFieldType(FieldType.FILE_UPLOAD)).toBe('image');
  expect(canvasKindForFieldType(FieldType.COLOUR_PICKER)).toBe('rect');
  expect(canvasKindForFieldType(FieldType.FIELD_INSTRUCTIONS)).toBe(null);
  expect(canvasKindForFieldType(FieldType.AREA)).toBe(null);
});

test('variationCanvasContent reads text, option labels, files and colours', () => {
  expect(variationCanvasContent({
    value: 'Hello',
    variationField: { fieldType: FieldType.TEXT_INPUT },
  })).toEqual({ kind: 'text', text: 'Hello' });

  expect(variationCanvasContent({
    value: '5,6',
    selectableOptions: [
      { optionId: 5, value: 'Red' },
      { optionId: 6, value: 'Large' },
    ],
    variationField: { fieldType: FieldType.CHECKBOX },
  })).toEqual({ kind: 'text', text: 'Red, Large' });

  expect(variationCanvasContent({
    variationFiles: [{ viewUrl: 'https://cdn.example/logo.png' }],
    variationField: { fieldType: FieldType.FILE_UPLOAD },
  })).toEqual({ kind: 'image', src: 'https://cdn.example/logo.png' });

  expect(variationCanvasContent({
    value: '#ff00aa',
    variationField: { fieldType: FieldType.COLOUR_PICKER },
  })).toEqual({ kind: 'rect', fill: '#ff00aa' });

  expect(variationCanvasContent({
    value: '12',
    variationField: {
      fieldType: FieldType.COLOUR_SELECT,
      options: [{ id: 12, colour: '#00aa00', value: 'Green' }],
    },
  })).toEqual({ kind: 'rect', fill: '#00aa00' });

  expect(variationCanvasContent({
    value: '12',
    variationField: { fieldType: FieldType.COLOUR_SELECT, options: [] },
  })).toEqual({ kind: 'rect', fill: undefined });
});

test('normaliseCssColour ignores option ids and keeps hex or names', () => {
  expect(normaliseCssColour('12', '#0a0')).toBe('#00aa00');
  expect(normaliseCssColour('Green')).toBe('Green');
  expect(normaliseCssColour(undefined, '')).toBeUndefined();
});

test('expandTextBox grows a short box from the centre and leaves a wider box', () => {
  const narrow = { x: 100, y: 40, width: 80, height: 50, text: 'example text' };
  const grown = expandTextBox(narrow, 140, 50);
  expect(grown).toMatchObject({ x: 70, y: 40, width: 140, height: 50 });
  expect(expandTextBox(grown, 100, 40)).toBe(grown);
});

test('fitTextBox shrinks to the text instead of the region', () => {
  const fitted = fitTextBox({
    x: 0,
    y: 0,
    width: 800,
    height: 200,
    text: 'Hi',
    fontSize: 40,
  });
  expect(fitted.width).toBeLessThan(200);
  expect(fitted.height).toBeLessThan(80);
  expect(fitted.x).toBeGreaterThan(200);
});

test('linkedVariationsForTemplate only returns editedBy fields', () => {
  const template = { editedByVariationFields: [{ id: 2 }] };
  const variations = [
    { variationField: { id: 1, fieldType: FieldType.TEXT_INPUT } },
    { variationField: { id: 2, fieldType: FieldType.TEXT_INPUT }, value: 'A' },
  ];
  expect(linkedVariationsForTemplate(template, variations)).toHaveLength(1);
  expect(linkedVariationsForTemplate({ editedByVariationFields: [] }, variations)).toHaveLength(0);
});

test('seedOrSyncCanvas places linked fields and updates content only', () => {
  const template = {
    id: 8,
    width: 1000,
    height: 1000,
    editedByVariationFields: [{ id: 1 }, { id: 2 }],
    customisationMap: {
      regions: [
        { role: 'text_placeholder', bbox: [0.1, 0.1, 0.4, 0.1] },
        { role: 'print_area', bbox: [0.2, 0.3, 0.5, 0.4] },
      ],
    },
  };
  const first = seedOrSyncCanvas(null, template, [
    { variationField: { id: 1, fieldType: FieldType.TEXT_INPUT }, value: 'Acme' },
    {
      variationField: { id: 2, fieldType: FieldType.FILE_UPLOAD },
      variationFiles: [{ viewUrl: 'https://cdn.example/a.png' }],
    },
  ]);
  expect(first.objects).toHaveLength(2);
  const text = first.objects.find((o) => o.type === 'text')!;
  expect(text.text).toBe('Acme');
  expect(text.width).toBeLessThan(200);
  expect(text.merchiFieldId).toBe(1);
  const image = first.objects.find((o) => o.type === 'image')!;
  expect(image.src).toBe('https://cdn.example/a.png');
  expect(image.x).toBeCloseTo(200);

  const movedCenter = 333 + text.width / 2;
  text.x = 333;
  const synced = seedOrSyncCanvas(first, template, [
    { variationField: { id: 1, fieldType: FieldType.TEXT_INPUT }, value: 'Beta' },
    {
      variationField: { id: 2, fieldType: FieldType.FILE_UPLOAD },
      variationFiles: [{ viewUrl: 'https://cdn.example/a.png' }],
    },
  ]);
  const syncedText = synced.objects.find((o) => o.merchiFieldId === 1)!;
  expect(syncedText.text).toBe('Beta');
  expect(syncedText.x + syncedText.width / 2).toBeCloseTo(movedCenter);
});

test('seedOrSyncCanvas clears bound text when variation value is empty', () => {
  const template = {
    width: 1000,
    height: 1000,
    editedByVariationFields: [{ id: 1 }],
  };
  const withPlaceholder = seedOrSyncCanvas({
    width: 1000,
    height: 1000,
    objects: [{
      id: 't1',
      type: 'text',
      merchiFieldId: 1,
      text: 'Text',
      x: 100,
      y: 100,
      width: 240,
      height: 80,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
    }],
  }, template, [
    { variationField: { id: 1, fieldType: FieldType.TEXT_INPUT }, value: '' },
  ]);
  const text = withPlaceholder.objects.find((o) => o.merchiFieldId === 1)!;
  expect(text.text).toBe('');
});

test('seedOrSyncCanvas keeps a customer text box and restores saved textStyle', () => {
  const template = {
    width: 1000,
    height: 1000,
    editedByVariationFields: [{ id: 1 }],
  };
  const savedStyle = {
    colour: '#abcdef',
    textSize: 72,
    font: 'Pacifico',
    align: 'right',
    x: 15,
    y: 25,
    width: 400,
    height: 80,
    rotation: 8,
    scaleX: 1.2,
    scaleY: 0.9,
  };
  const seeded = seedOrSyncCanvas(null, template, [{
    value: 'Saved',
    textStyle: savedStyle,
    variationField: { id: 1, fieldType: FieldType.TEXT_INPUT },
  }]);
  const linked = seeded.objects.find((obj) => obj.merchiFieldId === 1)!;
  expect(linked).toMatchObject({
    text: 'Saved',
    fill: '#abcdef',
    fontSize: 72,
    fontFamily: 'Pacifico',
    align: 'right',
    x: 15,
    y: 25,
    width: 400,
    height: 80,
    rotation: 8,
    scaleX: 1.2,
    scaleY: 0.9,
  });

  const withAdded = {
    ...seeded,
    objects: [
      ...seeded.objects,
      {
        id: 'added',
        type: 'text' as const,
        x: 40,
        y: 50,
        width: 320,
        height: 90,
        rotation: 12,
        scaleX: 1.4,
        scaleY: 0.8,
        text: 'Team night',
        fontSize: 56,
        fontFamily: 'Oswald',
        fill: '#112233',
        align: 'center',
      },
    ],
  };
  const synced = seedOrSyncCanvas(withAdded, template, [{
    value: 'Saved',
    textStyle: { ...savedStyle, x: 1, y: 1 },
    variationField: { id: 1, fieldType: FieldType.TEXT_INPUT },
  }]);
  expect(synced.objects.find((obj) => obj.merchiFieldId === 1)?.x).toBe(15);
  expect(synced.objects.find((obj) => obj.id === 'added')).toMatchObject({
    x: 40,
    y: 50,
    width: 320,
    height: 90,
    rotation: 12,
    scaleX: 1.4,
    scaleY: 0.8,
    text: 'Team night',
    fontSize: 56,
    fontFamily: 'Oswald',
    fill: '#112233',
    align: 'center',
  });
});

test('detachField prevents re-seeding that field', () => {
  const template = {
    width: 500,
    height: 500,
    editedByVariationFields: [{ id: 1 }],
  };
  const seeded = seedOrSyncCanvas(null, template, [
    { variationField: { id: 1, fieldType: FieldType.TEXT_INPUT }, value: 'Keep' },
  ]);
  const detached = detachField(seeded, seeded.objects[0].id);
  expect(detached.objects).toHaveLength(0);
  const again = seedOrSyncCanvas(detached, template, [
    { variationField: { id: 1, fieldType: FieldType.TEXT_INPUT }, value: 'Keep' },
  ]);
  expect(again.objects).toHaveLength(0);
});

test('regionsForRole and bboxToPixels convert fractional boxes', () => {
  expect(regionsForRole({
    regions: [
      { role: 'print_area', bbox: [0.1, 0.2, 0.3, 0.4] },
      { role: 'text_placeholder', bbox: [0, 0, 1, 1] },
    ],
  }, 'print_area')).toEqual([[0.1, 0.2, 0.3, 0.4]]);
  expect(bboxToPixels([0.1, 0.2, 0.3, 0.4], 1000, 500)).toEqual({
    x: 100,
    y: 100,
    width: 300,
    height: 200,
  });
});

test('resolveArtworkRole honours explicit image_fill bindings', () => {
  expect(resolveArtworkRole({
    id: 1,
    fieldType: FieldType.FILE_UPLOAD,
  }, {
    customisationMap: {
      fieldBindings: [{ fieldId: 1, role: 'image_fill', targetFieldId: 2 }],
    },
  }, [{ id: 2, fieldType: FieldType.COLOUR_SELECT }])).toBe('image_fill');
});

test('resolveArtworkRole prefers image_fill over text_fill on upload fields', () => {
  expect(resolveArtworkRole({
    id: 1,
    fieldType: FieldType.FILE_UPLOAD,
  }, {
    customisationMap: {
      fieldBindings: [
        { fieldId: 1, role: 'text_fill', targetFieldId: 3 },
        { fieldId: 1, role: 'image_fill', targetFieldId: 2 },
      ],
    },
  }, [
    { id: 2, fieldType: FieldType.COLOUR_SELECT },
    { id: 3, fieldType: FieldType.TEXT_INPUT },
  ])).toBe('image_fill');
});

test('resolveArtworkRole keeps both fill bindings on a shared colour field', () => {
  expect(resolveArtworkRole({
    id: 2,
    fieldType: FieldType.COLOUR_SELECT,
    name: 'Inside color',
  }, {
    customisationMap: {
      fieldBindings: [
        { fieldId: 2, role: 'image_fill', targetFieldId: 1 },
        { fieldId: 2, role: 'text_fill', targetFieldId: 3 },
      ],
    },
  }, [
    { id: 1, fieldType: FieldType.FILE_UPLOAD },
    { id: 3, fieldType: FieldType.TEXT_INPUT },
  ])).toBe('text_fill');
});

test('inferArtworkRole maps colour fields to text or base', () => {
  expect(inferArtworkRole({ fieldType: FieldType.FILE_UPLOAD })).toBe('image');
  expect(inferArtworkRole({ fieldType: FieldType.TEXT_INPUT })).toBe('text');
  expect(inferArtworkRole({
    fieldType: FieldType.COLOUR_PICKER,
    name: 'Text Colour',
  })).toBe('text_fill');
  expect(inferArtworkRole({
    fieldType: FieldType.COLOUR_SELECT,
    name: 'Wristband Colour',
  })).toBe('body_colour_fill');
});

test('resolveArtworkRole keeps named base-colour fields as body fills', () => {
  expect(resolveArtworkRole({
    id: 3,
    fieldType: FieldType.COLOUR_PICKER,
    name: 'Wristband Colour',
  }, {
    customisationMap: {
      fieldBindings: [{ fieldId: 3, role: 'text_fill', targetFieldId: 1 }],
    },
  }, [{ id: 1, fieldType: FieldType.TEXT_INPUT }])).toBe('body_colour_fill');
});

test('fitInside preserves ratio inside a box', () => {
  const fitted = fitInside({ x: 0, y: 0, width: 200, height: 100 }, 100, 100, true);
  expect(fitted.width).toBe(100);
  expect(fitted.height).toBe(100);
  expect(fitted.x).toBe(50);
  expect(fitInside({ x: 0, y: 0, width: 200, height: 100 }, 100, 100, false)).toEqual({
    x: 0, y: 0, width: 200, height: 100,
  });
});

test('colourChoiceFromFill selects the matching priced colour and leaves other colours', () => {
  const variation = {
    value: '1',
    selectableOptions: [
      { optionId: 1, value: 'Red', colour: '#ff0000', unitCost: 1 },
      { optionId: 2, value: 'Blue', colour: '#0000ff', unitCost: 3, available: false },
      { optionId: 3, value: 'Blue', colour: '#0000FF', unitCost: 2 },
    ],
    variationField: { fieldType: FieldType.COLOUR_SELECT },
  };
  expect(colourChoiceFromFill(variation, '#0000ff')).toEqual({ value: '3' });
  expect(colourChoiceFromFill(variation, '#00ff00')).toBeNull();
  expect(colourChoiceFromFill({ ...variation, value: '3' }, '#0000ff')).toBeNull();
  expect(colourChoiceFromFill({
    value: '#ff0000',
    variationField: { fieldType: FieldType.COLOUR_PICKER },
  }, '#0000ff')).toEqual({ value: '#0000ff' });
  expect(textColourSwatches(variation)?.map((swatch) => swatch.label)).toEqual(['Red', 'Blue']);
});

test('movement stays inside the text area or print area', () => {
  const template = {
    width: 1000,
    height: 500,
    customisationMap: {
      regions: [
        { role: 'print_area', bbox: [0.2, 0.2, 0.6, 0.6] },
        { role: 'text_placeholder', bbox: [0.1, 0.1, 0.3, 0.2] },
      ],
      fieldBindings: [{ fieldId: 4, role: 'text', regionRole: 'print_area' }],
    },
  };
  const text = { type: 'text', x: 0, y: 0, width: 100, height: 40, rotation: 0, scaleX: 1, scaleY: 1 };
  expect(movementLimitForObject(template, text)).toEqual({ x: 100, y: 50, width: 300, height: 100 });
  expect(movementLimitForObject(template, { ...text, merchiFieldId: 4 })).toEqual({
    x: 200, y: 100, width: 600, height: 300,
  });
  expect(movementLimitForObject(template, { type: 'image', x: 0, y: 0, width: 10, height: 10 })).toEqual({
    x: 200, y: 100, width: 600, height: 300,
  });
  expect(clampOrigin({ ...text, x: 0, y: 0 }, { x: 100, y: 50, width: 300, height: 100 })).toEqual({
    x: 100, y: 50,
  });
  const shrunk = confineToRegion(
    { ...text, x: 100, y: 50, width: 400, height: 40 },
    { x: 100, y: 50, width: 300, height: 100 },
  );
  expect(shrunk.scaleX).toBeCloseTo(0.75);
  expect(shrunk.x).toBeGreaterThanOrEqual(100);
  expect(shrunk.x + shrunk.width * shrunk.scaleX).toBeLessThanOrEqual(400.01);
});

test('editor permissions default to allowed and can limit a linked colour', () => {
  const template = {
    customisationMap: {
      fieldBindings: [
        { fieldId: 1, role: 'text', editor: { allowRotation: false, allowedColours: ['#FF0000', '#00FF00'] } },
        { fieldId: 9, role: 'text_fill', editor: { allowedColours: ['#ff0000', '#0000ff'] } },
      ],
    },
  };
  const policy = editorPolicyForField(template, 1);
  expect(editorAllows(policy, 'allowRotation')).toBe(false);
  expect(editorAllows(policy, 'allowScale')).toBe(true);
  expect(editorAllows(editorPolicyForField(template, 4), 'allowTextSize')).toBe(true);
  expect(normaliseAllowedColours(['#FF0000', 'nope', '#ff0000'])).toEqual(['#ff0000']);
  expect(allowedColoursForText(template, 1, 9)).toEqual(['#ff0000']);
  expect(restrictedColourSwatches(
    [{ colour: '#ff0000', label: 'Red' }, { colour: '#00ff00', label: 'Green' }],
    ['#ff0000'],
  )?.map((swatch) => swatch.label)).toEqual(['Red']);
  expect(restrictedColourSwatches(null, [])).toBeNull();
});

test('extra text and pictures use template limits, and a linked option keeps its own', () => {
  const template = {
    width: 1000,
    height: 500,
    customisationMap: {
      regions: [
        { role: 'print_area', bbox: [0.2, 0.2, 0.6, 0.6] },
        { role: 'text_placeholder', bbox: [0.1, 0.1, 0.3, 0.2] },
      ],
      fieldBindings: [{
        fieldId: 4,
        role: 'text',
        editor: { allowRotation: false },
        regionRole: 'text_placeholder',
      }],
      additionalEditor: {
        text: { allowTextSize: false, allowedColours: ['#111111'] },
        image: { allowScale: false },
        textRegionRole: 'print_area',
      },
    },
  };
  const box = { x: 0, y: 0, width: 10, height: 10, rotation: 0, scaleX: 1, scaleY: 1 };
  expect(editorAllows(editorPolicyForObject(template, { type: 'text' }), 'allowTextSize')).toBe(false);
  expect(editorAllows(editorPolicyForObject(template, { type: 'text' }), 'allowRotation')).toBe(true);
  expect(editorAllows(
    editorPolicyForObject(template, { type: 'text', merchiFieldId: 4 }),
    'allowRotation',
  )).toBe(false);
  expect(editorAllows(editorPolicyForObject(template, { type: 'image' }), 'allowScale')).toBe(false);
  expect(movementLimitForObject(template, { type: 'text', ...box })).toEqual({
    x: 200, y: 100, width: 600, height: 300,
  });
  expect(movementLimitForObject(template, { type: 'text', merchiFieldId: 4, ...box })).toEqual({
    x: 100, y: 50, width: 300, height: 100,
  });
});

test('variationValuePathForGroup uses the design group before another group', () => {
  const form = {
    variations: [{ variationField: { id: 8 } }],
    variationsGroups: [
      { variations: [{ variationField: { id: 4 } }] },
      { variations: [{ variationField: { id: 4 } }, { variationField: { id: 5 } }] },
    ],
  };
  expect(variationValuePathForGroup(form, 4, 1)).toBe('variationsGroups[1].variations[0].value');
  expect(variationValuePathForGroup(form, 8, 1)).toBe('variations[0].value');
});

test('seedOrSyncCanvas applies a linked colour to text instead of a rect', () => {
  const template = {
    width: 1000,
    height: 1000,
    editedByVariationFields: [{ id: 1 }, { id: 2 }],
    customisationMap: {
      fieldBindings: [
        { fieldId: 1, role: 'text' },
        { fieldId: 2, role: 'text_fill', targetFieldId: 1 },
      ],
    },
  };
  const seeded = seedOrSyncCanvas(null, template, [
    { variationField: { id: 1, fieldType: FieldType.TEXT_INPUT }, value: 'Hello' },
    { variationField: { id: 2, fieldType: FieldType.COLOUR_PICKER }, value: '#ff0000' },
  ]);
  expect(seeded.objects).toHaveLength(1);
  expect(seeded.objects[0].text).toBe('Hello');
  expect(seeded.objects[0].fill).toBe('#ff0000');
});

test('confirmation refreshes a side that is not currently open', () => {
  const outside = { id: 1, width: 400, height: 80, editedByVariationFields: [{ id: 3 }] };
  const inside = { id: 2, width: 400, height: 80, editedByVariationFields: [{ id: 3 }] };
  const variations = [{
    variationField: { id: 3, fieldType: FieldType.COLOUR_PICKER, name: 'Base colour' },
    value: '#22aa44',
  }];
  const openInside = {
    width: 400,
    height: 80,
    objects: [{
      id: 'text',
      type: 'text' as const,
      x: 0,
      y: 0,
      width: 200,
      height: 40,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      text: 'This is the inside the band?',
    }],
  };
  const faces = confirmationCanvases(
    [outside, inside, { id: 3, width: 10, height: 10 }],
    0,
    inside.id,
    openInside,
    {},
    (templateId) => templateId === outside.id
      ? {
        width: 400,
        height: 80,
        objects: [{
          id: 'old',
          type: 'text' as const,
          x: 0,
          y: 0,
          width: 80,
          height: 20,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          text: 'Less gah',
        }],
      }
      : null,
    variations,
  );
  expect(faces.map((face) => face.template.id)).toEqual([1, 2]);
  expect(faces[1].state).toBe(openInside);
  expect(faces[0].state.objects.some((obj) => obj.text === 'Less gah')).toBe(true);
  expect(faces[0].state.objects.some((obj) => obj.fill === '#22aa44')).toBe(true);
});

test('seedOrSyncCanvas paints base colour even without a mapped region', () => {
  const template = {
    width: 1000,
    height: 1000,
    editedByVariationFields: [{ id: 3 }],
  };
  const variations = [
    {
      variationField: { id: 3, fieldType: FieldType.COLOUR_PICKER, name: 'Base colour' },
      value: '#00aa00',
    },
  ];
  const fallback = seedOrSyncCanvas(null, template, variations);
  expect(fallback.objects).toHaveLength(1);
  expect(fallback.objects[0].type).toBe('rect');
  expect(fallback.objects[0].fill).toBe('#00aa00');
  expect(fallback.objects[0].width).toBe(1000);
  expect(fallback.objects[0].locked).toBe(true);
  const withRegion = seedOrSyncCanvas(null, {
    ...template,
    customisationMap: {
      regions: [{ role: 'body_colour_fill', bbox: [0, 0.8, 1, 0.2] }],
    },
  }, variations);
  expect(withRegion.objects[0].y).toBeCloseTo(800);
  const fromPrintArea = seedOrSyncCanvas(null, {
    ...template,
    customisationMap: {
      regions: [{ role: 'print_area', bbox: [0.1, 0.4, 0.8, 0.15] }],
    },
  }, variations);
  expect(fromPrintArea.objects[0].x).toBeCloseTo(100);
  expect(fromPrintArea.objects[0].width).toBeCloseTo(800);
});

test('segmentation places one non-overlapping slice per background colour', () => {
  const template = {
    width: 1000,
    height: 400,
    editedByVariationFields: [{ id: 1 }, { id: 2 }],
    customisationMap: {
      bodyColourStrategy: 'segmentation',
      bodyColourFieldIds: [1, 2],
      fieldBindings: [
        { fieldId: 1, role: 'body_colour_fill' },
        { fieldId: 2, role: 'body_colour_fill' },
      ],
    },
  };
  const seeded = seedOrSyncCanvas(null, template, [
    { variationField: { id: 1, fieldType: FieldType.COLOUR_PICKER, name: 'Band colour' }, value: '#ff0000' },
    { variationField: { id: 2, fieldType: FieldType.COLOUR_PICKER, name: 'Second colour' }, value: '#0000ff' },
  ]);
  const fills = seeded.objects.filter((obj) => obj.type === 'rect');
  expect(fills).toHaveLength(2);
  expect(fills[0].x + fills[0].width).toBeCloseTo(fills[1].x);
  expect(fills[0].width).toBeCloseTo(500);
  expect(fills[1].width).toBeCloseTo(500);
  expect(fills.map((obj) => obj.fill).sort()).toEqual(['#0000ff', '#ff0000']);
});

test('a repeatable colour follows Band style when the template has no saved style', () => {
  const template = {
    width: 900,
    height: 300,
    editedByVariationFields: [{ id: 7 }, { id: 8 }],
    customisationMap: {
      fieldBindings: [{ fieldId: 7, role: 'body_colour_fill' }],
      regions: [{ role: 'body_colour_fill', bbox: [0, 0.2, 1, 0.6] }],
    },
  };
  const style = {
    variationField: {
      id: 8,
      fieldType: FieldType.IMAGE_SELECT,
      name: 'Band style',
      options: [
        { id: 1, value: 'Solid' },
        { id: 2, value: 'Segmented (up to 3 colors)' },
        { id: 3, value: 'Swirl (up to 3 colors)' },
      ],
    },
    value: '2',
  };
  const colour = {
    variationField: {
      id: 7,
      fieldType: FieldType.COLOUR_PICKER,
      name: 'Band color',
      colourRepeatMax: 3,
    },
    value: '["#E23D3D","#22AA44"]',
  };
  const segmented = seedOrSyncCanvas(null, template, [colour, style]);
  const slices = segmented.objects.filter((obj) => obj.type === 'rect');
  expect(segmented.bodyColourMode).toBe('segmentation');
  expect(slices.map((obj) => obj.fill)).toEqual(['#E23D3D', '#22AA44']);
  expect(slices[0].width).toBeCloseTo(450);

  const swirl = seedOrSyncCanvas(null, template, [colour, { ...style, value: '3' }]);
  expect(swirl.bodyColourMode).toBe('mix');
  expect(swirl.objects[0].fillStyle).toBe('swirl');
  expect(swirl.objects[0].fills).toEqual(['#E23D3D', '#22AA44']);

  const solid = seedOrSyncCanvas(null, template, [colour, { ...style, value: '1' }]);
  expect(solid.bodyColourMode).toBeUndefined();
  expect(solid.objects.filter((obj) => obj.type === 'rect')).toHaveLength(1);
  expect(solid.objects[0].fill).toBe('#E23D3D');
});

test('one repeatable colour picker splits into a segment per colour', () => {
  const template = {
    width: 900,
    height: 300,
    editedByVariationFields: [{ id: 7 }],
    customisationMap: {
      bodyColourStrategy: 'segmentation',
      fieldBindings: [{ fieldId: 7, role: 'body_colour_fill' }],
    },
  };
  const seeded = seedOrSyncCanvas(null, template, [{
    variationField: {
      id: 7,
      fieldType: FieldType.COLOUR_PICKER,
      name: 'Band colors',
      colourRepeatMax: 3,
    },
    value: '["#FF0000","#00FF00","#0000FF"]',
  }]);
  const fills = seeded.objects.filter((obj) => obj.type === 'rect');
  expect(fills).toHaveLength(3);
  expect(fills.map((obj) => obj.fill)).toEqual(['#FF0000', '#00FF00', '#0000FF']);
  expect(fills[0].width).toBeCloseTo(300);
});

test('mix places one swirl fill for every background colour', () => {
  const template = {
    width: 800,
    height: 200,
    editedByVariationFields: [{ id: 1 }, { id: 2 }],
    customisationMap: {
      bodyColourStrategy: 'mix',
      bodyColourFieldIds: [1, 2],
    },
  };
  const seeded = seedOrSyncCanvas(null, template, [
    { variationField: { id: 1, fieldType: FieldType.COLOUR_SELECT, name: 'Band colour' }, value: '#112233' },
    { variationField: { id: 2, fieldType: FieldType.COLOUR_SELECT, name: 'Tip colour' }, value: '#abcdef' },
  ]);
  expect(seeded.objects).toHaveLength(1);
  expect(seeded.objects[0].fillStyle).toBe('swirl');
  expect(seeded.objects[0].fills).toEqual(['#112233', '#abcdef']);
  expect(splitBbox([0, 0, 1, 0.2], 2)).toEqual([
    [0, 0, 0.5, 0.2],
    [0.5, 0, 0.5, 0.2],
  ]);
});

test('base colour panel lists every assigned colour and the styles that are on', () => {
  const template = {
    width: 800,
    height: 200,
    editedByVariationFields: [{ id: 1 }, { id: 2 }],
    customisationMap: {
      bodyColourStrategy: 'mix',
      bodyColourModes: ['segmentation', 'mix'],
      bodyColourFieldIds: [1, 2],
    },
  };
  const variations = [
    { variationField: { id: 1, fieldType: FieldType.COLOUR_PICKER, name: 'Band colour' }, value: '#112233' },
    { variationField: { id: 2, fieldType: FieldType.COLOUR_PICKER, name: 'Tip colour' }, value: '#abcdef' },
  ];
  const panel = bodyColourPanel(template, variations, { width: 800, height: 200, objects: [] });
  expect(panel?.colours.map((colour) => colour.name)).toEqual(['Band colour', 'Tip colour']);
  expect(panel?.colours.map((colour) => colour.fill)).toEqual(['#112233', '#abcdef']);
  expect(panel?.modes).toEqual(['segmentation', 'mix']);
  expect(panel?.mode).toBe('mix');
  expect(bodyColourPanel(template, variations, {
    width: 800,
    height: 200,
    objects: [],
    bodyColourMode: 'segmentation',
  })?.mode).toBe('segmentation');
  expect(bodyColourPanel({
    ...template,
    customisationMap: { bodyColourStrategy: 'mix', bodyColourFieldIds: [1, 2] },
  }, variations, null)?.modes).toEqual(['mix']);
});

test('a customer style is kept when the template allows it', () => {
  const template = {
    width: 800,
    height: 200,
    editedByVariationFields: [{ id: 1 }, { id: 2 }],
    customisationMap: {
      bodyColourStrategy: 'mix',
      bodyColourModes: ['segmentation', 'mix'],
      bodyColourFieldIds: [1, 2],
    },
  };
  const variations = [
    { variationField: { id: 1, fieldType: FieldType.COLOUR_PICKER, name: 'Band colour' }, value: '#ff0000' },
    { variationField: { id: 2, fieldType: FieldType.COLOUR_PICKER, name: 'Tip colour' }, value: '#0000ff' },
  ];
  const swirl = seedOrSyncCanvas(null, template, variations);
  const again = seedOrSyncCanvas(swirl, template, variations);
  expect(again.objects[0].id).toBe(swirl.objects[0].id);
  const slices = seedOrSyncCanvas({ ...swirl, bodyColourMode: 'segmentation' }, template, variations);
  expect(slices.bodyColourMode).toBe('segmentation');
  expect(slices.objects.filter((obj) => obj.type === 'rect')).toHaveLength(2);
  expect(slices.objects.some((obj) => obj.fillStyle === 'swirl')).toBe(false);
});

test('the approval preview shows the band instead of the template sheet', () => {
  const template = {
    width: 3840,
    height: 287,
    customisationMap: {
      regions: [
        { bbox: [0.0094, 0.3484, 0.9609, 0.4042], role: 'body_colour_fill' },
        { bbox: [0.0112, 0.3728, 0.9505, 0.3519], role: 'print_area' },
      ],
    },
  };
  const frame = approvalPreviewFrame(template, {
    width: 3840,
    height: 287,
    objects: [
      { type: 'rect', x: 36, y: 100, width: 3690, height: 116 },
      { type: 'text', x: 200, y: 120, width: 800, height: 60, text: 'Lets go' },
    ],
  });
  expect(frame.y).toBeGreaterThan(80);
  expect(frame.y + frame.height).toBeLessThan(230);
  expect(frame.width).toBeGreaterThan(3000);
  expect(frame.height).toBeGreaterThan(90);
  expect(frame.height).toBeLessThan(160);

  const withMarginText = approvalPreviewFrame(template, {
    width: 3840,
    height: 287,
    objects: [{ type: 'text', x: 10, y: 4, width: 200, height: 30, text: 'Hi' }],
  });
  expect(withMarginText.y).toBe(4);

  expect(approvalPreviewFrame(
    { width: 400, height: 400 },
    { width: 400, height: 400, objects: [] },
  )).toEqual({ x: 0, y: 0, width: 400, height: 400 });
});

test('the product form style is used for every linked template', () => {
  const map = {
    bodyColourStrategy: 'mix',
    bodyColourModes: ['mix', 'segmentation'],
    bodyColourFieldIds: [1, 2],
  };
  const outside = {
    id: 10,
    width: 800,
    height: 200,
    editedByVariationFields: [{ id: 1 }, { id: 2 }],
    customisationMap: map,
  };
  const inside = { ...outside, id: 11 };
  const variations = [
    { variationField: { id: 1, fieldType: FieldType.COLOUR_PICKER, name: 'Band colour' }, value: '#ff0000' },
    { variationField: { id: 2, fieldType: FieldType.COLOUR_PICKER, name: 'Band colour 2' }, value: '#00ff00' },
    {
      variationField: {
        id: 9,
        fieldType: FieldType.IMAGE_SELECT,
        name: 'Band style',
        options: [
          { id: 3, value: 'Solid' },
          { id: 4, value: 'Segmented (up to 3 colours)' },
          { id: 5, value: 'Swirl (up to 3 colours)' },
        ],
      },
      value: '4',
    },
  ];
  const savedSwirl = seedOrSyncCanvas(null, outside, variations.map((item) => (
    item.variationField.id === 9 ? { ...item, value: '5' } : item
  )));
  expect(savedSwirl.bodyColourMode).toBe('mix');
  for (const template of [outside, inside]) {
    const seeded = seedOrSyncCanvas(
      { ...savedSwirl, bodyColourMode: 'mix' },
      template,
      variations,
    );
    expect(seeded.bodyColourMode).toBe('segmentation');
    expect(seeded.objects.filter((obj) => obj.type === 'rect')).toHaveLength(2);
    expect(seeded.objects.some((obj) => obj.fillStyle === 'swirl')).toBe(false);
  }
  expect(bodyColourPanel(outside, variations, savedSwirl)?.mode).toBe('segmentation');
});

test('seedOrSyncCanvas places an uploaded cutout on a blank template', () => {
  const seeded = seedOrSyncCanvas(null, blankTemplate(), [{
    value: JSON.stringify({
      shapeMode: 'cutout',
      sourceFileId: '1',
      previewFileId: '99',
      cutFileId: '100',
    }),
    variationFiles: [{ id: '1', viewUrl: 'https://cdn.example/raw.png' }],
    variationField: { id: 3, fieldType: FieldType.FILE_UPLOAD, name: 'Upload your artwork' },
  }], 'http://dev.localhost:5000/v6/');
  expect(seeded.objects).toHaveLength(1);
  expect(seeded.objects[0].type).toBe('image');
  expect(seeded.objects[0].src).toBe('http://dev.localhost:5000/v6/public-files/99/view/');
  expect(seeded.objects[0].shapedArtwork).toBe(true);
  expect(seeded.objects[0].width).toBeGreaterThan(900);
});

test('seedOrSyncCanvas leaves an unlinked upload off a template that links other fields', () => {
  const seeded = seedOrSyncCanvas(null, {
    width: 1000,
    height: 1000,
    file: { id: 4 },
    editedByVariationFields: [{ id: 1 }],
  }, [
    { value: 'Hello', variationField: { id: 1, fieldType: FieldType.TEXT_INPUT } },
    {
      variationFiles: [{ viewUrl: 'https://cdn.example/raw.png' }],
      variationField: { id: 3, fieldType: FieldType.FILE_UPLOAD },
    },
  ]);
  expect(seeded.objects.some((obj) => obj.src === 'https://cdn.example/raw.png')).toBe(false);
  expect(seeded.objects.some((obj) => obj.type === 'text')).toBe(true);
});

test('defaultPlacement stacks text and centres images', () => {
  const image = defaultPlacement('image', 0, 1000, 1000);
  expect(image.width).toBe(600);
  const text = defaultPlacement('text', 1, 1000, 1000);
  expect(text.y).toBeGreaterThan(40);
});

test('blankTemplate uses fallback artboard size', () => {
  expect(blankTemplate().id).toBe(0);
  expect(blankTemplate().width).toBe(1000);
});

test('selectedOptionIdsFromVariations parses csv values', () => {
  expect(Array.from(selectedOptionIdsFromVariations([
    { value: '1, 2' },
    { value: '2' },
  ])).sort()).toEqual([1, 2]);
});

function logoBox(patch: Record<string, number>) {
  return {
    id: 'logo',
    type: 'image' as const,
    x: 0,
    y: 10,
    width: 60,
    height: 40,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    ...patch,
  };
}

test('logo bitmap points follow translation, scale, flip, rotation, and offset', () => {
  const translated = objectPointToArtboard(logoBox({ x: 70, width: 80 }), 50.5, 20);
  expect(translated.x).toBeCloseTo(120.5);
  expect(translated.y).toBeCloseTo(30);

  const scaled = objectPointToArtboard(logoBox({ x: 180, width: 200, scaleX: 0.5 }), 190.5, 20);
  expect(scaled.x).toBeCloseTo(180 + 190.5 * 0.5);

  const flipped = objectPointToArtboard(logoBox({ x: 160, width: 90, scaleX: -1 }), 80.5, 20);
  expect(flipped.x).toBeCloseTo(160 - 80.5);

  const rotated = objectPointToArtboard(
    logoBox({ x: 120, y: 10, width: 20, height: 40, rotation: 90 }),
    10,
    34.5,
  );
  expect(rotated.x).toBeCloseTo(120 - 34.5, 4);
  expect(rotated.y).toBeCloseTo(20, 4);

  const offset = objectPointToArtboard(logoBox({ x: 160, width: 80, offsetX: 40 }), 70.5, 20);
  expect(offset.x).toBeCloseTo(190.5);
});

test('flip keeps the logo center fixed, including when it is rotated', () => {
  const box = logoBox({ x: 100, y: 40, width: 80, height: 50, rotation: 0, scaleX: 1, scaleY: 1 });
  const once = flipHorizontalAboutCenter(box);
  expect(once.scaleX).toBe(-1);
  expect(once.x).toBeCloseTo(180);
  expect(once.y).toBeCloseTo(40);
  const before = objectPointToArtboard(box, 40, 25);
  const after = objectPointToArtboard({ ...box, ...once }, 40, 25);
  expect(after.x).toBeCloseTo(before.x);
  expect(after.y).toBeCloseTo(before.y);
  const twice = flipHorizontalAboutCenter({ ...box, ...once });
  expect(twice.scaleX).toBeCloseTo(1);
  expect(twice.x).toBeCloseTo(100);
  expect(twice.y).toBeCloseTo(40);

  const turned = logoBox({ x: 40, y: 30, width: 80, height: 40, rotation: 35, scaleX: 1.2, scaleY: 0.8 });
  const spun = flipHorizontalAboutCenter(turned);
  const centerBefore = objectPointToArtboard(turned, 40, 20);
  const centerAfter = objectPointToArtboard({ ...turned, ...spun }, 40, 20);
  expect(centerAfter.x).toBeCloseTo(centerBefore.x);
  expect(centerAfter.y).toBeCloseTo(centerBefore.y);
  expect(spun.scaleX).toBeCloseTo(-1.2);
});

test('uploads stay ratio locked unless the template explicitly unlocks them', () => {
  const field = { id: 9, aspectRatioLock: false };
  expect(shouldLockImageAspect(field)).toBe(true);
  expect(shouldLockImageAspect(field, {
    customisationMap: { fieldBindings: [{ fieldId: 9, role: 'image_fill', targetFieldId: 3 }] },
  })).toBe(true);
  expect(shouldLockImageAspect(field, {
    customisationMap: {
      fieldBindings: [{ fieldId: 9, role: 'image', lockAspectRatio: false }],
    },
  })).toBe(false);
  expect(shouldLockImageAspect(field, {
    customisationMap: {
      fieldBindings: [{ fieldId: 4, role: 'image_fill', targetFieldId: 9, lockAspectRatio: false }],
    },
  })).toBe(false);
  expect(shouldLockImageAspect(field, {
    customisationMap: { lockImageAspectRatio: false },
  })).toBe(false);
  expect(shouldLockImageAspect(field, {
    customisationMap: { lockImageAspectRatio: true },
  })).toBe(true);
  expect(shouldLockImageAspect(field, undefined, false)).toBe(false);

  const template = {
    width: 1000,
    height: 400,
    editedByVariationFields: [{ id: 9 }],
    customisationMap: {
      regions: [{ role: 'print_area', bbox: [0.1, 0.2, 0.5, 0.5] }],
    },
  };
  const seeded = seedOrSyncCanvas(null, template, [{
    variationField: { id: 9, fieldType: FieldType.FILE_UPLOAD, aspectRatioLock: false },
    variationFiles: [{ viewUrl: 'https://cdn.example/logo.png' }],
  }]);
  const image = seeded.objects.find((obj) => obj.type === 'image');
  expect(image?.lockAspectRatio).toBe(true);
  image!.lockAspectRatio = false;
  const kept = seedOrSyncCanvas(seeded, template, [{
    variationField: { id: 9, fieldType: FieldType.FILE_UPLOAD, aspectRatioLock: false },
    variationFiles: [{ viewUrl: 'https://cdn.example/logo.png' }],
  }]);
  expect(kept.objects.find((obj) => obj.type === 'image')?.lockAspectRatio).toBe(false);
});

test('pattern repeat stays only while the upload or embroidery field allows it', () => {
  const template = {
    width: 400,
    height: 200,
    editedByVariationFields: [{ id: 3 }, { id: 16 }],
    customisationMap: {
      fieldBindings: [{ fieldId: 16, role: 'image', editor: { allowPatternRepeat: true } }],
    },
  };
  const upload = {
    variationField: { id: 3, fieldType: FieldType.FILE_UPLOAD },
    variationFiles: [{ viewUrl: 'https://cdn.example/a.png' }],
  };
  const embroidery = {
    variationField: { id: 16, fieldType: FieldType.EMBROIDERY, embroideryInputMode: 'file' },
    variationFiles: [{ viewUrl: 'https://cdn.example/b.png' }],
    value: '',
  };
  const seeded = seedOrSyncCanvas(null, template, [upload, embroidery]);
  for (const obj of seeded.objects) {
    if (obj.type === 'image') obj.patternRepeat = true;
  }
  const kept = seedOrSyncCanvas(seeded, template, [
    {
      ...upload,
      variationField: { ...upload.variationField, allowPatternRepeat: true },
    },
    embroidery,
  ]);
  expect(kept.objects.find((obj) => obj.merchiFieldId === 3)?.patternRepeat).toBe(true);
  expect(kept.objects.find((obj) => obj.merchiFieldId === 16)?.patternRepeat).toBe(true);

  const clearedUpload = seedOrSyncCanvas(kept, template, [upload, embroidery]);
  expect(clearedUpload.objects.find((obj) => obj.merchiFieldId === 3)?.patternRepeat).toBe(false);
  expect(clearedUpload.objects.find((obj) => obj.merchiFieldId === 16)?.patternRepeat).toBe(true);

  const noEditor = { ...template, customisationMap: { fieldBindings: [] } };
  const bothOff = seedOrSyncCanvas(kept, noEditor, [upload, embroidery]);
  expect(bothOff.objects.filter((obj) => obj.type === 'image').every((obj) => !obj.patternRepeat)).toBe(true);
});

test('canvasHasCustomerArt ignores band colour rectangles', () => {
  expect(canvasHasCustomerArt({
    objects: [{ type: 'rect', fill: '#ff0000' }],
  })).toBe(false);
  expect(canvasHasCustomerArt({
    objects: [{ type: 'text', text: '  ' }, { type: 'rect' }],
  })).toBe(false);
  expect(canvasHasCustomerArt({
    objects: [{ type: 'text', text: 'OUTSIDE MSG' }],
  })).toBe(true);
  expect(canvasHasCustomerArt({
    objects: [{ type: 'image', src: 'data:image/png;base64,abc' }],
  })).toBe(true);
});
