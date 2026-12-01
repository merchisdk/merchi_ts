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

test('Merchi logo review renders (before flat vs after auto)', async () => {
  assert.ok(fs.existsSync(fixturePng));
  const { renderReviewPrintTexture } = loadReviewBundle();
  const png = fs.readFileSync(fixturePng);
  const logoDataUrl = `data:image/png;base64,${png.toString('base64')}`;
  const logoImage = new Image();
  logoImage.src = png;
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
  assert.ok(diff > 80, 'expected visible auto colour-knockout change with real Merchi logo');

  fs.writeFileSync(
    path.join(outDir, 'engraved-colour-knockout-spec.txt'),
    [
      'logo=packages/product-form/test/fixtures/merchi-logo.png',
      'compare=flat (before) vs auto (after)',
      'bands=white,red',
      'reliefs=deboss,emboss',
    ].join('\n'),
  );
});