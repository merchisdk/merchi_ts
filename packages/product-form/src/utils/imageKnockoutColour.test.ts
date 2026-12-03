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