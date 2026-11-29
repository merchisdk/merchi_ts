import {
  fieldPlacesAfterGroups,
  independentPlacementSides,
  variationPlacesAfterGroups,
} from './variationPlacement';

test('an empty flag follows groupsFirst', () => {
  expect(fieldPlacesAfterGroups({ placeAfterGroups: null }, true)).toBe(true);
  expect(fieldPlacesAfterGroups({ placeAfterGroups: false }, true)).toBe(false);
});

test('the product field wins over a job row that lost the flag', () => {
  expect(variationPlacesAfterGroups(
    { variationField: { id: 4 } },
    {
      groupsFirst: false,
      independentVariationFields: [{ id: 4, placeAfterGroups: true }],
    },
  )).toBe(true);
});

test('independent fields can sit on both sides of the group block', () => {
  expect(independentPlacementSides(
    [{ placeAfterGroups: false }, { placeAfterGroups: true }],
    true,
  )).toEqual({ hasBefore: true, hasAfter: true });
  expect(independentPlacementSides([], false)).toEqual({
    hasBefore: false,
    hasAfter: false,
  });
});
