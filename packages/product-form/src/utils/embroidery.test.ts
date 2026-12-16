import { estimateEmbroideryCosts } from './embroidery';

const sized = {
  text: 'ACME',
  widthMm: 80,
  heightMm: 40,
  coverage: 0.5,
  colours: ['#111111', '#CC0000'],
};

const stitchField = {
  variationCost: 15,
  variationUnitCost: 0,
  stitchDensity: 2.5,
  stitchVariationCost: 12,
  stitchVariationUnitCost: 0.8,
  colourVariationCost: 5,
  colourVariationUnitCost: 0.4,
};

test('returns zero until size, coverage, and a design are all present', () => {
  const field = { variationCost: 40, variationUnitCost: 3, colourVariationCost: 10 };
  expect(estimateEmbroideryCosts(field, '')).toEqual({ onceOffCost: 0, unitCost: 0 });
  expect(estimateEmbroideryCosts(field, null)).toEqual({ onceOffCost: 0, unitCost: 0 });
  expect(
    estimateEmbroideryCosts(field, JSON.stringify({ text: 'ACME', coverage: 0.5 }))
  ).toEqual({ onceOffCost: 0, unitCost: 0 });
  expect(
    estimateEmbroideryCosts(field, JSON.stringify({ widthMm: 80, heightMm: 40, coverage: 0.5 }))
  ).toEqual({ onceOffCost: 0, unitCost: 0 });
  expect(
    estimateEmbroideryCosts(
      field,
      JSON.stringify({ text: 'ACME', widthMm: 80, heightMm: 40, coverage: 0 })
    )
  ).toEqual({ onceOffCost: 0, unitCost: 0 });
});

test('prices stitches and colours the same way as sdk embroideryCostFactor', () => {
  // 15 + 12*4 + 5*2 once off, and 0.8*4 + 0.4*2 per unit. Quote total adds the product price.
  expect(estimateEmbroideryCosts(stitchField, JSON.stringify(sized))).toEqual({
    onceOffCost: 73,
    unitCost: 4,
  });
});

test('counts saved colours when colourCount is omitted and ignores a non-array list', () => {
  const value = JSON.stringify({ ...sized, colours: 'red' });
  expect(estimateEmbroideryCosts(stitchField, value)).toEqual({
    onceOffCost: 63,
    unitCost: 3.2,
  });
  expect(
    estimateEmbroideryCosts(stitchField, JSON.stringify(sized), { colourCount: 0 })
  ).toEqual({
    onceOffCost: 63,
    unitCost: 3.2,
  });
});

test('uses density 2.5 when stitch density is missing or not positive', () => {
  const field = { ...stitchField, stitchDensity: 0 };
  expect(estimateEmbroideryCosts(field, JSON.stringify(sized))).toEqual({
    onceOffCost: 73,
    unitCost: 4,
  });
});

test('treats attached artwork as a design and a bare file record as none', () => {
  const field = { variationCost: 25, variationUnitCost: 1.5 };
  const value = JSON.stringify({ widthMm: 80, heightMm: 40, coverage: 0.5 });
  expect(estimateEmbroideryCosts(field, value, { variationFiles: [] })).toEqual({
    onceOffCost: 0,
    unitCost: 0,
  });
  expect(
    estimateEmbroideryCosts(field, value, { variationFiles: [{ name: 'logo.png' }] })
  ).toEqual({ onceOffCost: 0, unitCost: 0 });
  expect(
    estimateEmbroideryCosts(field, value, { variationFiles: [{ id: 'logo' }] })
  ).toEqual({ onceOffCost: 25, unitCost: 1.5 });
});

test('applies discount tiers to digitizing, stitch, and colour rates', () => {
  const halfOff = { discounts: [{ lowerLimit: 10, amount: 50 }] };
  const field = {
    variationCost: -19.85,
    variationUnitCost: 0,
    stitchVariationCost: 10,
    stitchVariationUnitCost: 0,
    stitchVariationCostDiscountGroup: halfOff,
    colourVariationCost: 19.85,
    colourVariationUnitCost: 2,
    colourVariationUnitCostDiscountGroup: halfOff,
  };
  const value = JSON.stringify({
    text: 'ACME',
    widthMm: 80,
    heightMm: 40,
    coverage: 0.5,
    colours: ['#111111', '#CC0000'],
  });
  // thousands = 4. Digitizing -19.85, stitch 5*4, colour once-off 19.85*2, colour unit 1*2.
  expect(estimateEmbroideryCosts(field, value, { quantity: 10 })).toEqual({
    onceOffCost: 39.85,
    unitCost: 2,
  });
  expect(estimateEmbroideryCosts(field, value, { quantity: 1 }).onceOffCost).toBe(59.85);
});
