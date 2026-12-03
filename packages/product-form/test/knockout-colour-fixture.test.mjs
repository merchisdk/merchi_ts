import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createCanvas, Image, loadImage } from 'canvas';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, '..');
const fixturePng = path.join(pkgRoot, 'test/fixtures/merchi-logo.png');
const bundlePath = path.join(pkgRoot, '.tmp', 'imageKnockoutColour.cjs');
const reviewBundle = path.join(pkgRoot, '.tmp', 'render-engraved-review.cjs');

function loadColourBundle() {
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

function loadReviewBundle() {
  installBrowserCanvas();
  execFileSync(
    'npx',
    [
      'esbuild',
      path.join(pkgRoot, 'src/dev/renderEngravedReview.ts'),
      '--bundle',
      '--outfile=' + reviewBundle,
      '--platform=node',
      '--format=cjs',
      '--loader:.png=dataurl',
    ],
    { cwd: pkgRoot, stdio: 'pipe' },
  );
  return createRequire(import.meta.url)(reviewBundle);
}

function pixelLum(r, g, b) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

const STROKES = {
  white: { x: 82, y: 160 },
  blue: { x: 119, y: 132 },
  yellow: { x: 178, y: 132 },
};
const DISC = { x: 134, y: 210 };

test('Merchi fixture mask: recessed disc, surface strokes, edge grooves', async () => {
  assert.ok(fs.existsSync(fixturePng), 'merchi-logo.png fixture required');
  const {
    buildColourAwareKnockoutMaskAlphas,
    buildKnockoutMaskAlphas,
    buildKnockoutMaskAlphasLegacy,
    grooveAlphasAtDiscSilhouette,
    DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
  } = loadColourBundle();

  const logo = await loadImage(fixturePng);
  const size = 260;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(logo, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  const source = { width: size, height: size, data };

  const mask = buildColourAwareKnockoutMaskAlphas(source, { colourMode: 'auto' });
  assert.ok(mask, 'expected colour analysis on Merchi logo');
  const legacy = buildKnockoutMaskAlphasLegacy(source);
  const flat = buildKnockoutMaskAlphas(source, DEFAULT_KNOCKOUT_WHITE_THRESHOLD, {
    relief: 'deboss',
    colourMode: 'flat',
  });
  assert.ok(Buffer.from(flat).equals(Buffer.from(legacy)), 'flat must match legacy bytes');

  assert.ok(mask[DISC.y * size + DISC.x] >= 240, 'disc interior recessed');
  for (const { x, y } of Object.values(STROKES)) {
    assert.equal(mask[y * size + x], 0, `stroke centre ${x},${y} at band surface`);
  }

  let groovePixels = 0;
  for (let y = 40; y < size - 10; y += 1) {
    for (let x = 40; x < size - 10; x += 1) {
      const px = mask[y * size + x];
      if (px > 0 && px < 255) groovePixels += 1;
    }
  }
  assert.ok(groovePixels >= 400, 'expected groove ring alphas between 1 and 254');

  const silhouetteGroove = grooveAlphasAtDiscSilhouette(source, { colourMode: 'auto' });
  assert.equal(silhouetteGroove, 0, 'no groove pass on disc outer boundary');

  assert.ok(legacy[STROKES.blue.y * size + STROKES.blue.x] >= 240, 'legacy union recesses blue stroke');
});

test('Merchi fixture renders: strokes read at band level on red and white bands', async () => {
  assert.ok(fs.existsSync(fixturePng), 'merchi-logo.png fixture required');
  const png = fs.readFileSync(fixturePng);
  const logoDataUrl = `data:image/png;base64,${png.toString('base64')}`;
  const logoImage = new Image();
  logoImage.src = png;
  const images = new Map([[logoDataUrl, logoImage]]);
  const { renderReviewPrintTexture } = loadReviewBundle();
  const configs = [
    { band: 'red', relief: 'deboss', bandRgb: [0xcc, 0x00, 0x00] },
    { band: 'white', relief: 'deboss', bandRgb: [0xff, 0xff, 0xff] },
    { band: 'red', relief: 'emboss', bandRgb: [0xcc, 0x00, 0x00] },
    { band: 'white', relief: 'emboss', bandRgb: [0xff, 0xff, 0xff] },
  ];

  for (const { band, relief, bandRgb } of configs) {
    const autoFrame = createCanvas(1800, 320);
    renderReviewPrintTexture(band, logoDataUrl, autoFrame, images, relief, 'auto');
    const flatFrame = createCanvas(1800, 320);
    renderReviewPrintTexture(band, logoDataUrl, flatFrame, images, relief, 'flat');
    const actx = autoFrame.getContext('2d');
    const bandLum = pixelLum(...bandRgb);

    const logoCrop = { x0: 100, y0: 90, x1: 340, y1: 250 };
    for (const stroke of Object.values(STROKES)) {
      const lx = 96 + Math.round((stroke.x / 270) * 260);
      const ly = 44 + Math.round((stroke.y / 270) * 232);
      const p = actx.getImageData(lx, ly, 1, 1).data;
      const lum = pixelLum(p[0], p[1], p[2]);
      assert.ok(
        Math.abs(lum - bandLum) < (relief === 'emboss' ? 28 : 22),
        `${band} ${relief}: stroke should read near band surface`,
      );
    }

    const discX = 96 + Math.round((DISC.x / 270) * 260);
    const discY = 44 + Math.round((DISC.y / 270) * 232);
    const discPx = actx.getImageData(discX, discY, 1, 1).data;
    const discLum = pixelLum(discPx[0], discPx[1], discPx[2]);
  const flatDiscLum = pixelLum(
    ...flatFrame.getContext('2d').getImageData(discX, discY, 1, 1).data.slice(0, 3),
  );
    if (relief === 'deboss') {
      const pickedFillOnRedBand = band === 'red';
      if (pickedFillOnRedBand) {
        assert.ok(discPx[2] > discPx[0] + 30, `${band} deboss: disc face reads picked inside blue`);
      } else {
        assert.ok(discLum < bandLum - 4, `${band} deboss: ground disc recedes below band`);
      }
    } else if (band === 'red') {
      assert.ok(discLum > bandLum + 2, `${band} emboss: disc should lift above band`);
    }

    let flatStrokeSink = 0;
    let autoStrokeSurface = 0;
    for (let y = logoCrop.y0; y < logoCrop.y1; y += 4) {
      for (let x = logoCrop.x0; x < logoCrop.x1; x += 4) {
        const a = actx.getImageData(x, y, 1, 1).data;
        const f = flatFrame.getContext('2d').getImageData(x, y, 1, 1).data;
        const la = pixelLum(a[0], a[1], a[2]);
        const lf = pixelLum(f[0], f[1], f[2]);
        if (lf < bandLum - 12) flatStrokeSink += 1;
        if (Math.abs(la - bandLum) < 20) autoStrokeSurface += 1;
      }
    }
    if (!(relief === 'deboss' && band === 'red')) {
      assert.ok(flatStrokeSink > 20, `${band} ${relief}: flat mode sinks logo area`);
    }
    assert.ok(autoStrokeSurface > 30, `${band} ${relief}: auto keeps more logo at band level`);
  }
});