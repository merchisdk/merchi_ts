import { valueString } from './variations';

test('measured file upload shows shape and size next to the file label', () => {
  expect(valueString({
    variationField: { fieldType: 3, measureArtwork: true },
    variationFiles: [{ id: 'F1' }],
    value: JSON.stringify({
      shapeMode: 'cutout',
      previewFileId: 'F2',
      widthMm: 60,
      heightMm: 45,
    }),
  })).toBe('uploaded file, Cutout, 60 x 45 mm');
});

test('file upload without measurement keeps the file label', () => {
  expect(valueString({
    variationField: { fieldType: 3, measureArtwork: false },
    variationFiles: [{ id: 'F1' }],
    value: '',
  })).toBe('uploaded file');
});
