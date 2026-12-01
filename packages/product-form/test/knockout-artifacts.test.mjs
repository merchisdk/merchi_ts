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

function makeLogoDataUrl() {
  const canvas = createCanvas(240, 160);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 240, 160);
  ctx.fillStyle = '#111822';
  ctx.beginPath();
  ctx.arc(72, 78, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(132, 46, 78, 58);
  ctx.font = 'bold 32px Arial';
  ctx.fillText('ACME', 122, 132);
  return `data:image/png;base64,${canvas.toBuffer('image/png').toString('base64')}`;
}

function loadLogoImage(logoDataUrl) {
  const img = new Image();
  img.src = Buffer.from(logoDataUrl.split(',')[1], 'base64');
  return img;
}

function cropZoom(source, sx, sy, sw, sh, scale) {
  const out = createCanvas(sw * scale, sh * scale);
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw * scale, sh * scale);
  return out;
}

test('production pipeline engraved review renders (1.19.93 flat / depth, 1.19.94 depth)', async () => {
  const {
    renderReviewDraftPng,
    renderReviewPrintTexture,
    OUTSIDE_RED,
    INSIDE_BLUE,
  } = loadReviewBundle();
  const logoDataUrl = makeLogoDataUrl();
  const logoImage = loadLogoImage(logoDataUrl);
  const images = new Map([[logoDataUrl, logoImage]]);

  const outDir = process.env.ARTIFACT_DIR || '/opt/cursor/artifacts';
  fs.mkdirSync(outDir, { recursive: true });

  const variants = [
    ['engraved-review-193-flat-print.png', '193-flat', 'print'],
    ['engraved-review-193-depth-print.png', '193-depth', 'print'],
    ['engraved-review-194-depth-print.png', '194-depth', 'print'],
    ['engraved-review-193-flat-draft.png', '193-flat', 'draft'],
    ['engraved-review-193-depth-draft.png', '193-depth', 'draft'],
    ['engraved-review-194-depth-draft.png', '194-depth', 'draft'],
  ];

  let texture194 = null;
  for (const [filename, variant, pipeline] of variants) {
    if (pipeline === 'draft') {
      const png = await renderReviewDraftPng(logoDataUrl, variant);
      fs.writeFileSync(path.join(outDir, filename), png);
      continue;
    }
    const frame = createCanvas(1800, 320);
    renderReviewPrintTexture(logoDataUrl, variant, frame, images);
    const buffer = frame.toBuffer('image/png');
    fs.writeFileSync(path.join(outDir, filename), buffer);
    if (variant === '194-depth') texture194 = frame;
    const ctx = frame.getContext('2d');
    const band = ctx.getImageData(80, 160, 1, 1).data;
    assert.ok(band[0] > 160 && band[1] < 80, `${filename}: band surface should stay red`);
    if (variant !== '193-depth') {
      const text = ctx.getImageData(520, 158, 1, 1).data;
      assert.ok(text[2] > 80 && text[2] >= text[0], `${filename}: engraved text should read inside blue on the band`);
    }
  }

  assert.ok(texture194, 'expected 1.19.94 texture frame');
  const crop = cropZoom(texture194, 520, 70, 620, 150, 3);
  fs.writeFileSync(path.join(outDir, 'engraved-review-194-depth-closeup-3x.png'), crop.toBuffer('image/png'));

  fs.writeFileSync(
    path.join(outDir, 'engraved-review-spec.txt'),
    [
      `outside=${OUTSIDE_RED}`,
      `inside=${INSIDE_BLUE}`,
      'text=This is a message',
      'pipeline=seedOrSyncCanvas + exportDraftPngs + drawPrintTexture',
    ].join('\n'),
  );
});