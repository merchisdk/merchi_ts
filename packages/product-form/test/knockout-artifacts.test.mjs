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

function makeTwoRingLogoDataUrl() {
  const canvas = createCanvas(220, 220);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 220, 220);
  ctx.strokeStyle = '#1a1a1a';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(110, 110, 72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(110, 110, 42, 0, Math.PI * 2);
  ctx.stroke();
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

test('debossed UNITY review renders (white + red band)', async () => {
  const {
    renderReviewDraftPng,
    renderReviewPrintTexture,
    OUTSIDE_RED,
    OUTSIDE_WHITE,
    INSIDE_BLUE,
  } = loadReviewBundle();
  const logoDataUrl = makeTwoRingLogoDataUrl();
  const logoImage = loadLogoImage(logoDataUrl);
  const images = new Map([[logoDataUrl, logoImage]]);

  const outDir = process.env.ARTIFACT_DIR || '/opt/cursor/artifacts';
  fs.mkdirSync(outDir, { recursive: true });

  const bands = [
    {
      band: 'white',
      prefix: 'engraved-deboss-white-band',
      sampleBand: { x: 40, y: 160, minRgb: 235 },
      sampleText: { x: 650, y: 158, minAvg: 180, maxAvg: 248, maxChannelSpread: 45 },
    },
    {
      band: 'red',
      prefix: 'engraved-deboss-red-band',
      sampleBand: { x: 40, y: 160, minR: 160, maxG: 80 },
      sampleText: { x: 650, y: 158, minR: 120, bBelowR: 35 },
    },
  ];

  for (const { band, prefix, sampleBand, sampleText } of bands) {
    const draftPng = await renderReviewDraftPng(band, logoDataUrl);
    fs.writeFileSync(path.join(outDir, `${prefix}.png`), draftPng);

    const frame = createCanvas(1800, 320);
    renderReviewPrintTexture(band, logoDataUrl, frame, images);
    fs.writeFileSync(path.join(outDir, `${prefix}-print.png`), frame.toBuffer('image/png'));
    fs.writeFileSync(
      path.join(outDir, `${prefix}-3d-texture.png`),
      frame.toBuffer('image/png'),
    );

    const ctx = frame.getContext('2d');
    const bandPx = ctx.getImageData(sampleBand.x, sampleBand.y, 1, 1).data;
    if (sampleBand.minRgb != null) {
      assert.ok(
        bandPx[0] >= sampleBand.minRgb && bandPx[1] >= sampleBand.minRgb && bandPx[2] >= sampleBand.minRgb,
        `${prefix}: band surface colour`,
      );
    } else {
      assert.ok(
        bandPx[0] >= sampleBand.minR && bandPx[1] <= sampleBand.maxG,
        `${prefix}: band surface colour`,
      );
    }
    const textPx = ctx.getImageData(sampleText.x, sampleText.y, 1, 1).data;
    const textAvg = (textPx[0] + textPx[1] + textPx[2]) / 3;
    const spread = Math.max(textPx[0], textPx[1], textPx[2]) - Math.min(textPx[0], textPx[1], textPx[2]);
    if (sampleText.maxChannelSpread != null) {
      assert.ok(
        textAvg >= sampleText.minAvg
        && textAvg <= sampleText.maxAvg
        && spread <= sampleText.maxChannelSpread,
        `${prefix}: deboss should be neutral darker white, not inside fill blue`,
      );
    } else {
      assert.ok(
        textPx[0] >= sampleText.minR
        && textPx[0] >= textPx[2] + sampleText.bBelowR,
        `${prefix}: deboss should stay on the red band hue, not inside fill blue`,
      );
    }

    const crop = cropZoom(frame, 80, 50, 780, 200, 3);
    fs.writeFileSync(
      path.join(outDir, `${prefix}-closeup-3x.png`),
      crop.toBuffer('image/png'),
    );
  }

  fs.writeFileSync(
    path.join(outDir, 'engraved-deboss-spec.txt'),
    [
      `white=${OUTSIDE_WHITE}`,
      `red=${OUTSIDE_RED}`,
      `inside=${INSIDE_BLUE}`,
      'text=UNITY',
      'logo=two-ring (left of text)',
      'pipeline=seedOrSyncCanvas + exportDraftPngs + drawPrintTexture',
    ].join('\n'),
  );
});