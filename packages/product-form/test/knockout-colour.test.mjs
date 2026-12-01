import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createCanvas, loadImage } from 'canvas';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, '..');
const bundlePath = path.join(pkgRoot, '.tmp', 'imageKnockoutColour.cjs');

function loadBundle() {
  fs.mkdirSync(path.dirname(bundlePath), { recursive: true });
  execFileSync(
    'npx',
    [
      'esbuild',
      path.join(pkgRoot, 'src/utils/imageKnockoutColour.ts'),
      '--bundle',
      '--outfile=' + bundlePath,
      '--platform=node',
      '--format=cjs',
    ],
    { cwd: pkgRoot, stdio: 'pipe' },
  );
  const require = createRequire(import.meta.url);
  return require(bundlePath);
}

function masksEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

test('colour knockout regression (flat, single-colour, black logos)', () => {
  const {
    buildKnockoutMaskAlphas,
    buildKnockoutMaskAlphasLegacy,
    DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
  } = loadBundle();

  function rgba(width, height, paint) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const [r, g, b, a = 255] = paint(x, y);
        const offset = (y * width + x) * 4;
        data[offset] = r;
        data[offset + 1] = g;
        data[offset + 2] = b;
        data[offset + 3] = a;
      }
    }
    return data;
  }

  const flatSource = {
    width: 4,
    height: 4,
    data: rgba(4, 4, () => [12, 12, 12, 255]),
  };
  const legacy = buildKnockoutMaskAlphasLegacy(flatSource);
  const flat = buildKnockoutMaskAlphas(flatSource, DEFAULT_KNOCKOUT_WHITE_THRESHOLD, {
    relief: 'deboss',
    colourMode: 'flat',
  });
  assert.equal(masksEqual(legacy, flat), true);

  const single = { width: 8, height: 8, data: rgba(8, 8, () => [0, 0, 0, 255]) };
  const autoSingle = buildKnockoutMaskAlphas(single, DEFAULT_KNOCKOUT_WHITE_THRESHOLD, {
    relief: 'deboss',
    colourMode: 'auto',
  });
  assert.equal(masksEqual(buildKnockoutMaskAlphasLegacy(single), autoSingle), true);

  const rainbow = rgba(16, 16, (x) => {
    const band = Math.floor(x / 3);
    const colours = [
      [255, 0, 0, 255],
      [0, 255, 0, 255],
      [0, 0, 255, 255],
      [255, 255, 0, 255],
      [255, 0, 255, 255],
      [0, 255, 255, 255],
    ];
    return colours[band % colours.length];
  });
  const src = { width: 16, height: 16, data: rainbow };
  const legacyRainbow = buildKnockoutMaskAlphasLegacy(src);
  const autoRainbow = buildKnockoutMaskAlphas(src, DEFAULT_KNOCKOUT_WHITE_THRESHOLD, {
    relief: 'emboss',
    colourMode: 'auto',
  });
  assert.equal(masksEqual(legacyRainbow, autoRainbow), true);

  for (const source of [
    { width: 6, height: 6, data: rgba(6, 6, () => [0, 0, 0, 255]) },
    {
      width: 6,
      height: 6,
      data: rgba(6, 6, (x, y) => (x === 2 && y === 2 ? [0, 0, 0, 255] : [0, 0, 0, 0])),
    },
  ]) {
    const leg = buildKnockoutMaskAlphasLegacy(source);
    const auto = buildKnockoutMaskAlphas(source, DEFAULT_KNOCKOUT_WHITE_THRESHOLD, {
      relief: 'deboss',
      colourMode: 'auto',
    });
    assert.equal(masksEqual(leg, auto), true);
  }
});