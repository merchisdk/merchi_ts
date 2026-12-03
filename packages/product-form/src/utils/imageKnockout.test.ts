import { FieldType } from './types';
import {
  embossFaceColour,
  parseCssHexColour,
  recessColour,
  resolveEmbossFaceColour,
} from './engravedEffect';
import {
  buildKnockoutMaskAlphas,
  DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
  imageUsesAlphaChannel,
  knockoutEngravedSurface,
} from './imageKnockout';
import {
  engravedImagePatchForTemplate,
  inferImageTargetFieldId,
  imageFillSourceFieldId,
  knockoutOptionsForRender,
  mergeKnockoutOptions,
  seedOrSyncCanvas,
  usesImageKnockout,
} from './draftTemplates';
import { knockoutOptionsFromObject } from './imageKnockout';

function rgba(width: number, height: number, pixels: number[][]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  pixels.forEach((channels, index) => {
    const offset = index * 4;
    data[offset] = channels[0];
    data[offset + 1] = channels[1];
    data[offset + 2] = channels[2];
    data[offset + 3] = channels[3] ?? 255;
  });
  return data;
}

test('buildKnockoutMaskAlphas respects PNG alpha and near-white fallback', () => {
  const transparent = buildKnockoutMaskAlphas({
    width: 2,
    height: 1,
    data: rgba(2, 1, [
      [20, 20, 20, 255],
      [0, 0, 0, 0],
    ]),
  });
  expect(transparent[0]).toBe(255);
  expect(transparent[1]).toBe(0);

  const jpg = buildKnockoutMaskAlphas({
    width: 3,
    height: 1,
    data: rgba(3, 1, [
      [255, 255, 255, 255],
      [30, 30, 30, 255],
      [250, 250, 250, 255],
    ]),
  }, DEFAULT_KNOCKOUT_WHITE_THRESHOLD);
  expect(jpg[0]).toBe(0);
  expect(jpg[1]).toBeGreaterThan(200);
  expect(jpg[2]).toBe(0);
});

test('imageUsesAlphaChannel detects meaningful transparency', () => {
  expect(imageUsesAlphaChannel({
    width: 2,
    height: 1,
    data: rgba(2, 1, [
      [0, 0, 0, 255],
      [0, 0, 0, 255],
    ]),
  })).toBe(false);
  expect(imageUsesAlphaChannel({
    width: 2,
    height: 1,
    data: rgba(2, 1, [
      [0, 0, 0, 255],
      [0, 0, 0, 0],
    ]),
  })).toBe(true);
});

test('image_fill bindings resolve colour source and target fields', () => {
  const template = {
    width: 1000,
    height: 500,
    customisationMap: {
      knockoutDefaults: { whiteThreshold: 240 },
      fieldBindings: [
        { fieldId: 419181, role: 'image_fill', targetFieldId: 9001, knockout: { engravedDepth: true } },
        { fieldId: 9001, role: 'image', regionRole: 'print_area' },
      ],
    },
  };
  expect(inferImageTargetFieldId(
    { id: 419181, fieldType: FieldType.COLOUR_SELECT },
    template,
    [{ id: 9001, fieldType: FieldType.FILE_UPLOAD }],
  )).toBe(9001);
  expect(imageFillSourceFieldId(9001, template)).toBe(419181);
  expect(mergeKnockoutOptions(template, 419181, 9001)).toEqual({
    whiteThreshold: 240,
    engravedDepth: true,
    colourMode: 'auto',
  });
});

test('mergeKnockoutOptions reads darkenFactor and lightenFactor', () => {
  const template = {
    customisationMap: {
      fieldBindings: [{
        fieldId: 2,
        role: 'text_fill',
        targetFieldId: 3,
        knockout: {
          engravedDepth: true,
          darkenFactor: 0.9,
          lightenFactor: 1.12,
        },
      }],
    },
  };
  expect(mergeKnockoutOptions(template, 2, 3)).toMatchObject({
    darkenFactor: 0.9,
    lightenFactor: 1.12,
  });
});

