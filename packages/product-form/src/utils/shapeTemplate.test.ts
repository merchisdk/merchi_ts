import {
  choiceFromShapeResponse,
  isShapeImageFile,
  parseShapeChoice,
  preview3dVariation,
  previewFromShapeResponse,
  shapeChoiceLabel,
  shapeControls,
  shapeFormState,
  withShapeCheckout,
} from './shapeTemplate';

test('the 3D solid follows the field switch', () => {
  const cut = JSON.stringify({
    shapeMode: 'cutout',
    sourceFileId: '1',
    previewFileId: '2',
    cutFileId: '3',
  });
  const variations = [{
    value: cut,
    variationField: { shapePreview3d: false },
  }];
  expect(preview3dVariation(variations)).toBeNull();
  variations[0].variationField.shapePreview3d = true;
  expect(preview3dVariation(variations)?.value).toBe(cut);
});

test('shape controls appear only when the field allows a cut', () => {
  expect(shapeControls({ shapeFromArtwork: false })).toBeNull();
  expect(shapeControls({})).toBeNull();
  expect(shapeControls({ shapeFromArtwork: true, shapeBorderMm: 3 })).toEqual({
    modes: ['cutout', 'silhouette'],
    borderMm: 3,
  });
  expect(shapeControls({ shapeFromArtwork: true, shapeBorderMm: 0 })?.borderMm).toBe(0);
});

test('the form offers cutout and silhouette after one PNG, and hides them otherwise', () => {
  const off = shapeFormState({ shapeFromArtwork: false }, [{ id: 'a', mimetype: 'image/png' }]);
  expect(off.visible).toBe(false);

  const ready = shapeFormState(
    { shapeFromArtwork: true },
    [{ id: 'a', name: 'squirtle.png', mimetype: 'image/png' }],
  );
  expect(ready.visible).toBe(true);
  expect(ready.ready).toBe(true);
  expect(ready.controls?.modes).toEqual(['cutout', 'silhouette']);

  const pdf = shapeFormState(
    { shapeFromArtwork: true },
    [{ id: 'b', name: 'logo.pdf', mimetype: 'application/pdf' }],
  );
  expect(pdf.visible).toBe(true);
  expect(pdf.ready).toBe(false);
  expect(pdf.note).toMatch(/PNG or JPG/);

  const many = shapeFormState(
    { shapeFromArtwork: true },
    [{ id: 'a', mimetype: 'image/png' }, { id: 'b', mimetype: 'image/jpeg' }],
  );
  expect(many.ready).toBe(false);
});

test('a jpg name counts as a shape image', () => {
  expect(isShapeImageFile({ name: 'Art.JPEG' })).toBe(true);
  expect(isShapeImageFile({ name: 'art.gif' })).toBe(false);
});

test('the preview image comes from the endpoint response', () => {
  const body = {
    shapeMode: 'cutout',
    preview: { id: 'preview-1', viewUrl: 'https://files.example/preview.png' },
    cut: { id: 'cut-1' },
  };
  expect(previewFromShapeResponse(body)).toBe('https://files.example/preview.png');
  expect(choiceFromShapeResponse(body, 'source-1')).toEqual({
    shapeMode: 'cutout',
    sourceFileId: 'source-1',
    previewFileId: 'preview-1',
    cutFileId: 'cut-1',
  });
  expect(shapeChoiceLabel(JSON.stringify(choiceFromShapeResponse(body, 'source-1')))  ).toBe('Cutout');
  expect(parseShapeChoice('not json')).toBeNull();
});

test('checkout attaches the preview as the client draft and the cut file', () => {
  const value = JSON.stringify({
    shapeMode: 'silhouette',
    sourceFileId: 'src',
    previewFileId: 'preview-9',
    cutFileId: 'cut-9',
  });
  const job = withShapeCheckout(
    { quantity: 10, clientFiles: [{ file: { id: 'note' }, objectId: 'note' }] },
    { variations: [{ value }] },
  );
  expect(job.ownDrafts[0].images).toEqual([{ id: 'preview-9' }]);
  expect(job.clientFiles).toEqual([
    { file: { id: 'note' }, objectId: 'note' },
    { file: { id: 'cut-9' }, objectId: 'cut-9' },
  ]);
  expect(withShapeCheckout({ quantity: 1, ownDrafts: [{ images: [] }] }).ownDrafts).toEqual([
    { images: [] },
  ]);
});
