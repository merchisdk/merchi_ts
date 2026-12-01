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
const bundlePath = path.join(pkgRoot, '.tmp', 'render-engraved-review.cjs');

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
  fs.mkdirSync(path.dirname(bundlePath), { recursive: true });
  execFileSync(
    'npx',
    [
      'esbuild',
      path.join(pkgRoot, 'src/dev/renderEngravedReview.ts'),
      '--bundle',
      '--outfile=' + bundlePath,
      '--platform=node',
      '--format=cjs',
      '--loader:.png=dataurl',
    ],
    { cwd: pkgRoot, stdio: 'pipe' },
  );
  const require = createRequire(import.meta.url);
  return require(bundlePath);
}

function makeMerchiLogoDataUrl(size = 220) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const discR = size * 0.42;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = x - cx + 0.5;
      const dy = y - cy + 0.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const offset = (y * size + x) * 4;
      if (dist > discR) {
        img.data[offset + 3] = 0;
        continue;
      }
      const strokeW = size * 0.12;
      const insideM = Math.abs(dx) * 1.2 + Math.abs(dy) * 0.55 < strokeW
        && dy > -discR * 0.35
        && dy < discR * 0.45
        && dx > -discR * 0.5;
      let r = 204;
      let g = 0;
      let b = 0;
      if (insideM) {
        if (dy < -strokeW * 0.2) {
          r = 255; g = 255; b = 255;
        } else if (dx < -strokeW * 0.15) {
          r = 0; g = 102; b = 221;
        } else {
          r = 255; g = 204; b = 0;
        }
      }
      img.data[offset] = r;
      img.data[offset + 1] = g;
      img.data[offset + 2] = b;
      img.data[offset + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return `data:image/png;base64,${canvas.toBuffer('image/png').toString('base64')}`;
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

function loadLogoImage(logoDataUrl) {
  const img = new Image();
  img.src = Buffer.from(logoDataUrl.split(',')[1], 'base64');
  return img;
}

test('multi-colour knockout review renders (before flat vs after auto)', async () => {
  const { renderReviewPrintTexture } = loadReviewBundle();
  const logoDataUrl = makeMerchiLogoDataUrl();
  const logoImage = loadLogoImage(logoDataUrl);
  const images = new Map([[logoDataUrl, logoImage]]);
  const outDir = process.env.ARTIFACT_DIR || '/opt/cursor/artifacts';
  fs.mkdirSync(outDir, { recursive: true });

  const configs = [
    { band: 'white', relief: 'deboss' },
    { band: 'red', relief: 'deboss' },
    { band: 'white', relief: 'emboss' },
    { band: 'red', relief: 'emboss' },
  ];

  for (const { band, relief } of configs) {
    for (const mode of ['flat', 'auto']) {
      const frame = createCanvas(1800, 320);
      renderReviewPrintTexture(band, logoDataUrl, frame, images, relief, mode);
      const tag = `engraved-${relief}-${band}-band-colour-${mode}`;
      fs.writeFileSync(path.join(outDir, `${tag}-print.png`), frame.toBuffer('image/png'));
      const crop = cropZoom(frame, 80, 50, 340, 220, 3);
      fs.writeFileSync(
        path.join(outDir, `${tag}-closeup-3x.png`),
        crop.toBuffer('image/png'),
      );
    }
  }

  const before = createCanvas(1800, 320);
  const after = createCanvas(1800, 320);
  renderReviewPrintTexture('red', logoDataUrl, before, images, 'deboss', 'flat');
  renderReviewPrintTexture('red', logoDataUrl, after, images, 'deboss', 'auto');
  let diff = 0;
  const bctx = before.getContext('2d');
  const actx = after.getContext('2d');
  for (let y = 70; y < 250; y += 2) {
    for (let x = 80; x < 380; x += 2) {
      const b = bctx.getImageData(x, y, 1, 1).data;
      const a = actx.getImageData(x, y, 1, 1).data;
      if (b[0] !== a[0] || b[1] !== a[1] || b[2] !== a[2]) diff += 1;
    }
  }
  assert.ok(diff > 40, 'expected visible auto colour-knockout change on red deboss band');

  fs.writeFileSync(
    path.join(outDir, 'engraved-colour-knockout-spec.txt'),
  [
      'logo=Merchi-like disc + white/blue/yellow strokes',
      'compare=flat (before) vs auto (after)',
      'bands=white,red',
      'reliefs=deboss,emboss',
    ].join('\n'),
  );
});