import {
  bandLuminance,
  debossShadingForBand,
  engravedMetricsForSize,
  parseCssHexColour,
  shadeCssColour,
} from './engravedEffect';
import { knockoutBindingForFields } from './imageKnockout';

test('engravedMetricsForSize grows with band height', () => {
  const small = engravedMetricsForSize(120);
  const large = engravedMetricsForSize(3694);
  expect(large.blur).toBeGreaterThan(small.blur);
  expect(large.shadowOffset).toBeGreaterThan(small.shadowOffset);
  expect(large.shadowOffset).toBeGreaterThan(20);
});

test('shadeCssColour darkens hex colours', () => {
  expect(parseCssHexColour('#0066cc')).toEqual({ r: 0, g: 102, b: 204 });
  expect(shadeCssColour('#0066cc', -0.2)).toBe('#0052a3');
});

test('debossShadingForBand softens shadow on dark bands', () => {
  const white = debossShadingForBand(bandLuminance('#ffffff'));
  const red = debossShadingForBand(bandLuminance('#cc0000'));
  expect(white.shadowOpacityScale).toBeGreaterThan(red.shadowOpacityScale);
  expect(red.shadowBlurScale).toBeGreaterThan(white.shadowBlurScale);
  expect(red.shadowBlendToRecess).toBeGreaterThan(0);
});

test('knockoutBindingForFields matches target field not just first colour binding', () => {
  const template = {
    customisationMap: {
      fieldBindings: [
        {
          fieldId: 2,
          role: 'text_fill',
          targetFieldId: 3,
          knockout: { engravedDepth: false },
        },
        {
          fieldId: 2,
          role: 'image_fill',
          targetFieldId: 10,
          knockout: { engravedDepth: true, whiteThreshold: 230 },
        },
      ],
    },
  };
  expect(knockoutBindingForFields(template, 2, 3)?.knockout?.engravedDepth).toBe(false);
  expect(knockoutBindingForFields(template, 2, 10)?.knockout).toEqual({
    engravedDepth: true,
    whiteThreshold: 230,
  });
});