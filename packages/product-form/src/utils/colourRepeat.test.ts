import {
  colourPickerList,
  colourRepeatBounds,
  colourRepeatError,
  colourRepeatUnlocked,
  coloursFromPickerValue,
  effectiveColourRepeatBounds,
  jobWithCatalogColourRepeat,
  pickerValueFromColours,
} from './colourRepeat';

test('a blank maximum is one colour', () => {
  expect(colourRepeatBounds({})).toEqual({ min: 1, max: 1 });
  expect(colourRepeatBounds({ colourRepeatMax: 1, colourRepeatMin: 1 })).toEqual({
    min: 1,
    max: 1,
  });
});

test('the minimum cannot pass the maximum and the maximum stops at 8', () => {
  expect(colourRepeatBounds({ colourRepeatMax: 3 })).toEqual({ min: 1, max: 3 });
  expect(colourRepeatBounds({ colourRepeatMin: 4, colourRepeatMax: 3 })).toEqual({
    min: 3,
    max: 3,
  });
  expect(colourRepeatBounds({ colourRepeatMax: 20 }).max).toBe(8);
});

test('a list is stored without empty slots', () => {
  expect(pickerValueFromColours(['#e23d3d', '', '1e4fa3'])).toBe(
    '["#E23D3D","#1E4FA3"]',
  );
  expect(pickerValueFromColours(['', ''])).toBe('');
  expect(coloursFromPickerValue('["#E23D3D","#1E4FA3"]')).toEqual([
    '#E23D3D',
    '#1E4FA3',
  ]);
  expect(colourPickerList('#E23D3D')).toBeNull();
});

test('extra colours unlock only for the named options', () => {
  const field = {
    colourRepeatMax: 3,
    colourRepeatSelectedBy: [{ id: 1184574 }, { id: 1184575 }],
  };
  const segmented = new Set([1184574]);
  const solid = new Set([1184573]);
  expect(colourRepeatUnlocked(field, solid)).toBe(false);
  expect(colourRepeatUnlocked(field, segmented)).toBe(true);
  expect(effectiveColourRepeatBounds(field, solid)).toEqual({ min: 1, max: 1 });
  expect(effectiveColourRepeatBounds(field, segmented)).toEqual({ min: 1, max: 3 });
  expect(colourRepeatUnlocked({ colourRepeatMax: 3 }, solid)).toBe(true);
  expect(colourRepeatError('["#112233","#445566"]', field, solid)).toBeNull();
  expect(colourRepeatError('["#112233"]', { ...field, colourRepeatMin: 2 }, segmented))
    .toBe('Choose at least 2 colours');
});

test('the saved job receives the catalog colour rule', () => {
  const product = {
    groupVariationFields: [{
      id: 415289,
      colourRepeatMin: 1,
      colourRepeatMax: 3,
      colourRepeatSelectedBy: [{ id: 1184594 }, { id: 1184595 }],
    }],
  };
  const job = jobWithCatalogColourRepeat(product, {
    variationsGroups: [{
      variations: [{
        value: '1184593',
        variationField: { id: 415289, name: 'Band color', colourRepeatMax: 3 },
      }],
    }],
  });
  expect(job.variationsGroups[0].variations[0].variationField.colourRepeatSelectedBy)
    .toEqual([{ id: 1184594 }, { id: 1184595 }]);
  expect(colourRepeatUnlocked(
    job.variationsGroups[0].variations[0].variationField,
    new Set([1184593]),
  )).toBe(false);
});

test('a short list is invalid once the customer has started choosing', () => {
  const field = { name: 'Band colors', colourRepeatMin: 2, colourRepeatMax: 3, required: true };
  expect(colourRepeatError('', field)).toBe('Band colors is required');
  expect(colourRepeatError('["#112233"]', field)).toBe('Choose at least 2 colours');
  expect(colourRepeatError('["#112233","#445566"]', field)).toBeNull();
  expect(colourRepeatError('', { ...field, required: false })).toBeNull();
});
