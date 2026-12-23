import { Merchi } from '../merchi.js';

test('can make VariationField', () => {
  const merchi = new Merchi();
  const variationField = new merchi.VariationField();
  expect(variationField).toBeTruthy();
});

test('showEmbroiderySize round trips and stays off the json when absent', () => {
  const merchi = new Merchi();
  const hidden = new merchi.VariationField();
  hidden.fromJson({id: 1, showEmbroiderySize: false});
  expect(hidden.showEmbroiderySize).toBe(false);
  expect(hidden.toJson().showEmbroiderySize).toBe(false);

  const shown = new merchi.VariationField();
  shown.fromJson({id: 2, showEmbroiderySize: true});
  expect(shown.toJson().showEmbroiderySize).toBe(true);

  const absent = new merchi.VariationField();
  absent.fromJson({id: 3});
  expect(absent.showEmbroiderySize).toBeUndefined();
  expect(absent.toJson()).not.toHaveProperty('showEmbroiderySize');
});

test('empty embroidery variation keeps a hidden size setting', () => {
  const merchi = new Merchi();
  const field = new merchi.VariationField();
  field.fromJson({
    id: 9,
    fieldType: 16,
    defaultValue: '',
    variationCost: 0,
    options: [],
    showEmbroiderySize: false,
  });
  const json = field.buildEmptyVariation().toJson();
  expect(json.variationField.showEmbroiderySize).toBe(false);
});

test('colour repeat limits stay numeric', () => {
  const merchi = new Merchi();
  const variationField = new merchi.VariationField();
  variationField.fromJson({id: 42, colourRepeatMin: 1, colourRepeatMax: 3});
  expect(variationField.colourRepeatMin).toBe(1);
  expect(variationField.colourRepeatMax).toBe(3);
});

test('pattern repeat flag round trips on the variation field', () => {
  const merchi = new Merchi();
  const variationField = new merchi.VariationField();
  variationField.fromJson({id: 7, fieldType: 3, allowPatternRepeat: true});
  expect(variationField.allowPatternRepeat).toBe(true);
  expect(variationField.toJson().allowPatternRepeat).toBe(true);
});

test('artwork measurement settings and size brackets round trip', () => {
  const merchi = new Merchi();
  const variationField = new merchi.VariationField();
  variationField.fromJson({
    id: 8,
    fieldType: 3,
    measureArtwork: true,
    sizeIncludesBorder: false,
    sizeBrackets: [{
      id: 12,
      originalId: null,
      position: 0,
      label: '21-30 mm',
      minMm: 21,
      maxMm: 30,
      variationCost: 1.5,
      variationUnitCost: 0.662,
      variationCostDiscountGroup: {id: 4},
      variationUnitCostDiscountGroup: {id: 5},
    }],
  });
  expect(variationField.measureArtwork).toBe(true);
  expect(variationField.sizeIncludesBorder).toBe(false);
  expect(variationField.sizeBrackets).toHaveLength(1);
  expect(variationField.sizeBrackets![0].minMm).toBe(21);
  expect(variationField.sizeBrackets![0].variationUnitCost).toBe(0.662);
  const json = variationField.toJson();
  expect(json.measureArtwork).toBe(true);
  expect(json.sizeIncludesBorder).toBe(false);
  expect(json.sizeBrackets[0].label).toBe('21-30 mm');
  expect(json.sizeBrackets[0].variationCostDiscountGroup.id).toBe(4);
});

test('isSelectable', () => {
  const merchi = new Merchi();
  const vf = new merchi.VariationField();
  expect(vf.isSelectable).toThrow();
  vf.fieldType = 1;
  expect(vf.isSelectable()).toBe(false);
  vf.fieldType = 11;
  expect(vf.isSelectable()).toBe(true);
});

test('buildEmptyVariation cost', () => {
  const merchi = new Merchi();
  const vf = new merchi.VariationField();
  expect(vf.buildEmptyVariation).toThrow();
  vf.defaultValue = 'a';
  vf.fieldType = 11;
  expect(vf.buildEmptyVariation).toThrow();
  vf.variationCost = 2;
  expect(vf.buildEmptyVariation).toThrow();
  const o1 = new merchi.VariationFieldsOption();
  const o2 = new merchi.VariationFieldsOption();
  o1.default = true;
  vf.options = [o1, o2];
  expect(vf.buildEmptyVariation).toThrow();
  o1.variationCost = 3;
  expect(vf.buildEmptyVariation().onceOffCost).toEqual(3);
  vf.fieldType = 1;
  expect(vf.buildEmptyVariation().onceOffCost).toEqual(2);
});

test('buildEmptyVariation seller editable options', () => {
  const merchi = new Merchi();
  const vf = new merchi.VariationField();
  expect(vf.buildEmptyVariation).toThrow();
  vf.defaultValue = 'a';
  vf.fieldType = 11;
  vf.sellerProductEditable = true;
  vf.variationCost = 2;
  expect(vf.buildEmptyVariation).toThrow();
  const o1 = new merchi.VariationFieldsOption();
  const o2 = new merchi.VariationFieldsOption();
  o1.include = true;
  o1.id = 1;
  o1.variationCost = 1;
  o2.default = true;
  o2.id = 2;
  o2.variationCost = 1;
  vf.options = [o1, o2];
  expect(vf.buildEmptyVariation().value).toEqual('1');
});

test('buildEmptyVariation selectable options', () => {
  const merchi = new Merchi();
  const vf = new merchi.VariationField();
  const o1 = new merchi.VariationFieldsOption();
  const o2 = new merchi.VariationFieldsOption();

  o1.value = 'test 1';
  o2.value = 'test 2';
  vf.options = [o1, o2];
  vf.variationCost = 2;
  vf.defaultValue = 'a';
  vf.fieldType = 11;

  const v = vf.buildEmptyVariation();
  expect(v.selectableOptions![0].value).toEqual('test 1');
  expect(v.selectableOptions![1].value).toEqual('test 2');
});
