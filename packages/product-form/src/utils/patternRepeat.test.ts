import { FieldType } from './types';
import {
  MAX_PATTERN_TILES,
  fieldAllowsPatternRepeat,
  paintRepeatingPattern,
  patternCoverageForObject,
  patternGapFromInput,
  patternPlacements,
} from './patternRepeat';

const coverage = { x: 0, y: 0, width: 200, height: 100 };

test('pattern repeat is off unless a file upload or embroidery field turns it on', () => {
  expect(fieldAllowsPatternRepeat({ id: 3, fieldType: FieldType.FILE_UPLOAD })).toBe(false);
  expect(fieldAllowsPatternRepeat({ id: 16, fieldType: FieldType.EMBROIDERY })).toBe(false);
  expect(fieldAllowsPatternRepeat({
    id: 3,
    fieldType: FieldType.FILE_UPLOAD,
    allowPatternRepeat: true,
  })).toBe(true);
  expect(fieldAllowsPatternRepeat({
    id: 16,
    fieldType: FieldType.EMBROIDERY,
    allowPatternRepeat: 'true',
  })).toBe(true);
  expect(fieldAllowsPatternRepeat(
    { id: 16, fieldType: FieldType.EMBROIDERY },
    {
      customisationMap: {
        fieldBindings: [{ fieldId: 16, editor: { allowPatternRepeat: true } }],
      },
    },
  )).toBe(true);
  expect(fieldAllowsPatternRepeat({
    id: 1,
    fieldType: FieldType.TEXT_INPUT,
    allowPatternRepeat: true,
  })).toBe(false);
  expect(fieldAllowsPatternRepeat({
    id: 9,
    fieldType: FieldType.IMAGE_SELECT,
    allowPatternRepeat: true,
  })).toBe(false);
  expect(fieldAllowsPatternRepeat(
    { id: 2, fieldType: FieldType.SELECT },
    {
      customisationMap: {
        fieldBindings: [{ fieldId: 2, editor: { allowPatternRepeat: true } }],
      },
    },
  )).toBe(false);
});

test('coverage uses the artwork region when the template has one', () => {
  const region = { x: 10, y: 20, width: 80, height: 40 };
  expect(patternCoverageForObject(1000, 500, region)).toEqual(region);
  expect(patternCoverageForObject(1000, 500, null)).toEqual({
    x: 0,
    y: 0,
    width: 1000,
    height: 500,
  });
});

test('placements stay a single copy until pattern mode is on', () => {
  const artwork = { x: 12, y: 18, width: 40, height: 20, scaleX: 1, scaleY: 1 };
  expect(patternPlacements(artwork, coverage)).toEqual([{ x: 12, y: 18 }]);
  const places = patternPlacements({ ...artwork, x: 0, y: 0, patternRepeat: true }, coverage);
  expect(places).toContainEqual({ x: 0, y: 0 });
  expect(places.length).toBeGreaterThan(1);
  expect(places.every((place) => place.x % 40 === 0 && place.y % 20 === 0)).toBe(true);
});

test('pattern phase follows the artwork and spacing separates repeats', () => {
  const places = patternPlacements({
    x: 30,
    y: 10,
    width: 50,
    height: 40,
    scaleX: 1,
    scaleY: 1,
    patternRepeat: true,
    patternGap: 10,
  }, coverage);
  expect(places).toContainEqual({ x: 30, y: 10 });
  const xs = [...new Set(places.map((place) => place.x))].sort((a, b) => a - b);
  expect(xs[1] - xs[0]).toBe(60);
});

test('a tiny tile still covers the template without exceeding the tile cap', () => {
  const places = patternPlacements({
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    scaleX: 1,
    scaleY: 1,
    patternRepeat: true,
  }, { x: 0, y: 0, width: 4000, height: 4000 });
  expect(places.length).toBeLessThanOrEqual(MAX_PATTERN_TILES);
  expect(places.length).toBeGreaterThan(1);
  const maxX = Math.max(...places.map((place) => place.x));
  const maxY = Math.max(...places.map((place) => place.y));
  expect(maxX).toBeGreaterThan(2000);
  expect(maxY).toBeGreaterThan(2000);
});

test('spacing input can be cleared and still clamps a typed number', () => {
  expect(patternGapFromInput('')).toBeNull();
  expect(patternGapFromInput('   ')).toBeNull();
  expect(patternGapFromInput('-')).toBeNull();
  expect(patternGapFromInput('0')).toBe(0);
  expect(patternGapFromInput('12')).toBe(12);
  expect(patternGapFromInput('12.5')).toBe(12.5);
  expect(patternGapFromInput('-4')).toBe(0);
  expect(patternGapFromInput('9000')).toBe(2000);
});

test('paint draws one copy per placement and skips pattern mode when it is off', () => {
  const draws: unknown[][] = [];
  const ctx = {
    save: () => undefined,
    restore: () => undefined,
    translate: () => undefined,
    rotate: () => undefined,
    scale: () => undefined,
    beginPath: () => undefined,
    rect: () => undefined,
    clip: () => undefined,
    drawImage: (...args: unknown[]) => draws.push(args),
  };
  const source = { kind: 'image' };
  const artwork = {
    id: 'logo',
    type: 'image' as const,
    x: 0,
    y: 0,
    width: 50,
    height: 50,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    src: 'logo.png',
  };
  paintRepeatingPattern(ctx, source, artwork, coverage);
  expect(draws).toHaveLength(0);
  paintRepeatingPattern(ctx, source, { ...artwork, patternRepeat: true }, coverage);
  expect(draws.length).toBeGreaterThan(1);
  expect(draws.every((call) => call[0] === source && call[3] === 50 && call[4] === 50)).toBe(true);
});
