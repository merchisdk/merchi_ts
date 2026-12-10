import { slapBandCameraDirection } from './slapBandPreview';
import {
  normalizePreviewShape,
  previewShapeFromTemplate,
  resolvePreviewShape,
  slapBandPreviewSurfaces,
  slapBandShowsInside,
  SLAP_BAND_PREVIEW_SHAPE,
} from './previewShape';

test('slap band shape is explicit and does not claim the closed wristband file', () => {
  expect(normalizePreviewShape('slap_band')).toBe(SLAP_BAND_PREVIEW_SHAPE);
  expect(normalizePreviewShape('Slap Band')).toBe(SLAP_BAND_PREVIEW_SHAPE);
  expect(normalizePreviewShape('silicone-slap-bracelet.glb')).toBe(SLAP_BAND_PREVIEW_SHAPE);
  expect(normalizePreviewShape('slap_bands')).toBe(SLAP_BAND_PREVIEW_SHAPE);
  expect(normalizePreviewShape('band-fixed.glb')).toBeNull();
  expect(normalizePreviewShape('DualLayerWristband')).toBeNull();
  expect(normalizePreviewShape('')).toBeNull();
  expect(normalizePreviewShape(null)).toBeNull();
});

test('a draft template customisation map opts a product into the slap band', () => {
  const templates = [
    { id: 1, name: 'Outside', customisationMap: { previewShape: 'slap_band' } },
    { id: 2, name: 'Inside', customisationMap: { preview: { shape: 'slap band' } } },
  ];
  expect(previewShapeFromTemplate(templates[0])).toBe(SLAP_BAND_PREVIEW_SHAPE);
  expect(previewShapeFromTemplate({ customisation_map: { preview_shape: 'silicone slap bands' } }))
    .toBe(SLAP_BAND_PREVIEW_SHAPE);
  expect(resolvePreviewShape({ templates })).toBe(SLAP_BAND_PREVIEW_SHAPE);
  expect(resolvePreviewShape({
    modelName: 'band-fixed.glb',
    templates: [{ id: 3, name: 'Outside 1 inch' }],
  })).toBeNull();
  expect(resolvePreviewShape({ modelName: 'slap_band', templates: [] })).toBe(SLAP_BAND_PREVIEW_SHAPE);
});

test('slap band surfaces reuse wristband material names and infer outside and inside', () => {
  const inferred = slapBandPreviewSurfaces([], [
    { id: 10, name: 'Outside' },
    { id: 11, name: 'Inside' },
    { id: 12, name: 'Care card' },
  ]);
  expect(inferred).toEqual([
    { materialName: 'Body', role: 'body', regionIndex: 0 },
    { materialName: 'Print_outside', role: 'print', regionIndex: 0, templateId: 10 },
    { materialName: 'Print_inside', role: 'print', regionIndex: 0, templateId: 11 },
  ]);

  const wired = slapBandPreviewSurfaces([
    { materialName: 'Body', role: 'body', regionIndex: 0 },
    { materialName: 'Print_outside', role: 'print', regionIndex: 0, templateId: 81 },
    { materialName: 'Print_inside', role: 'print', regionIndex: 0, templateId: 82 },
    { materialName: 'Label', role: 'print', regionIndex: 0, templateId: 83 },
  ], [{ id: 10, name: 'Outside' }]);
  expect(wired.map((surface) => surface.materialName)).toEqual([
    'Body',
    'Print_outside',
    'Print_inside',
  ]);
  expect(wired.find((surface) => surface.materialName === 'Print_outside')?.templateId).toBe(81);
});

test('the inside template turns the laid out band over, and the outside camera stays in front', () => {
  const templates = [
    { id: 10, name: 'Outside' },
    { id: 11, name: 'Inside' },
  ];
  expect(slapBandShowsInside(templates, 11)).toBe(true);
  expect(slapBandShowsInside(templates, 10)).toBe(false);
  expect(slapBandShowsInside(templates, null)).toBe(false);
  const outside = slapBandCameraDirection(false);
  const inside = slapBandCameraDirection(true);
  expect(outside.z).toBeGreaterThan(0.9);
  expect(inside.z).toBeLessThan(-0.9);
  expect(outside.y).toBeGreaterThan(0);
  expect(outside.y).toBeLessThan(0.35);
});
