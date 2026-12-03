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

function pixelLum(r, g, b) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  return { h: h * 360, s, l };
}

function hueDeltaDegrees(a, b) {
  const d = Math.abs(a - b);
  return Math.min(d, 360 - d);
}

function assertEmbossReliefPixels(frame, { bandSample, crop, saturatedRed = false }) {
  const ctx = frame.getContext('2d');
  const band = ctx.getImageData(bandSample.x, bandSample.y, 1, 1).data;
  const bandHsl = rgbToHsl(band[0], band[1], band[2]);
  const bandLuminance = pixelLum(band[0], band[1], band[2]);

  let face = null;
  for (let y = crop.y0; y < crop.y0 + crop.h; y += 2) {
    for (let x = crop.x0; x < crop.x0 + crop.w; x += 2) {
      const p = ctx.getImageData(x, y, 1, 1).data;
      if (p[3] < 200) continue;
      const lum = pixelLum(p[0], p[1], p[2]);
      const hsl = rgbToHsl(p[0], p[1], p[2]);
      const onFace = saturatedRed
        ? (p[0] >= 150 && p[1] < 90 && p[2] < 90)
        : (lum >= 235 && hsl.s < 0.12);
      if (!onFace) continue;
      let interior = true;
      for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) {
        const n = ctx.getImageData(x + dx, y + dy, 1, 1).data;
        if (n[3] < 120) interior = false;
      }
      if (interior) {
        face = { x, y, p, hsl, lum };
        break;
      }
    }
    if (face) break;
  }
  assert.ok(face, 'expected emboss face interior sample');

  if (saturatedRed) {
    assert.ok(
      hueDeltaDegrees(face.hsl.h, bandHsl.h) <= 5,
      `face hue ${face.hsl.h.toFixed(1)}° vs band ${bandHsl.h.toFixed(1)}°`,
    );
    assert.ok(
      face.hsl.s >= bandHsl.s * 0.85,
      `face saturation ${face.hsl.s.toFixed(3)} vs band ${bandHsl.s.toFixed(3)}`,
    );
    assert.ok(face.lum >= bandLuminance - 1, 'face luminance should be >= band');
  }

  let shadowFound = false;
  for (let y = crop.y0; y < crop.y0 + crop.h - 2; y += 1) {
    for (let x = crop.x0; x < crop.x0 + crop.w - 2; x += 1) {
      const p = ctx.getImageData(x, y, 1, 1).data;
      const down = ctx.getImageData(x + 2, y + 2, 1, 1).data;
      if (p[3] < 120 || down[3] < 120) continue;
      const pLum = pixelLum(p[0], p[1], p[2]);
      const downLum = pixelLum(down[0], down[1], down[2]);
      const faceLike = saturatedRed
        ? (p[0] >= 150 && p[1] < 90)
        : (pLum >= 246);
      if (!faceLike || downLum >= pLum - 2) continue;
      if (bandLuminance - downLum >= 15) {
        shadowFound = true;
        break;
      }
    }
    if (shadowFound) break;
  }
  assert.ok(shadowFound, 'expected drop shadow 2px down-right of shape edge');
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

function assertPickedInkDebossFace(frame, crop, tolerance = 22) {
  const ctx = frame.getContext('2d');
  const { x0, y0, w, h } = crop;
  let interiorCount = 0;
  const edgeCandidates = [];
  for (let y = y0; y < y0 + h; y += 1) {
    for (let x = x0; x < x0 + w; x += 1) {
      const p = ctx.getImageData(x, y, 1, 1).data;
      if (p[3] < 200) continue;
      const lum = pixelLum(p[0], p[1], p[2]);
      const blueInk = p[2] >= 150 && p[2] >= p[0] + 40 && p[1] >= 60;
      if (!blueInk) continue;
      let edge = false;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const n = ctx.getImageData(x + dx, y + dy, 1, 1).data;
        const bandLike = n[0] >= 195 && n[1] < 70 && n[2] < 70;
        const lumGap = Math.abs(pixelLum(n[0], n[1], n[2]) - lum) > 18;
        if (bandLike || lumGap) edge = true;
      }
      if (edge) {
        edgeCandidates.push({ x, y, lum });
      } else {
        interiorCount += 1;
      }
    }
  }
  assert.ok(interiorCount > 10, 'expected picked blue ink interior samples');
  let darkestInterior = 255;
  for (let y = y0; y < y0 + h; y += 1) {
    for (let x = x0; x < x0 + w; x += 1) {
      const p = ctx.getImageData(x, y, 1, 1).data;
      if (p[3] < 200) continue;
      if (p[2] < 150 || p[2] < p[0] + 40) continue;
      let edge = false;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const n = ctx.getImageData(x + dx, y + dy, 1, 1).data;
        if (n[0] >= 195 && n[1] < 70 && n[2] < 70) edge = true;
      }
      if (!edge) darkestInterior = Math.min(darkestInterior, pixelLum(p[0], p[1], p[2]));
    }
  }
  const floor = darkestInterior - tolerance;
  for (const { x, y, lum } of edgeCandidates) {
    assert.ok(
      lum >= floor,
      `edge pixel (${x},${y}) lum ${lum.toFixed(1)} darker than ink floor ${darkestInterior.toFixed(1)} - ${tolerance}`,
    );
  }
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
      sampleText: { x: 520, y: 132, minAvg: 155, maxAvg: 220, maxChannelSpread: 45 },
    },
    {
      band: 'red',
      prefix: 'engraved-deboss-red-band',
      sampleBand: { x: 40, y: 160, minR: 160, maxG: 80 },
      sampleText: { x: 520, y: 132, minB: 120, bAboveR: 40 },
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
        textPx[2] >= sampleText.minB
        && textPx[2] >= textPx[0] + sampleText.bAboveR,
        `${prefix}: deboss face should read picked inside blue, not the red band hue`,
      );
    }

    const crop = cropZoom(frame, 80, 50, 780, 200, 3);
    fs.writeFileSync(
      path.join(outDir, `${prefix}-closeup-3x.png`),
      crop.toBuffer('image/png'),
    );
    if (band === 'red') {
      assertPickedInkDebossFace(frame, { x0: 80, y0: 50, w: 780, h: 200 });
    }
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

