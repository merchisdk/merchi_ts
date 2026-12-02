import {
  bandLuminance,
  debossShadingForBand,
  embossShadingForBand,
  engravedMetricsForSize,
  parseCssHexColour,
  embossFaceColour,
  embossSurfaceOptions,
  raisedColour,
  resolveEmbossFaceColour,
  recessColour,
  draftTextForRender,
  isBlankDraftText,
  shadeCssColour,
} from './engravedEffect';
import { debossOptionsForObject } from './draftTemplates';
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

test('recessColour uses distinct fill with light band influence', () => {
  const band = '#2f5fd0';
  const bandOnly = parseCssHexColour(recessColour({ bandColour: band }))!;
  const withWhite = parseCssHexColour(
    recessColour({ bandColour: band, insideColourHint: '#ffffff' }),
  )!;
  const withRed = parseCssHexColour(
    recessColour({ bandColour: band, insideColourHint: '#cc0000' }),
  )!;
  expect(withWhite.r).toBeGreaterThan(bandOnly.r);
  expect(withWhite.g).toBeGreaterThan(bandOnly.g);
  expect(withWhite.b).toBeGreaterThan(bandOnly.b);
  expect(withRed.r).toBeGreaterThan(bandOnly.r);
  expect(withRed.g).toBeLessThan(bandOnly.g);
});

test('recessColour insideBlend override shifts toward fill hint', () => {
  const band = '#2f5fd0';
  const subtle = parseCssHexColour(
    recessColour({ bandColour: band, insideColourHint: '#ffdd00', insideBlend: 0.4 }),
  )!;
  const strong = parseCssHexColour(
    recessColour({ bandColour: band, insideColourHint: '#ffdd00', insideBlend: 0.95 }),
  )!;
  expect(strong.g).toBeGreaterThan(subtle.g);
  expect(strong.r).toBeGreaterThan(subtle.r);
});

test('debossOptionsForObject reads knockout insideBlend from field binding', () => {
  const state = {
    width: 1000,
    height: 500,
    objects: [{ type: 'rect' as const, fill: '#2f5fd0', x: 0, y: 0, width: 1000, height: 500 }],
  };
  const template = {
    customisationMap: {
      fieldBindings: [{
        fieldId: 2,
        role: 'text_fill',
        targetFieldId: 3,
        knockout: { engravedDepth: true, insideBlend: 0.62 },
      }],
    },
  };
  const obj = {
    type: 'text' as const,
    fill: '#ffffff',
    merchiFieldId: 3,
    colourFieldId: 2,
  };
  expect(debossOptionsForObject(state as any, obj as any, template)).toMatchObject({
    insideColourHint: '#ffffff',
    insideBlend: 0.62,
  });
});

test('embossShadingForBand uses lighter drop shadow alpha on white bands', () => {
  const white = embossShadingForBand(bandLuminance('#ffffff'));
  const red = embossShadingForBand(bandLuminance('#cc0000'));
  expect(white.lightBand).toBe(true);
  expect(red.lightBand).toBe(false);
  expect(white.dropShadowAlpha).toBeLessThan(red.dropShadowAlpha);
});

test('embossFaceColour lifts saturated red without inside tint', () => {
  expect(parseCssHexColour(embossFaceColour('#cc0000'))!.r).toBeGreaterThan(204);
  expect(embossFaceColour('#ffffff')).toBe('#ffffff');
});

test('resolveEmbossFaceColour uses explicit fill when it differs from band', () => {
  expect(resolveEmbossFaceColour({
    bandColour: '#cc0000',
    insideColourHint: '#0066dd',
  })).toBe('#0066dd');
  expect(resolveEmbossFaceColour({
    bandColour: '#cc0000',
    insideColourHint: '#cc0000',
  }).toLowerCase()).toBe(embossFaceColour('#cc0000').toLowerCase());
  expect(resolveEmbossFaceColour({ bandColour: '#cc0000' }).toLowerCase())
    .toBe(embossFaceColour('#cc0000').toLowerCase());
});

test('raisedColour honours emboss fill hint', () => {
  const band = '#cc0000';
  expect(raisedColour({ bandColour: band, insideColourHint: '#2244aa' })).toBe('#2244aa');
  expect(parseCssHexColour(raisedColour({ bandColour: band }))!.r).toBeGreaterThan(204);
});

test('embossSurfaceOptions keeps distinct fill hint but clears blend', () => {
  const opts = embossSurfaceOptions({
    bandColour: '#cc0000',
    insideColourHint: '#0066dd',
    insideBlend: 0.16,
  });
  expect(opts.insideColourHint).toBe('#0066dd');
  expect(opts.insideBlend).toBe(0);
  const sameBand = embossSurfaceOptions({
    bandColour: '#cc0000',
    insideColourHint: '#cc0000',
    insideBlend: 0.16,
  });
  expect(sameBand.insideColourHint).toBeUndefined();
  expect(sameBand.insideBlend).toBe(0);
});

test('debossShadingForBand softens shadow on dark bands', () => {
  const white = debossShadingForBand(bandLuminance('#ffffff'));
  const red = debossShadingForBand(bandLuminance('#cc0000'));
  expect(white.shadowOpacityScale).toBeGreaterThan(red.shadowOpacityScale);
  expect(red.shadowBlurScale).toBeGreaterThan(white.shadowBlurScale);
  expect(red.shadowBlendToRecess).toBeGreaterThan(0);
});

test('bound text placeholders are empty for render paths', () => {
  expect(isBlankDraftText('')).toBe(true);
  expect(isBlankDraftText('   ')).toBe(true);
  expect(draftTextForRender('Text')).toBe('Text');
  expect(draftTextForRender(undefined)).toBe('');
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