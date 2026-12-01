import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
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

function masksEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function makeMerchiLikeLogo(size) {
  const cx = size / 2;
  const cy = size / 2;
  const discR = size * 0.42;
  return rgba(size, size, (x, y) => {
    const dx = x - cx + 0.5;
    const dy = y - cy + 0.5;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > discR) return [0, 0, 0, 0];
    const strokeW = size * 0.12;
    const insideM = Math.abs(dx) * 1.2 + Math.abs(dy) * 0.55 < strokeW
      && dy > -discR * 0.35
      && dy < discR * 0.45
      && dx > -discR * 0.5;
    if (insideM) {
      if (dy < -strokeW * 0.2) return [255, 255, 255, 255];
      if (dx < -strokeW * 0.15) return [0, 102, 221, 255];
      return [255, 204, 0, 255];
    }
    return [204, 0, 0, 255];
  });
}

test('colour knockout regression and Merchi-like logo mask', () => {
  const {
    buildKnockoutMaskAlphas,
    buildKnockoutMaskAlphasLegacy,
    buildColourAwareKnockoutMaskAlphas,
    DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
  } = loadBundle();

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

  const size = 128;
  const data = makeMerchiLikeLogo(size);
  const source = { width: size, height: size, data };
  const mask = buildColourAwareKnockoutMaskAlphas(source, {
    relief: 'deboss',
    colourMode: 'auto',
  });
  assert.ok(mask);
  const legacyLogo = buildKnockoutMaskAlphasLegacy(source);
  const cx = Math.floor(size / 2);
  const cy = Math.floor(size / 2);
  const discPixel = cy * size + (cx + Math.floor(size * 0.35));
  const whitePixel = (cy - Math.floor(size * 0.09)) * size + cx;
  const bluePixel = (cy + Math.floor(size * 0.02)) * size + (cx - Math.floor(size * 0.06));
  assert.ok(mask[discPixel] > 200);
  assert.equal(mask[whitePixel], 0);
  assert.equal(mask[bluePixel], 0);
  assert.equal(mask[discPixel], legacyLogo[discPixel]);
});