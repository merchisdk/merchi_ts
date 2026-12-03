import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createCanvas, Image } from 'canvas';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, '..');
const engravedBundle = path.join(pkgRoot, '.tmp', 'engraved-effect-dom.cjs');
const templatesBundle = path.join(pkgRoot, '.tmp', 'draft-templates-dom.cjs');

function installBrowserCanvas() {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.Image = Image;
  const orig = dom.window.document.createElement.bind(dom.window.document);
  dom.window.document.createElement = (tag, ...args) => {
    if (tag === 'canvas') return createCanvas(300, 150);
    return orig(tag, ...args);
  };
  globalThis.document = dom.window.document;
}

function bundleOnce(entry, outfile) {
  fs.mkdirSync(path.dirname(outfile), { recursive: true });
  execFileSync(
    'npx',
    [
      'esbuild',
      entry,
      '--bundle',
      '--outfile=' + outfile,
      '--platform=node',
      '--format=cjs',
      '--loader:.png=dataurl',
    ],
    { cwd: pkgRoot, stdio: 'pipe' },
  );
}

function loadModules() {
  installBrowserCanvas();
  bundleOnce(path.join(pkgRoot, 'src/utils/engravedEffect.ts'), engravedBundle);
  bundleOnce(path.join(pkgRoot, 'src/utils/draftTemplates.ts'), templatesBundle);
  const require = createRequire(import.meta.url);
  return {
  engraved: require(engravedBundle),
    templates: require(templatesBundle),
  };
}

test('emboss rim tint stays on edges; face interior keeps band saturation', () => {
  const { engraved } = loadModules();
  const {
    applyEmbossFromMask,
    engravedMetricsForSize,
    parseCssHexColour,
    embossFaceColour,
  } = engraved;

  const w = 80;
  const h = 40;
  const mask = createCanvas(w, h);
  const mctx = mask.getContext('2d');
  mctx.fillStyle = '#ffffff';
  mctx.fillRect(16, 6, 48, 28);

  const band = '#cc0000';
  const out = createCanvas(w, h);
  const ctx = out.getContext('2d');
  applyEmbossFromMask(
    ctx,
    mask,
    w,
    h,
    { bandColour: band },
    engravedMetricsForSize(h),
  );

  const face = parseCssHexColour(embossFaceColour(band));
  const cx = 40;
  const cy = 20;
  const px = ctx.getImageData(cx, cy, 1, 1).data;
  assert.ok(px[3] > 200, 'interior should be opaque');
  assert.ok(px[0] >= face.r - 25, 'interior red should stay near embossed face');
  assert.ok(px[1] < 95, 'interior should not wash pink (high green)');
  assert.ok(px[2] < 95, 'interior should not wash pink (high blue)');
});

