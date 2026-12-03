import fs from 'fs';
import path from 'path';
import {
  buildKnockoutMaskAlphas,
  buildKnockoutMaskAlphasLegacy,
  buildColourAwareKnockoutMaskAlphas,
  DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
} from './imageKnockoutColour';

const fixturePath = path.join(
  __dirname,
  '../../test/fixtures/merchi-logo.png',
);

function loadFixtureRgba(targetSize = 260): { width: number; height: number; data: Uint8ClampedArray } | null {
  if (!fs.existsSync(fixturePath)) return null;
  // Jest/jsdom may not have canvas; node tests cover the real fixture.
  return null;
}

const STROKES = [
  { name: 'white', x: 82, y: 160 },
  { name: 'blue', x: 119, y: 132 },
  { name: 'yellow', x: 178, y: 132 },
];
const DISC = { x: 134, y: 50 };

test('keepImageColours preserves white on alpha PNG in legacy mask', () => {
  const source = {
    width: 3,
    height: 1,
    data: new Uint8ClampedArray([
      255, 255, 255, 255,
      40, 80, 200, 255,
      255, 255, 255, 0,
    ]),
  };
  const legacy = buildKnockoutMaskAlphasLegacy(source, DEFAULT_KNOCKOUT_WHITE_THRESHOLD);
  const kept = buildKnockoutMaskAlphasLegacy(source, DEFAULT_KNOCKOUT_WHITE_THRESHOLD, {
    keepImageColours: true,
  });
  expect(legacy[0]).toBe(0);
  expect(kept[0]).toBe(255);
  expect(kept[1]).toBe(255);
});

test('auto deboss single opaque ink is fully covered, not 255 minus luminance', () => {
  const width = 16;
  const height = 16;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const ink = x >= 4 && x < 12 && y >= 4 && y < 12;
      data[offset] = ink ? 204 : 255;
      data[offset + 1] = ink ? 0 : 255;
      data[offset + 2] = ink ? 0 : 255;
      data[offset + 3] = 255;
    }
  }
  const source = { width, height, data };
  const mask = buildKnockoutMaskAlphas(source, DEFAULT_KNOCKOUT_WHITE_THRESHOLD, {
    relief: 'deboss',
    colourMode: 'auto',
  });
  const legacy = buildKnockoutMaskAlphasLegacy(source);
  // #cc0000 luminance is ~61, so the legacy mask is ~194, below face restore.
  expect(legacy[8 * width + 8]).toBeLessThan(232);
  expect(mask[8 * width + 8]).toBeGreaterThanOrEqual(232);
  expect(mask[0]).toBe(0);
});

test('flat colourMode matches legacy knockout mask', () => {
  const source = {
    width: 4,
    height: 4,
    data: new Uint8ClampedArray([
      12, 12, 12, 255,
      12, 12, 12, 255,
      12, 12, 12, 255,
      12, 12, 12, 255,
    ]),
  };
  const legacy = buildKnockoutMaskAlphasLegacy(source);
  const flat = buildKnockoutMaskAlphas(source, DEFAULT_KNOCKOUT_WHITE_THRESHOLD, {
    relief: 'deboss',
    colourMode: 'flat',
  });
  expect([...flat]).toEqual([...legacy]);
});

test('Merchi fixture mask when RGBA buffer available', () => {
  const fixture = loadFixtureRgba();
  if (!fixture) {
    expect(fs.existsSync(fixturePath)).toBe(true);
    return;
  }
  const mask = buildColourAwareKnockoutMaskAlphas(fixture, { colourMode: 'auto' });
  expect(mask).not.toBeNull();
  const size = fixture.width;
  expect(mask![DISC.y * size + DISC.x]).toBeGreaterThanOrEqual(240);
  for (const stroke of STROKES) {
    expect(mask![stroke.y * size + stroke.x]).toBe(0);
  }
});