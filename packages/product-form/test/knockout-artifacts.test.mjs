import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createCanvas, Image as CanvasImage } from 'canvas';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, '..');
const bundlePath = path.join(pkgRoot, '.tmp', 'engraved-bundle.cjs');

function installCanvasDocument() {
  globalThis.document = {
    createElement(tag) {
      if (tag === 'canvas') return createCanvas(1, 1);
      return {};
    },
  };
}

function loadKnockoutUtils() {
  installCanvasDocument();
  fs.mkdirSync(path.dirname(bundlePath), { recursive: true });
  execFileSync(
    'npx',
    [
      'esbuild',
      path.join(pkgRoot, 'src/utils/imageKnockout.ts'),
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

function makeLogoCanvas() {
  const logo = createCanvas(160, 100);
  const lctx = logo.getContext('2d');
  lctx.fillStyle = '#ffffff';
  lctx.fillRect(0, 0, 160, 100);
  lctx.fillStyle = '#1a2744';
  lctx.beginPath();
  lctx.arc(55, 50, 28, 0, Math.PI * 2);
  lctx.fill();
  lctx.fillRect(95, 30, 48, 40);
  return logo;
}

function imageFromCanvas(canvas) {
  const img = new CanvasImage();
  img.src = canvas.toBuffer('image/png');
  return img;
}

function drawScene(frame, options) {
  const { renderKnockoutCanvas, renderEngravedTextCanvas } = loadKnockoutUtils();
  const width = 900;
  const height = 260;
  const scene = createCanvas(width, height);
  const ctx = scene.getContext('2d');

  ctx.fillStyle = '#cc0000';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#0066dd';
  ctx.fillRect(40, 50, width - 80, height - 100);

  const message = renderEngravedTextCanvas({
    text: 'This is a message',
    fontSize: 46,
    fontFamily: 'Arial',
    align: 'center',
    fill: '#0066dd',
    width: 620,
    height: 72,
    engravedDepth: options.engravedDepth,
  }, height);
  ctx.drawImage(message, 140, 98, 620, 72);

  const logoSource = imageFromCanvas(makeLogoCanvas());
  const knocked = renderKnockoutCanvas(
    logoSource,
    160,
    100,
    '#0066dd',
    { engravedDepth: options.engravedDepth, whiteThreshold: 248 },
    height,
  );
  ctx.drawImage(knocked, 700, 115, 160, 100);

  return scene;
}

test('writes before and after engraved scene artifacts', () => {
  const before = drawScene('before', { engravedDepth: false });
  const after = drawScene('after', { engravedDepth: true });

  const outDir = process.env.ARTIFACT_DIR || '/opt/cursor/artifacts';
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'engraved-scene-before.png'), before.toBuffer('image/png'));
  fs.writeFileSync(path.join(outDir, 'engraved-scene-after.png'), after.toBuffer('image/png'));

  const logoBefore = before.getContext('2d').getImageData(760, 150, 1, 1).data;
  const logoAfter = after.getContext('2d').getImageData(760, 150, 1, 1).data;
  const textBefore = before.getContext('2d').getImageData(430, 130, 1, 1).data;
  const textAfter = after.getContext('2d').getImageData(430, 130, 1, 1).data;
  assert.ok(logoAfter[2] > logoAfter[0], 'engraved logo keeps bound blue in the mark');
  assert.notDeepEqual(logoBefore, logoAfter);
  assert.notDeepEqual(textBefore, textAfter);
});