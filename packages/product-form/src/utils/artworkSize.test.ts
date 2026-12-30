import {
  defaultUploadSize,
  fitUploadSize,
  isUnmeasurableResponse,
  matchSizeBracket,
  mergeUploadSize,
  parseUploadSize,
  uploadAspectLocked,
  uploadSizeError,
  uploadValueLabel,
  writeMeasuredUploadValue,
} from './artworkSize';
import {
  parseShapeChoice,
  shapeChoiceValue,
  withPreservedUploadSize,
} from './shapeTemplate';

const field = {
  measureArtwork: true,
  widthFieldMin: 10,
  widthFieldMax: 100,
  heightFieldMin: 10,
  heightFieldMax: 80,
  areaStep: 1,
  sizeBrackets: [
    { id: 1, position: 0, minMm: 11, maxMm: 20 },
    { id: 2, position: 1, minMm: 21, maxMm: 30 },
  ],
};

test('aspect-locked width updates height from the measured ratio', () => {
  const fitted = fitUploadSize({
    widthMm: 40,
    heightMm: 10,
    changed: 'width',
    lock: true,
    aspectRatio: 2,
    widthMin: 10,
    widthMax: 100,
    heightMin: 10,
    heightMax: 80,
  });
  expect(fitted).toEqual({ widthMm: 40, heightMm: 20 });
});

test('aspect-locked height updates width and stays inside bounds', () => {
  const fitted = fitUploadSize({
    widthMm: 10,
    heightMm: 70,
    changed: 'height',
    lock: true,
    aspectRatio: 2,
    widthMin: 10,
    widthMax: 100,
    heightMin: 10,
    heightMax: 80,
  });
  expect(fitted.widthMm / fitted.heightMm).toBeCloseTo(2, 5);
  expect(fitted.heightMm).toBeLessThanOrEqual(80);
  expect(fitted.widthMm).toBeLessThanOrEqual(100);
});

test('unlocked size clamps each side on its own', () => {
  expect(fitUploadSize({
    widthMm: 140,
    heightMm: 4,
    changed: 'width',
    lock: false,
    widthMin: 10,
    widthMax: 100,
    heightMin: 10,
    heightMax: 80,
  })).toEqual({ widthMm: 100, heightMm: 10 });
});

test('shape writers keep widthMm and heightMm', () => {
  const value = shapeChoiceValue({
    shapeMode: 'cutout',
    sourceFileId: 'F1',
    previewFileId: 'F2',
    cutFileId: 'F3',
    widthMm: 60,
    heightMm: 45,
  });
  expect(parseShapeChoice(value)).toEqual({
    shapeMode: 'cutout',
    sourceFileId: 'F1',
    previewFileId: 'F2',
    cutFileId: 'F3',
    widthMm: 60,
    heightMm: 45,
  });
  const next = withPreservedUploadSize({
    shapeMode: 'silhouette',
    sourceFileId: 'F1',
    previewFileId: 'F9',
    cutFileId: 'F8',
  }, value);
  expect(shapeChoiceValue(next)).toContain('"widthMm":60');
  expect(parseUploadSize(writeMeasuredUploadValue(value, 50, 25))).toEqual({
    widthMm: 50,
    heightMm: 25,
  });
  expect(mergeUploadSize('{"widthMm":1,"heightMm":1}', 60, 45)).toEqual({
    widthMm: 60,
    heightMm: 45,
  });
});

test('plain upload JSON stores millimetre size without shape keys', () => {
  const value = writeMeasuredUploadValue('', 60, 45);
  expect(JSON.parse(value)).toEqual({ widthMm: 60, heightMm: 45 });
  expect(uploadValueLabel(value)).toBe('60 x 45 mm');
});

test('PDF or AI measurement failure unlocks manual size entry', () => {
  expect(isUnmeasurableResponse(400, {
    code: 'ARTWORK_MEASURE_FAILED',
    message: 'This file cannot be measured. Enter width and height manually.',
  })).toBe(true);
  expect(uploadAspectLocked({ aspectRatioLock: true }, null)).toBe(false);
});

test('validation reports bounds and missing brackets', () => {
  expect(uploadSizeError(field, JSON.stringify({ widthMm: 8, heightMm: 12 }))).toMatch(/minimum/);
  expect(uploadSizeError(field, JSON.stringify({ widthMm: 40, heightMm: 20 }))).toMatch(/brackets/);
  expect(uploadSizeError(field, JSON.stringify({ widthMm: 24, heightMm: 18 }))).toBeNull();
  expect(uploadSizeError({ measureArtwork: false }, '')).toBeNull();
});

test('default size lands in a configured bracket', () => {
  const size = defaultUploadSize({
    aspectRatio: 4 / 3,
    field,
    preferredWidthMm: 50,
  });
  expect(size).toBeTruthy();
  expect(matchSizeBracket(field.sizeBrackets, Math.max(size!.widthMm, size!.heightMm))).toBeTruthy();
});
