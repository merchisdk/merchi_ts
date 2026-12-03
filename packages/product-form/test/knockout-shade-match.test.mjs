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
const fixturePng = path.join(pkgRoot, 'test/fixtures/merchi-logo.png');
const reviewBundle = path.join(pkgRoot, '.tmp', 'render-engraved-review.cjs');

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
  fs.mkdirSync(path.dirname(reviewBundle), { recursive: true });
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

function cropZoom(source, sx, sy, sw, sh, scale) {
  const out = createCanvas(sw * scale, sh * scale);
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  if (typeof ctx.imageSmoothingQuality === 'string') {
    ctx.imageSmoothingQuality = 'high';
  }
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw * scale, sh * scale);
  return out;
}

function colourDist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function darkestRecessSample(ctx, x0, y0, x1, y1, bandRgb) {
  const bandLum = 0.299 * bandRgb[0] + 0.587 * bandRgb[1] + 0.114 * bandRgb[2];
  let best = null;
  let bestDelta = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const px = ctx.getImageData(x, y, 1, 1).data;
      const lum = 0.299 * px[0] + 0.587 * px[1] + 0.114 * px[2];
      if (lum >= bandLum - 6) continue;
      const delta = bandLum - lum;
      if (delta > bestDelta) {
        bestDelta = delta;
        best = [px[0], px[1], px[2]];
      }
    }
  }
  return best;
}

function dominantInkSample(ctx, x0, y0, x1, y1, { minB = 130, bAboveR = 30, minR = 0 } = {}) {
  let best = null;
  let bestScore = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const px = ctx.getImageData(x, y, 1, 1).data;
      if (px[3] < 200) continue;
      const blueInk = px[2] >= minB && px[2] >= px[0] + bAboveR;
      const redInk = minR > 0 && px[0] >= minR && px[0] >= px[2] + 20;
      if (!blueInk && !redInk) continue;
      const score = blueInk ? px[2] : px[0];
      if (score > bestScore) {
        bestScore = score;
        best = [px[0], px[1], px[2]];
      }
    }
  }
  return best;
}

test('logo ground recess shade matches engraved text on blue and red deboss bands', async () => {
  assert.ok(fs.existsSync(fixturePng));
  const { renderReviewPrintTexture } = loadReviewBundle();
  const png = fs.readFileSync(fixturePng);
  const logoDataUrl = `data:image/png;base64,${png.toString('base64')}`;
  const logoImage = new Image();
  logoImage.src = png;
  const images = new Map([[logoDataUrl, logoImage]]);
  const outDir = process.env.ARTIFACT_DIR || '/opt/cursor/artifacts';

  for (const { band, bandRgb, toneOnTone, inkPick } of [
    {
      band: 'blue',
      bandRgb: [0x00, 0x66, 0xdd],
      toneOnTone: true,
    },
    {
      band: 'red',
      bandRgb: [0xcc, 0x00, 0x00],
      inkPick: { minB: 130, bAboveR: 30 },
    },
  ]) {
    const frame = createCanvas(1800, 320);
    renderReviewPrintTexture(band, logoDataUrl, frame, images, 'deboss', 'auto');
    const ctx = frame.getContext('2d');
  let textRgb;
  let logoRgb;
  if (toneOnTone) {
    textRgb = darkestRecessSample(ctx, 430, 120, 1180, 200, bandRgb);
    logoRgb = darkestRecessSample(ctx, 96, 90, 360, 260, bandRgb);
  } else {
    textRgb = dominantInkSample(ctx, 430, 120, 1180, 200, inkPick);
    logoRgb = dominantInkSample(ctx, 96, 90, 360, 260, inkPick);
  }
    assert.ok(textRgb, `${band}: expected recessed text sample`);
    assert.ok(logoRgb, `${band}: expected recessed logo ground sample`);
    assert.ok(
      colourDist(textRgb, logoRgb) <= 22,
      `${band}: logo disc recess should match text engrave shade (text=${textRgb}, logo=${logoRgb})`,
    );

    const tag = `shade-match-${band}-deboss-colour-auto`;
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, `${tag}-print.png`), frame.toBuffer('image/png'));
    const crop = cropZoom(frame, 60, 40, 520, 240, 3);
    fs.writeFileSync(path.join(outDir, `${tag}-closeup-3x.png`), crop.toBuffer('image/png'));
  }
});