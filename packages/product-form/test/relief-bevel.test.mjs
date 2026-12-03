import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { createCanvas, Image } from 'canvas';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, '..');
const engravedBundle = path.join(pkgRoot, '.tmp', 'relief-bevel-engraved.cjs');
const knockoutBundle = path.join(pkgRoot, '.tmp', 'relief-bevel-knockout.cjs');

function installBrowserCanvas() {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.Image = Image;
  const orig = dom.window.document.createElement.bind(dom.window.document);
  dom.window.document.createElement = (tag, ...args) => {
    if (String(tag).toLowerCase() === 'canvas') return createCanvas(300, 150);
    return orig(tag, ...args);
  };
  globalThis.document = dom.window.document;
}

function bundle(entry, outfile) {
  execFileSync('npx', [
    'esbuild',
    entry,
    '--bundle',
    '--outfile=' + outfile,
    '--platform=node',
    '--format=cjs',
  ], { cwd: pkgRoot, stdio: 'pipe' });
}

function loadEngraved() {
  installBrowserCanvas();
  bundle(path.join(pkgRoot, 'src/utils/engravedEffect.ts'), engravedBundle);
  bundle(path.join(pkgRoot, 'src/utils/imageKnockout.ts'), knockoutBundle);
  const require = createRequire(import.meta.url);
  return {
    engraved: require(engravedBundle),
    knockout: require(knockoutBundle),
  };
}

function lum(px) {
  return px[0] * 0.299 + px[1] * 0.587 + px[2] * 0.114;
}

test('baked deboss shades black ink on a two-colour band without changing the face', () => {
  const { engraved } = loadEngraved();
  const { applyDebossFromMask, applyEmbossFromMask, engravedMetricsForSize } = engraved;
  const w = 240;
  const h = 120;
  const mask = createCanvas(w, h);
  const mctx = mask.getContext('2d');
  mctx.fillStyle = '#ffffff';
  mctx.fillRect(40, 30, 120, 60);

  const metrics = engravedMetricsForSize(h);
  const deboss = createCanvas(w, h);
  applyDebossFromMask(
    deboss.getContext('2d'),
    mask,
    w,
    h,
    { bandColour: '#1f8f3a', insideColourHint: '#111111' },
    metrics,
  );

  const band = createCanvas(w, h);
  const bctx = band.getContext('2d');
  bctx.fillStyle = '#1f8f3a';
  bctx.fillRect(0, 0, 120, h);
  bctx.fillStyle = '#f2d21b';
  bctx.fillRect(120, 0, 120, h);
  const before = bctx.getImageData(0, 0, w, h);
  bctx.drawImage(deboss, 0, 0);
  const after = bctx.getImageData(0, 0, w, h);

  const face = bctx.getImageData(80, 60, 1, 1).data;
  assert.ok(face[3] > 200, 'face should be opaque');
  assert.ok(face[0] < 45 && face[1] < 45 && face[2] < 45, 'black ink face stays black');

  let lipGain = 0;
  let lipPixel = null;
  for (let y = 18; y < 40; y += 1) {
    for (let x = 22; x < 40; x += 1) {
      const i = (y * w + x) * 4;
      const sample = after.data.subarray(i, i + 4);
      if (sample[0] < 50 && sample[1] < 50 && sample[2] < 50) continue;
      const gain = lum(sample) - lum(before.data.subarray(i, i + 3));
      if (gain > lipGain) {
        lipGain = gain;
        lipPixel = after.data.subarray(i, i + 4);
      }
    }
  }
  assert.ok(lipGain > 18, `top-left lip should lighten the green band, gain ${lipGain.toFixed(1)}`);
  assert.ok(lipPixel[1] > lipPixel[0], 'lip stays on the green stripe');

  let aoDrop = 0;
  let aoPixel = null;
  for (let y = 90; y < 112; y += 1) {
    for (let x = 160; x < 184; x += 1) {
      const i = (y * w + x) * 4;
      const sample = after.data.subarray(i, i + 4);
      if (sample[0] < 50 && sample[1] < 50 && sample[2] < 50) continue;
      const drop = lum(before.data.subarray(i, i + 3)) - lum(sample);
      if (drop > aoDrop) {
        aoDrop = drop;
        aoPixel = after.data.subarray(i, i + 4);
      }
    }
  }
  assert.ok(aoDrop > 18, `bottom-right occlusion should darken the yellow band, drop ${aoDrop.toFixed(1)}`);
  assert.ok(aoPixel[0] > 80 && aoPixel[1] > 40, 'occlusion stays on the yellow stripe');

  const emboss = createCanvas(w, h);
  applyEmbossFromMask(
    emboss.getContext('2d'),
    mask,
    w,
    h,
    { bandColour: '#1f8f3a', insideColourHint: '#777777' },
    metrics,
  );
  const ectx = emboss.getContext('2d');
  const embossLight = lum(ectx.getImageData(44, 34, 1, 1).data);
  const embossShade = lum(ectx.getImageData(156, 86, 1, 1).data);
  assert.ok(embossLight > embossShade + 8, 'emboss lights the top-left inner wall');

  const debossGray = createCanvas(w, h);
  applyDebossFromMask(
    debossGray.getContext('2d'),
    mask,
    w,
    h,
    { bandColour: '#1f8f3a', insideColourHint: '#777777' },
    metrics,
  );
  const dctx = debossGray.getContext('2d');
  const debossShade = lum(dctx.getImageData(44, 34, 1, 1).data);
  const debossLight = lum(dctx.getImageData(156, 86, 1, 1).data);
  assert.ok(debossLight > debossShade + 8, 'deboss lights the bottom-right inner wall');
});

test('keepImageColours logos keep exact face pixels', () => {
  const { knockout } = loadEngraved();
  const { renderKnockoutCanvas } = knockout;
  const source = createCanvas(60, 60);
  const sctx = source.getContext('2d');
  sctx.fillStyle = '#ffffff';
  sctx.fillRect(0, 0, 60, 60);
  sctx.fillStyle = '#2244dd';
  sctx.fillRect(8, 8, 44, 44);
  const out = renderKnockoutCanvas(
    source,
    60,
    60,
    '#cc0000',
    {
      engravedDepth: true,
      relief: 'deboss',
      colourMode: 'auto',
      bandColour: '#00aa00',
      keepImageColours: true,
      whiteThreshold: 248,
    },
    60,
  );
  const px = out.getContext('2d').getImageData(30, 30, 1, 1).data;
  assert.ok(Math.abs(px[0] - 0x22) <= 2, `red channel drifted to ${px[0]}`);
  assert.ok(Math.abs(px[1] - 0x44) <= 2, `green channel drifted to ${px[1]}`);
  assert.ok(Math.abs(px[2] - 0xdd) <= 2, `blue channel drifted to ${px[2]}`);
});