test('mergeKnockoutOptions reads relief depth settings and lets a binding override defaults', () => {
  const template = {
    customisationMap: {
      knockoutDefaults: {
        bumpScale: 2,
        bumpBlur: 1,
        reliefDepth: 40,
        rimWidth: 6,
        rimShadow: 0.2,
        rimHighlight: 0.3,
        bevelStrength: 0.5,
        textureMaxEdge: 1024,
      },
      fieldBindings: [{
        fieldId: 2,
        role: 'text_fill',
        targetFieldId: 3,
        knockout: {
          engravedDepth: true,
          bumpScale: 8,
          textureMaxEdge: 4096,
          rimWidth: 14,
        },
      }],
    },
  };
  expect(mergeKnockoutOptions(template, 2, 3)).toMatchObject({
    engravedDepth: true,
    bumpScale: 8,
    bumpBlur: 1,
    reliefDepth: 40,
    rimWidth: 14,
    rimShadow: 0.2,
    rimHighlight: 0.3,
    bevelStrength: 0.5,
    textureMaxEdge: 4096,
  });
  expect(knockoutOptionsFromObject({
    merchiFieldId: 3,
    colourFieldId: 2,
  }, template)).toMatchObject({
    bumpScale: 8,
    rimWidth: 14,
    textureMaxEdge: 4096,
  });
});

test('mergeKnockoutOptions reads insideBlend and keepImageColours', () => {
  const template = {
    customisationMap: {
      fieldBindings: [{
        fieldId: 2,
        role: 'image_fill',
        targetFieldId: 9,
        knockout: {
          engravedDepth: true,
          relief: 'emboss',
          insideBlend: 0.71,
          keepImageColours: true,
        },
      }],
    },
  };
  expect(mergeKnockoutOptions(template, 2, 9)).toMatchObject({
    insideBlend: 0.71,
    keepImageColours: true,
    relief: 'emboss',
  });
  expect(knockoutOptionsFromObject({
    merchiFieldId: 9,
    colourFieldId: 2,
    engravedDepth: true,
  }, template)).toMatchObject({
    keepImageColours: true,
    insideBlend: 0.71,
  });
});

test('knockoutOptionsForRender forwards keepImageColours and insideBlend', () => {
  const template = {
    width: 1000,
    height: 500,
    customisationMap: {
      fieldBindings: [{
        fieldId: 2,
        role: 'image_fill',
        targetFieldId: 9,
        knockout: {
          engravedDepth: true,
          relief: 'deboss',
          insideBlend: 0.55,
          keepImageColours: true,
        },
      }],
    },
  };
  const state = {
    width: 1000,
    height: 500,
    objects: [{
      type: 'rect',
      fill: '#2f5fd0',
      x: 0,
      y: 0,
      width: 1000,
      height: 500,
    }],
  };
  const obj = {
    type: 'image',
    artworkRole: 'image_fill',
    merchiFieldId: 9,
    colourFieldId: 2,
    fill: '#cc0000',
    engravedDepth: true,
    x: 0,
    y: 0,
    width: 100,
    height: 100,
  };
  expect(knockoutOptionsForRender(state as any, obj as any, template)).toMatchObject({
    keepImageColours: true,
    insideBlend: 0.55,
    bandColour: '#2f5fd0',
  });
});

