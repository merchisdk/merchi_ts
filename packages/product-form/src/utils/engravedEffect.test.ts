import {
  applyDebossFromMask,
  applyEmbossFromMask,
  bandLuminance,
  bevelRimWidthPx,
  countDebossRimPixels,
  debossInsetRimWidthPx,
  debossShadingForBand,
  embossShadingForBand,
  engravedMetricsForSize,
  parseCssHexColour,
  prepareDebossMask,
  embossFaceColour,
  embossSurfaceOptions,
  raisedColour,
  resolveBevelRimPx,
  resolveEmbossFaceColour,
  recessColour,
  draftTextForRender,
  isBlankDraftText,
  shadeCssColour,
} from './engravedEffect';
import {
  bandColourSourceForObject,
  debossOptionsForObject,
  engravedFillTracksBodyBand,
  hasMultiColourBodyFill,
} from './draftTemplates';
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

test('recessColour keeps picked ink dominant with default insideBlend', () => {
  const band = '#00aa00';
  const ink = '#cc0000';
  const mixed = parseCssHexColour(
    recessColour({ bandColour: band, insideColourHint: ink }),
  )!;
  expect(mixed.r).toBeGreaterThanOrEqual(178);
  expect(mixed.g).toBeLessThan(mixed.r);
  const softened = recessColour({
    bandColour: band,
    insideColourHint: ink,
    darkenFactor: 0.9,
    insideBlend: 1,
  });
  const softenedRgb = parseCssHexColour(softened)!;
  expect(softenedRgb.r).toBeGreaterThan(155);
  expect(softenedRgb.r).toBeLessThan(204);
});

