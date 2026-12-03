import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createCanvas } from 'canvas';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, '..');
const bundle = path.join(pkgRoot, '.tmp', 'draft-templates-band.cjs');

function installBrowserCanvas() {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.HTMLElement = dom.window.HTMLElement;
  const orig = dom.window.document.createElement.bind(dom.window.document);
  dom.window.document.createElement = (tag, ...args) => {
    if (String(tag).toLowerCase() === 'canvas') return createCanvas(1, 1);
    return orig(tag, ...args);
  };
  globalThis.document = dom.window.document;
}

function loadTemplates() {
  installBrowserCanvas();
  fs.mkdirSync(path.dirname(bundle), { recursive: true });
  execFileSync('npx', [
    'esbuild',
    path.join(pkgRoot, 'src/utils/draftTemplates.ts'),
    '--bundle',
    '--outfile=' + bundle,
    '--platform=node',
    '--format=cjs',
    '--loader:.png=dataurl',
  ], { cwd: pkgRoot, stdio: 'pipe' });
  return createRequire(import.meta.url)(bundle);
}

function segmentedBand() {
  const width = 300;
  const height = 80;
  const slice = width / 3;
  const fills = ['#ff0000', '#0000ff', '#00aa00'];
  return {
    width,
    height,
    objects: fills.map((fill, index) => ({
      id: 'slice-' + index,
      type: 'rect',
      artworkRole: 'body_colour_fill',
      x: slice * index,
      y: 0,
      width: slice,
      height,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      fill,
    })),
  };
}

function logo(patch) {
  return {
    id: 'logo',
    type: 'image',
    x: 0,
    y: 10,
    width: 60,
    height: 40,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    ...patch,
  };
}

function rgbAt(canvas, x, y) {
  const data = canvas.getContext('2d').getImageData(x, y, 1, 1).data;
  return [data[0], data[1], data[2], data[3]];
}

test('band colour sample follows the transformed logo over a segmented band', () => {
  const { bandColourSourceForObject } = loadTemplates();
  const state = segmentedBand();

  const translated = bandColourSourceForObject(state, logo({ x: 70, width: 80 }));
  assert.equal(translated.width, 80);
  assert.ok(rgbAt(translated, 10, 20)[0] > 200);
  assert.ok(rgbAt(translated, 50, 20)[2] > 200);

  const scaled = bandColourSourceForObject(state, logo({ x: 180, width: 200, scaleX: 0.5 }));
  const scaledRight = rgbAt(scaled, 190, 20);
  assert.ok(scaledRight[1] > 120, 'right side stays on the green segment under the scaled logo');
  assert.equal(scaledRight[3], 255, 'scaled sample must not run off the band');

  const flipped = bandColourSourceForObject(state, logo({ x: 160, width: 90, scaleX: -1 }));
  assert.ok(rgbAt(flipped, 4, 20)[2] > 200);
  assert.ok(rgbAt(flipped, 80, 20)[0] > 200);

  const rotated = bandColourSourceForObject(state, logo({
    x: 120,
    y: 10,
    width: 20,
    height: 40,
    rotation: 90,
  }));
  assert.ok(rgbAt(rotated, 10, 4)[2] > 200);
  assert.ok(rgbAt(rotated, 10, 34)[0] > 200);

  const offset = bandColourSourceForObject(state, logo({ x: 160, width: 80, offsetX: 40 }));
  const offsetRight = rgbAt(offset, 70, 20);
  assert.ok(offsetRight[2] > 200);
  assert.ok(offsetRight[1] < 40);
});