test('embossed UNITY review renders (white + red band)', async () => {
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
      prefix: 'engraved-emboss-white-band',
      sampleBand: { x: 40, y: 160, minRgb: 235 },
      sampleText: { x: 520, y: 132, minAvg: 240, maxAvg: 255, maxChannelSpread: 20 },
    },
    {
      band: 'red',
      prefix: 'engraved-emboss-red-band',
      sampleBand: { x: 40, y: 160, minR: 160, maxG: 80 },
      sampleText: { x: 520, y: 132, minB: 120, bAboveR: 40 },
    },
  ];

  for (const { band, prefix, sampleBand, sampleText } of bands) {
    const draftPng = await renderReviewDraftPng(band, logoDataUrl, 'emboss');
    fs.writeFileSync(path.join(outDir, `${prefix}.png`), draftPng);

    const frame = createCanvas(1800, 320);
    renderReviewPrintTexture(band, logoDataUrl, frame, images, 'emboss');
    fs.writeFileSync(path.join(outDir, `${prefix}-print.png`), frame.toBuffer('image/png'));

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
        textAvg >= sampleText.minAvg && textAvg <= sampleText.maxAvg && spread <= sampleText.maxChannelSpread,
        `${prefix}: emboss should read as lighter band-tinted white`,
      );
    } else {
      let foundBlueFace = false;
      for (let y = 100; y < 210; y += 4) {
        for (let x = 400; x < 1200; x += 4) {
          const p = ctx.getImageData(x, y, 1, 1).data;
          if (p[3] < 200) continue;
          if (p[2] >= sampleText.minB && p[2] >= p[0] + sampleText.bAboveR) {
            foundBlueFace = true;
            break;
          }
        }
        if (foundBlueFace) break;
      }
      assert.ok(
        foundBlueFace,
        `${prefix}: emboss face should include picked inside blue on the red band`,
      );
    }

    const crop = cropZoom(frame, 80, 50, 780, 200, 3);
    fs.writeFileSync(
      path.join(outDir, `${prefix}-closeup-3x.png`),
      crop.toBuffer('image/png'),
    );
    if (band === 'white') {
      assertEmbossReliefPixels(frame, {
        bandSample: sampleBand,
        crop: { y0: 80, x0: 80, w: 780, h: 200 },
        saturatedRed: false,
      });
    }
  }

  fs.writeFileSync(
    path.join(outDir, 'engraved-emboss-spec.txt'),
    [
      `white=${OUTSIDE_WHITE}`,
      `red=${OUTSIDE_RED}`,
      `inside=${INSIDE_BLUE}`,
      'relief=emboss',
      'text=UNITY',
      'logo=two-ring (left of text)',
    ].join('\n'),
  );
});

test('engraved relief compare (red band flat / deboss / emboss)', async () => {
  const { renderReviewPrintTexture } = loadReviewBundle();
  const logoDataUrl = makeTwoRingLogoDataUrl();
  const logoImage = loadLogoImage(logoDataUrl);
  const images = new Map([[logoDataUrl, logoImage]]);
  const outDir = process.env.ARTIFACT_DIR || '/opt/cursor/artifacts';
  fs.mkdirSync(outDir, { recursive: true });

  const panelWidth = 1800;
  const panelHeight = 320;
  const labelHeight = 40;
  const reliefs = [
    { id: 'flat', label: 'Flat' },
    { id: 'deboss', label: 'Debossed' },
    { id: 'emboss', label: 'Embossed' },
  ];
  const strip = createCanvas(panelWidth * reliefs.length, panelHeight + labelHeight);
  const sctx = strip.getContext('2d');
  sctx.fillStyle = '#ffffff';
  sctx.fillRect(0, 0, strip.width, strip.height);
  sctx.font = 'bold 26px sans-serif';
  sctx.fillStyle = '#222222';
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  for (let index = 0; index < reliefs.length; index += 1) {
    const { id, label } = reliefs[index];
    const panel = createCanvas(panelWidth, panelHeight);
    renderReviewPrintTexture('red', logoDataUrl, panel, images, id);
    const offsetX = index * panelWidth;
    sctx.fillText(label, offsetX + panelWidth / 2, labelHeight / 2);
    sctx.drawImage(panel, offsetX, labelHeight);
  }
  fs.writeFileSync(
    path.join(outDir, 'engraved-relief-compare-red.png'),
    strip.toBuffer('image/png'),
  );
});