test('seedOrSyncCanvas applies image_fill knockout colour to uploaded artwork', () => {
  const template = {
    id: 4455,
    width: 1000,
    height: 500,
    editedByVariationFields: [{ id: 1 }, { id: 2 }],
    customisationMap: {
      fieldBindings: [
        { fieldId: 2, role: 'image_fill', targetFieldId: 1 },
      ],
    },
  };
  const state = seedOrSyncCanvas(null, template, [
    {
      variationFiles: [{ viewUrl: 'https://cdn.example/logo.png' }],
      variationField: { id: 1, fieldType: FieldType.FILE_UPLOAD, name: 'Logo' },
    },
    {
      value: '7',
      selectableOptions: [{ optionId: 7, colour: '#ffffff', value: 'White' }],
      variationField: {
        id: 2,
        fieldType: FieldType.COLOUR_SELECT,
        name: 'Inside color',
      },
    },
  ]);
  const logo = state.objects.find((obj) => obj.merchiFieldId === 1);
  expect(logo?.artworkRole).toBe('image_fill');
  expect(logo?.fill).toBe('#ffffff');
  expect(usesImageKnockout(logo!)).toBe(true);
});

test('upload-side image_fill binding places logo and fills from colour field', () => {
  const template = {
    id: 1,
    width: 1000,
    height: 500,
    editedByVariationFields: [{ id: 1 }, { id: 2 }],
    customisationMap: {
      fieldBindings: [
        { fieldId: 1, role: 'image_fill', targetFieldId: 2 },
      ],
    },
  };
  const state = seedOrSyncCanvas(null, template, [
    {
      variationFiles: [{ viewUrl: 'https://cdn.example/upload.png' }],
      variationField: { id: 1, fieldType: FieldType.FILE_UPLOAD, name: 'Logo' },
    },
    {
      value: '3',
      selectableOptions: [{ optionId: 3, colour: '#112233', value: 'Navy' }],
      variationField: { id: 2, fieldType: FieldType.COLOUR_SELECT, name: 'Inside color' },
    },
  ]);
  const logo = state.objects.find((obj) => obj.merchiFieldId === 1 && obj.type === 'image');
  expect(logo?.src).toContain('upload.png');
  expect(logo?.artworkRole).toBe('image_fill');
  expect(logo?.fill).toBe('#112233');
});

test('image_fill colour and upload fields resolve from either binding direction', () => {
  const colourOnField = {
    customisationMap: {
      fieldBindings: [{ fieldId: 10, role: 'image_fill', targetFieldId: 20 }],
    },
  };
  const uploadOnField = {
    customisationMap: {
      fieldBindings: [{ fieldId: 20, role: 'image_fill', targetFieldId: 10 }],
    },
  };
  expect(imageFillSourceFieldId(20, colourOnField)).toBe(10);
  expect(imageFillSourceFieldId(20, uploadOnField)).toBe(10);
  expect(inferImageTargetFieldId(
    { id: 10, fieldType: FieldType.COLOUR_SELECT },
    colourOnField,
    [{ id: 20, fieldType: FieldType.FILE_UPLOAD }],
  )).toBe(20);
  expect(inferImageTargetFieldId(
    { id: 10, fieldType: FieldType.COLOUR_SELECT },
    uploadOnField,
    [{ id: 20, fieldType: FieldType.FILE_UPLOAD }],
  )).toBe(20);
});

test('colour field with text_fill and image_fill keeps text colour and logo knockout', () => {
  const template = {
    width: 1000,
    height: 500,
    editedByVariationFields: [{ id: 2 }, { id: 3 }, { id: 10 }],
    customisationMap: {
      fieldBindings: [
        { fieldId: 2, role: 'text_fill', targetFieldId: 3 },
        { fieldId: 2, role: 'image_fill', targetFieldId: 10 },
      ],
    },
  };
  const state = seedOrSyncCanvas(null, template, [
    {
      variationFiles: [{ viewUrl: 'https://cdn.example/mark.png' }],
      variationField: { id: 10, fieldType: FieldType.FILE_UPLOAD, name: 'Logo' },
    },
    {
      value: 'Hello',
      variationField: { id: 3, fieldType: FieldType.TEXT_INPUT, name: 'Message' },
    },
    {
      value: '5',
      selectableOptions: [{ optionId: 5, colour: '#abcdef', value: 'Silver' }],
      variationField: { id: 2, fieldType: FieldType.COLOUR_SELECT, name: 'Inside color' },
    },
  ]);
  const text = state.objects.find((obj) => obj.merchiFieldId === 3);
  const logo = state.objects.find((obj) => obj.merchiFieldId === 10);
  expect(text?.fill).toBe('#abcdef');
  expect(logo?.artworkRole).toBe('image_fill');
  expect(logo?.fill).toBe('#abcdef');
});

