import {
  bandLuminance,
  debossShadingForBand,
  embossShadingForBand,
  engravedMetricsForSize,
  parseCssHexColour,
  embossSurfaceOptions,
  raisedColour,
  recessColour,
  shadeCssColour,
} from './engravedEffect';
import { knockoutBindingForFields, resolveKnockoutRelief } from './imageKnockout';

test('resolveKnockoutRelief back-compat and relief', () => {
  expect(resolveKnockoutRelief({ engravedDepth: true })).toBe('deboss');
  expect(resolveKnockoutRelief({ engravedDepth: false })).toBe('flat');
  expect(resolveKnockoutRelief({ engravedDepth: false, relief: 'emboss' })).toBe('emboss');
  expect(resolveKnockoutRelief({ relief: 'deboss' })).toBe('deboss');
  expect(resolveKnockoutRelief(undefined)).toBe('flat');
  expect(resolveKnockoutRelief({})).toBe('flat');
});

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

test('raisedColour lightens band like recessColour darkens', () => {
  const band = '#cc0000';
  expect(parseCssHexColour(recessColour({ bandColour: band }))!.r).toBeLessThan(204);
  expect(parseCssHexColour(raisedColour({ bandColour: band }))!.r).toBeGreaterThan(204);
});

test('embossShadingForBand softens outer shadow on dark bands', () => {
  const white = embossShadingForBand(bandLuminance('#ffffff'));
  const red = embossShadingForBand(bandLuminance('#cc0000'));
  expect(white.useGreyShadow).toBe(true);
  expect(white.shadowOpacityScale).toBeGreaterThan(red.shadowOpacityScale);
  expect(white.faceShadeOpacity).toBeGreaterThan(0);
});

test('embossSurfaceOptions limits inside tint', () => {
  const opts = embossSurfaceOptions({
    bandColour: '#cc0000',
    insideColourHint: '#0066dd',
    insideBlend: 0.16,
  });
  expect(opts.insideBlend).toBeLessThanOrEqual(0.04);
  expect(opts.lightenFactor).toBe(1.05);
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