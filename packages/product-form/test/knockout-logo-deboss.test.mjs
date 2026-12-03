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
const knockoutBundle = path.join(pkgRoot, '.tmp', 'image-knockout-dom.cjs');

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

function loadKnockout() {
  installBrowserCanvas();
  bundleOnce(path.join(pkgRoot, 'src/utils/imageKnockout.ts'), knockoutBundle);
  const require = createRequire(import.meta.url);
  return require(knockoutBundle);
}

function logoSource(fillLogo = '#cc0000') {
  const size = 60;
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = fillLogo;
  ctx.fillRect(10, 10, 40, 40);
  return c;
}

test('image_fill deboss keeps picked ink in the logo interior', () => {
  const { renderKnockoutCanvas } = loadKnockout();
  const band = '#00aa00';
  const ink = '#cc0000';
  const source = logoSource(ink);
  const out = renderKnockoutCanvas(
    source,
    60,
    60,
    ink,
    {
      engravedDepth: true,
      relief: 'deboss',
      colourMode: 'auto',
      bandColour: band,
      insideColourHint: ink,
      whiteThreshold: 248,
    },
    60,
  );
  assert.ok(out);
  const cx = 30;
  const cy = 30;
  const px = out.getContext('2d').getImageData(cx, cy, 1, 1).data;
  assert.ok(px[3] > 200, 'logo interior should be opaque');
  assert.ok(px[0] > 170, 'logo interior should stay near picked red ink');
  assert.ok(px[1] < 90, 'logo interior should not muddy with band green');
});

test('keepImageColours deboss shades edges only and preserves logo pixels', () => {
  const { renderKnockoutCanvas } = loadKnockout();
  const band = '#00aa00';
  const source = logoSource('#2244dd');
  const out = renderKnockoutCanvas(
    source,
    60,
    60,
    '#cc0000',
    {
      engravedDepth: true,
      relief: 'deboss',
      colourMode: 'auto',
      bandColour: band,
      keepImageColours: true,
      whiteThreshold: 248,
    },
    60,
  );
  assert.ok(out);
  const px = out.getContext('2d').getImageData(30, 30, 1, 1).data;
  assert.ok(px[3] > 200);
  assert.ok(px[2] > px[1], 'interior should keep source blue channel dominant');
  assert.ok(px[1] < 120, 'band green should not replace interior pixels');
});