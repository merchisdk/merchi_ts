import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createCanvas } from 'canvas';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  buildKnockoutMaskAlphas,
  DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
} = require('../lib/utils/imageKnockout.js');

test('writes before and after engraved knockout artifacts', () => {
  const logo = createCanvas(120, 80);
  const lctx = logo.getContext('2d');
  lctx.fillStyle = '#ffffff';
  lctx.fillRect(0, 0, 120, 80);
  lctx.fillStyle = '#003366';
  lctx.beginPath();
  lctx.arc(40, 40, 22, 0, Math.PI * 2);
  lctx.fill();
  lctx.fillRect(70, 24, 40, 32);

  const before = createCanvas(400, 120);
  const bctx = before.getContext('2d');
  bctx.fillStyle = '#cc0000';
  bctx.fillRect(0, 0, 400, 120);
  bctx.drawImage(logo, 140, 20, 120, 80);

  const { data } = lctx.getImageData(0, 0, 120, 80);
  const mask = buildKnockoutMaskAlphas({ width: 120, height: 80, data }, DEFAULT_KNOCKOUT_WHITE_THRESHOLD);
  const knocked = createCanvas(120, 80);
  const kctx = knocked.getContext('2d');
  kctx.fillStyle = '#ffffff';
  kctx.fillRect(0, 0, 120, 80);
  const maskImage = kctx.createImageData(120, 80);
  for (let pixel = 0, offset = 0; pixel < mask.length; pixel += 1, offset += 4) {
    maskImage.data[offset] = 255;
    maskImage.data[offset + 1] = 255;
    maskImage.data[offset + 2] = 255;
    maskImage.data[offset + 3] = mask[pixel];
  }
  kctx.putImageData(maskImage, 0, 0);
  kctx.globalCompositeOperation = 'destination-in';
  kctx.fillStyle = '#ffffff';
  kctx.fillRect(0, 0, 120, 80);

  const after = createCanvas(400, 120);
  const actx = after.getContext('2d');
  actx.fillStyle = '#cc0000';
  actx.fillRect(0, 0, 400, 120);
  actx.drawImage(knocked, 140, 20, 120, 80);

  const outDir = process.env.ARTIFACT_DIR || '/opt/cursor/artifacts';
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'engraved-knockout-before.png'), before.toBuffer('image/png'));
  fs.writeFileSync(path.join(outDir, 'engraved-knockout-after.png'), after.toBuffer('image/png'));
  assert.ok(mask.some((value) => value > 200));
});