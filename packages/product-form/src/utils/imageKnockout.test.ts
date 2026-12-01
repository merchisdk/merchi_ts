import { FieldType } from './types';
import {
  buildKnockoutMaskAlphas,
  DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
  imageUsesAlphaChannel,
} from './imageKnockout';
import {
  inferImageTargetFieldId,
  imageFillSourceFieldId,
  mergeKnockoutOptions,
  seedOrSyncCanvas,
  usesImageKnockout,
} from './draftTemplates';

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
