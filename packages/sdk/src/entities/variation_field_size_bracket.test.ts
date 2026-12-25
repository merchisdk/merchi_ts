import { Merchi } from '../merchi.js';

test('can make VariationFieldSizeBracket', () => {
  const merchi = new Merchi();
  const bracket = new merchi.VariationFieldSizeBracket();
  expect(bracket).toBeTruthy();
  bracket.fromJson({
    id: 12,
    position: 0,
    label: '21-30 mm',
    minMm: 21,
    maxMm: 30,
    variationCost: 1.5,
    variationUnitCost: 0.662,
  });
  expect(bracket.toJson().label).toBe('21-30 mm');
  expect(bracket.minMm).toBe(21);
});
