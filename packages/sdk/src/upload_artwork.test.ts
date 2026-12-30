import {
  aspectRatioMatches,
  formatMm,
  longestSideMm,
  matchSizeBracket,
  mergeUploadSize,
  parseUploadSize,
  parseUploadValue,
  uploadValueLabel,
  writeUploadValue,
} from './upload_artwork.js';

test('parseUploadSize reads millimetres from shaped and plain upload JSON', () => {
  expect(parseUploadSize(JSON.stringify({
    shapeMode: 'cutout',
    sourceFileId: 'F1',
    previewFileId: 'F2',
    cutFileId: 'F3',
    widthMm: 60,
    heightMm: 45,
  }))).toEqual({ widthMm: 60, heightMm: 45 });
  expect(parseUploadSize({ widthMm: 60, heightMm: 45 })).toEqual({
    widthMm: 60,
    heightMm: 45,
  });
  expect(parseUploadSize('')).toBeNull();
  expect(parseUploadSize(JSON.stringify({ shapeMode: 'cutout', previewFileId: 'F2' }))).toBeNull();
});

test('mergeUploadSize keeps shape keys when writing size', () => {
  const merged = mergeUploadSize(JSON.stringify({
    shapeMode: 'cutout',
    sourceFileId: 'F1',
    previewFileId: 'F2',
    cutFileId: 'F3',
  }), 60, 45);
  expect(merged).toEqual({
    shapeMode: 'cutout',
    sourceFileId: 'F1',
    previewFileId: 'F2',
    cutFileId: 'F3',
    widthMm: 60,
    heightMm: 45,
  });
  expect(parseUploadValue(writeUploadValue(merged))?.previewFileId).toBe('F2');
});

test('uploadValueLabel matches the API display string', () => {
  expect(uploadValueLabel(JSON.stringify({
    shapeMode: 'cutout',
    previewFileId: 'F2',
    widthMm: 60,
    heightMm: 45,
  }))).toBe('Cutout, 60 x 45 mm');
  expect(uploadValueLabel(JSON.stringify({ widthMm: 60, heightMm: 45 }))).toBe('60 x 45 mm');
  expect(uploadValueLabel(JSON.stringify({ shapeMode: 'silhouette', previewFileId: 'F2' }))).toBe('Silhouette');
});

test('matchSizeBracket uses inclusive longest-side bounds and position order', () => {
  const brackets = [
    { id: 2, position: 1, minMm: 21, maxMm: 30 },
    { id: 1, position: 0, minMm: 11, maxMm: 20 },
    { id: 3, position: 2, minMm: 30, maxMm: 40 },
  ];
  expect(matchSizeBracket(brackets, 20)?.id).toBe(1);
  expect(matchSizeBracket(brackets, 21)?.id).toBe(2);
  expect(matchSizeBracket(brackets, 30)?.id).toBe(2);
  expect(matchSizeBracket(brackets, 10)).toBeNull();
});

test('parseUploadValue rejects invalid JSON and non-objects', () => {
  expect(parseUploadValue('{')).toBeNull();
  expect(parseUploadValue('[1]')).toBeNull();
  expect(parseUploadValue(null)).toBeNull();
  expect(parseUploadValue('')).toBeNull();
  expect(parseUploadSize({ width_mm: 12, height_mm: 8 })).toEqual({
    widthMm: 12,
    heightMm: 8,
  });
  expect(longestSideMm(10, 20)).toBe(20);
  expect(formatMm(Number.NaN)).toBe('0');
  expect(matchSizeBracket([{ id: 1, minMm: Number.NaN, maxMm: 10 }], 5)).toBeNull();
  expect(matchSizeBracket([{ id: 1, archived: 'yes', minMm: 1, maxMm: 10 }], 5)).toBeNull();
  expect(aspectRatioMatches(10, 0, 1)).toBe(false);
  expect(matchSizeBracket(null, 12)).toBeNull();
  expect(matchSizeBracket([{ id: 1, minMm: 1, maxMm: 10 }], Number.NaN)).toBeNull();
  expect(formatMm(12.5)).toBe('12.5');
  expect(longestSideMm(20, 10)).toBe(20);
  expect(uploadValueLabel('')).toBeNull();
  expect(parseUploadSize({ widthMm: 0, heightMm: 10 })).toBeNull();
  expect(parseUploadSize({ widthMm: 'nope', heightMm: 10 })).toBeNull();
  expect(mergeUploadSize('plain', 12, 8)).toEqual({ widthMm: 12, heightMm: 8 });
  expect(matchSizeBracket([
    { id: 2, minMm: 10, maxMm: 20 },
    { id: 1, minMm: 10, maxMm: 20 },
  ], 12)?.id).toBe(1);
  expect(aspectRatioMatches(10, 10, 1, 0)).toBe(true);
  expect(matchSizeBracket([
    { maxMm: 20 },
    { minMm: 1, maxMm: 20 },
  ], 12)).toEqual({ minMm: 1, maxMm: 20 });
});

test('aspectRatioMatches allows a 2 percent drift', () => {
  expect(aspectRatioMatches(60, 45, 60 / 45)).toBe(true);
  expect(aspectRatioMatches(61, 45, 60 / 45)).toBe(true);
  expect(aspectRatioMatches(70, 45, 60 / 45)).toBe(false);
});