test('segmented body fill yields per-segment colour under engraved object', () => {
  const { engraved, templates } = loadModules();
  const {
    debossOptionsForObject,
    bandColourSourceForObject,
  } = templates;
  const { renderEngravedTextCanvas } = engraved;

  const state = {
    width: 200,
    height: 40,
    objects: [
      {
        id: 'a',
        type: 'rect',
        artworkRole: 'body_colour_fill',
        x: 0,
        y: 0,
        width: 100,
        height: 40,
        fill: '#ff0000',
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
      {
        id: 'b',
        type: 'rect',
        artworkRole: 'body_colour_fill',
        x: 100,
        y: 0,
        width: 100,
        height: 40,
        fill: '#0000ff',
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
    ],
  };
  const obj = {
    type: 'text',
    x: 50,
    y: 0,
    width: 100,
    height: 40,
    fill: '#ff0000',
    text: 'AB',
    fontSize: 28,
    fontFamily: 'Arial',
    align: 'left',
    engravedDepth: true,
  };

  const opts = debossOptionsForObject(state, obj);
  assert.equal(opts.insideColourHint, undefined);
  assert.ok(opts.colourSource, 'expected per-pixel band source');
  const src = opts.colourSource;
  const sctx = src.getContext('2d');
  const left = sctx.getImageData(10, 20, 1, 1).data;
  const right = sctx.getImageData(90, 20, 1, 1).data;
  assert.ok(left[0] > 200 && left[2] < 80);
  assert.ok(right[2] > 200 && right[0] < 80);

  const cropped = bandColourSourceForObject(state, obj, 100, 40);
  assert.equal(cropped.width, 100);
  assert.equal(cropped.height, 40);

  const debossed = renderEngravedTextCanvas({ ...obj, knockoutRelief: 'deboss' }, 40, opts, 'deboss');
  const embossed = renderEngravedTextCanvas({ ...obj, knockoutRelief: 'emboss' }, 40, opts, 'emboss');
  assert.ok(debossed);
  assert.ok(embossed);
});

test('deboss shadow stays on rim; interior keeps picked ink red on green band', () => {
  const { engraved } = loadModules();
  const {
    applyDebossFromMask,
    engravedMetricsForSize,
    parseCssHexColour,
  } = engraved;

  const w = 80;
  const h = 40;
  const mask = createCanvas(w, h);
  const mctx = mask.getContext('2d');
  mctx.fillStyle = '#ffffff';
  mctx.fillRect(16, 6, 48, 28);

  const band = '#00aa00';
  const ink = '#cc0000';
  const out = createCanvas(w, h);
  const ctx = out.getContext('2d');
  applyDebossFromMask(
    ctx,
    mask,
    w,
    h,
    { bandColour: band, insideColourHint: ink },
    engravedMetricsForSize(h),
  );

  const cx = 40;
  const cy = 20;
  const px = ctx.getImageData(cx, cy, 1, 1).data;
  const inkRgb = parseCssHexColour(ink);
  assert.ok(px[3] > 200, 'interior should be opaque');
  assert.ok(px[0] >= inkRgb.r - 35, 'interior red should stay near picked ink');
  assert.ok(px[1] < 90, 'interior should not muddy with band green');
});

test('deboss rim pixel count recovers after alpha-only face restore', () => {
  const { engraved } = loadModules();
  const {
    applyDebossFromMask,
    countDebossRimPixels,
    engravedMetricsForSize,
    prepareDebossMask,
  } = engraved;

  const w = 200;
  const h = 80;
  const mask = createCanvas(w, h);
  const mctx = mask.getContext('2d');
  mctx.fillStyle = '#ffffff';
  mctx.font = 'bold 56px Arial';
  mctx.textBaseline = 'middle';
  mctx.fillText('INK', 24, h / 2);

  const smooth = prepareDebossMask(mask, w, h);
  assert.ok(smooth);
  const rimBefore = countDebossRimPixels(smooth.getContext('2d').getImageData(0, 0, w, h));

  const out = createCanvas(w, h);
  const ctx = out.getContext('2d');
  applyDebossFromMask(
    ctx,
    mask,
    w,
    h,
    { bandColour: '#cc0000' },
    engravedMetricsForSize(h),
  );

  assert.ok(rimBefore > 120, `expected ample rim mask pixels, got ${rimBefore}`);
  let shadedRim = 0;
  const pixels = ctx.getImageData(0, 0, w, h).data;
  const maskData = smooth.getContext('2d').getImageData(0, 0, w, h).data;
  const center = ctx.getImageData(100, h / 2, 1, 1).data;
  const centerLum = center[0] * 0.299 + center[1] * 0.587 + center[2] * 0.114;
  for (let offset = 0, p = 0; p < w * h; p += 1, offset += 4) {
    const alpha = maskData[offset + 3];
    if (alpha < 16 || alpha >= 232) continue;
    const lum = pixels[offset] * 0.299 + pixels[offset + 1] * 0.587 + pixels[offset + 2] * 0.114;
    if (centerLum - lum > 6 || lum - centerLum > 6) shadedRim += 1;
  }
  assert.ok(shadedRim > 80, `expected shaded rim output, got ${shadedRim}`);
});