test('debossOptionsForObject reads darkenFactor and lightenFactor from binding', () => {
  const state = {
    width: 200,
    height: 40,
    objects: [{
      type: 'rect' as const,
      fill: '#00aa00',
      x: 0,
      y: 0,
      width: 200,
      height: 40,
    }],
  };
  const template = {
    customisationMap: {
      fieldBindings: [{
        fieldId: 2,
        role: 'text_fill',
        targetFieldId: 3,
        knockout: {
          engravedDepth: true,
          darkenFactor: 0.92,
          lightenFactor: 1.08,
        },
      }],
    },
  };
  const obj = {
    type: 'text' as const,
    fill: '#cc0000',
    merchiFieldId: 3,
    colourFieldId: 2,
    x: 0,
    y: 0,
    width: 100,
    height: 40,
  };
  expect(debossOptionsForObject(state as any, obj as any, template)).toMatchObject({
    darkenFactor: 0.92,
    lightenFactor: 1.08,
  });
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

test('segmented body fill keeps band-matched engrave options without inside hint', () => {
  const state = {
    width: 200,
    height: 40,
    objects: [
      { id: 'a', type: 'rect' as const, artworkRole: 'body_colour_fill' as const, x: 0, y: 0, width: 100, height: 40, fill: '#ff0000', rotation: 0, scaleX: 1, scaleY: 1 },
      { id: 'b', type: 'rect' as const, artworkRole: 'body_colour_fill' as const, x: 100, y: 0, width: 100, height: 40, fill: '#0000ff', rotation: 0, scaleX: 1, scaleY: 1 },
    ],
  };
  const obj = {
    type: 'text' as const,
    x: 10,
    y: 0,
    width: 80,
    height: 40,
    fill: '#ff0000',
    merchiFieldId: 3,
  };
  expect(hasMultiColourBodyFill(state as any)).toBe(true);
  const opts = debossOptionsForObject(state as any, obj as any);
  expect(opts.insideColourHint).toBeUndefined();
  expect(opts.bandColour.toLowerCase()).toBe('#ff0000');
  if (typeof document !== 'undefined' && document.createElement('canvas').getContext('2d')) {
    const source = bandColourSourceForObject(state as any, obj as any, 80, 40);
    expect(opts.colourSource).toBe(source);
    expect(source?.width).toBe(80);
  }
});

test('engravedFillTracksBodyBand spans segments when fill matches a slice', () => {
  const state = {
    width: 200,
    height: 40,
    objects: [
      { id: 'a', type: 'rect' as const, artworkRole: 'body_colour_fill' as const, x: 0, y: 0, width: 100, height: 40, fill: '#ff0000', rotation: 0, scaleX: 1, scaleY: 1 },
      { id: 'b', type: 'rect' as const, artworkRole: 'body_colour_fill' as const, x: 100, y: 0, width: 100, height: 40, fill: '#0000ff', rotation: 0, scaleX: 1, scaleY: 1 },
    ],
  };
  const spanning = {
    type: 'text' as const,
    x: 50,
    y: 0,
    width: 100,
    height: 40,
    fill: '#ff0000',
  };
  expect(engravedFillTracksBodyBand(state as any, spanning as any)).toBe(true);
  expect(debossOptionsForObject(state as any, spanning as any).insideColourHint).toBeUndefined();
});

test('debossOptionsForObject keeps distinct message fill hint without band source', () => {
  const state = {
    width: 200,
    height: 40,
    objects: [
      { id: 'a', type: 'rect' as const, artworkRole: 'body_colour_fill' as const, x: 0, y: 0, width: 100, height: 40, fill: '#ff0000', rotation: 0, scaleX: 1, scaleY: 1 },
      { id: 'b', type: 'rect' as const, artworkRole: 'body_colour_fill' as const, x: 100, y: 0, width: 100, height: 40, fill: '#0000ff', rotation: 0, scaleX: 1, scaleY: 1 },
    ],
  };
  const obj = {
    type: 'text' as const,
    x: 150,
    y: 0,
    width: 40,
    height: 40,
    fill: '#00ff00',
    merchiFieldId: 3,
  };
  const opts = debossOptionsForObject(state as any, obj as any);
  expect(opts.insideColourHint).toBe('#00ff00');
  expect(opts.colourSource).toBeUndefined();
});

test('applyDebossFromMask keeps ink red on a green band in the letter interior', () => {
  if (typeof document === 'undefined') return;
  const probe = document.createElement('canvas');
  if (!probe.getContext('2d')) return;
  const w = 80;
  const h = 40;
  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = h;
  const mctx = mask.getContext('2d');
  if (!mctx) return;
  mctx.fillStyle = '#ffffff';
  mctx.fillRect(16, 6, 48, 28);

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return;
  const metrics = engravedMetricsForSize(h);
  applyDebossFromMask(
    ctx,
    mask,
    w,
    h,
    { bandColour: '#00aa00', insideColourHint: '#cc0000' },
    metrics,
  );
  const px = ctx.getImageData(40, 20, 1, 1).data;
  expect(px[3]).toBeGreaterThan(200);
  expect(px[0]).toBeGreaterThan(170);
  expect(px[1]).toBeLessThan(80);
});

test('countDebossRimPixels finds antialiased edge band on prepared mask', () => {
  if (typeof document === 'undefined') return;
  const probe = document.createElement('canvas');
  if (!probe.getContext('2d')) return;
  const w = 120;
  const h = 60;
  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = h;
  const mctx = mask.getContext('2d');
  if (!mctx) return;
  mctx.fillStyle = '#ffffff';
  mctx.fillRect(20, 10, 80, 40);
  const smooth = prepareDebossMask(mask, w, h);
  expect(smooth).not.toBeNull();
  const data = smooth!.getContext('2d')!.getImageData(0, 0, w, h);
  expect(countDebossRimPixels(data)).toBeGreaterThan(150);
});

test('debossInsetRimWidthPx scales with render size', () => {
  expect(debossInsetRimWidthPx(600)).toBeCloseTo(3, 1);
  expect(debossInsetRimWidthPx(3694)).toBeGreaterThan(15);
});

test('bevelRimWidthPx is wider than the old 3px inset and grows with detail scale', () => {
  expect(bevelRimWidthPx(600)).toBeGreaterThan(debossInsetRimWidthPx(600));
  expect(resolveBevelRimPx(200, 80, undefined, 1)).toBeGreaterThanOrEqual(2);
  const flat = resolveBevelRimPx(400, 200, 12, 1);
  const scaled = resolveBevelRimPx(400, 200, 12, 2);
  expect(scaled).toBeGreaterThan(flat);
});

test('applyDebossFromMask darkens swirl band pixels on the face', () => {
  if (typeof document === 'undefined') return;
  const probe = document.createElement('canvas');
  if (!probe.getContext('2d')) return;
  const w = 60;
  const h = 40;
  const source = document.createElement('canvas');
  source.width = w;
  source.height = h;
  const sctx = source.getContext('2d');
  if (!sctx) return;
  sctx.fillStyle = '#ffcc00';
  sctx.fillRect(0, 0, w, h);
  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = h;
  const mctx = mask.getContext('2d');
  if (!mctx) return;
  mctx.fillStyle = '#ffffff';
  mctx.fillRect(10, 8, 40, 24);
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return;
  applyDebossFromMask(
    ctx,
    mask,
    w,
    h,
    { bandColour: '#ffcc00', darkenFactor: 0.82 },
    engravedMetricsForSize(h),
    source,
  );
  const sample = ctx.getImageData(30, 20, 1, 1).data;
  expect(sample[0]).toBeLessThan(250);
  expect(sample[0]).toBeLessThan(sctx.getImageData(30, 20, 1, 1).data[0]);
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