test('designer image patch applies knockout when template has image_fill', () => {
  const template = {
    customisationMap: {
      fieldBindings: [{ fieldId: 2, role: 'image_fill', targetFieldId: 1, knockout: { engravedDepth: true } }],
    },
  };
  const variations = [
    {
      value: '1',
      selectableOptions: [{ optionId: 1, colour: '#ff00aa', value: 'Pink' }],
      variationField: { id: 2, fieldType: FieldType.COLOUR_SELECT },
    },
    { variationField: { id: 1, fieldType: FieldType.FILE_UPLOAD } },
  ];
  expect(engravedImagePatchForTemplate(template, variations)).toMatchObject({
    artworkRole: 'image_fill',
    colourFieldId: 2,
    merchiFieldId: 1,
    fill: '#ff00aa',
    engravedDepth: true,
  });
});

test('knockoutEngravedSurface uses fill as deboss hint in auto colour mode', () => {
  const surface = knockoutEngravedSurface(
    { bandColour: '#00aa00', colourMode: 'auto' },
    '#cc0000',
    'deboss',
  );
  expect(surface.insideColourHint).toBe('#cc0000');
  const face = parseCssHexColour(recessColour(surface))!;
  expect(face.r).toBeGreaterThanOrEqual(178);
  expect(face.g).toBeLessThan(90);
});

test('knockoutOptionsForRender supplies picked fill for image_fill deboss', () => {
  const template = {
    customisationMap: {
      fieldBindings: [{
        fieldId: 2,
        role: 'image_fill',
        targetFieldId: 9,
        knockout: { engravedDepth: true, relief: 'deboss', colourMode: 'auto' },
      }],
    },
  };
  const state = {
    width: 200,
    height: 40,
    objects: [{
      type: 'rect',
      fill: '#00aa00',
      x: 0,
      y: 0,
      width: 200,
      height: 40,
    }],
  };
  const obj = {
    type: 'image',
    artworkRole: 'image_fill',
    merchiFieldId: 9,
    colourFieldId: 2,
    fill: '#cc0000',
    engravedDepth: true,
    x: 0,
    y: 0,
    width: 60,
    height: 40,
  };
  expect(knockoutOptionsForRender(state as any, obj as any, template)).toMatchObject({
    bandColour: '#00aa00',
    insideColourHint: '#cc0000',
    colourMode: 'auto',
  });
});

test('knockoutEngravedSurface respects flat vs auto fill for emboss', () => {
  const auto = knockoutEngravedSurface(
    { bandColour: '#cc0000', colourMode: 'auto' },
    '#0066dd',
    'emboss',
  );
  expect(auto.insideColourHint).toBeUndefined();
  expect(resolveEmbossFaceColour(auto).toLowerCase()).toBe(embossFaceColour('#cc0000').toLowerCase());

  const autoHint = knockoutEngravedSurface(
    { bandColour: '#cc0000', colourMode: 'auto', insideColourHint: '#0066dd' },
    '#111111',
    'emboss',
  );
  expect(resolveEmbossFaceColour(autoHint)).toBe('#0066dd');

  const flat = knockoutEngravedSurface(
    { bandColour: '#cc0000', colourMode: 'flat' },
    '#0066dd',
    'emboss',
  );
  expect(flat.insideColourHint).toBe('#0066dd');
  expect(resolveEmbossFaceColour(flat)).toBe('#0066dd');
});
