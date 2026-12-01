import {
  buildKnockoutMaskAlphas,
  buildKnockoutMaskAlphasLegacy,
  buildColourAwareKnockoutMaskAlphas,
  DEFAULT_KNOCKOUT_WHITE_THRESHOLD,
} from './imageKnockoutColour';

function rgba(width: number, height: number, paint: (x: number, y: number) => number[]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a = 255] = paint(x, y);
      const offset = (y * width + x) * 4;
      data[offset] = r;
      data[offset + 1] = g;
      data[offset + 2] = b;
      data[offset + 3] = a;
    }
  }
  return data;
}

function masksEqual(a: Uint8ClampedArray, b: Uint8ClampedArray): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function makeMerchiLikeLogo(size: number): Uint8ClampedArray {
  const cx = size / 2;
  const cy = size / 2;
  const discR = size * 0.42;
  return rgba(size, size, (x, y) => {
    const dx = x - cx + 0.5;
    const dy = y - cy + 0.5;
  const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > discR) return [0, 0, 0, 0];
    const strokeW = size * 0.12;
    const insideM = Math.abs(dx) * 1.2 + Math.abs(dy) * 0.55 < strokeW
      && dy > -discR * 0.35
      && dy < discR * 0.45
      && dx > -discR * 0.5;
    if (insideM) {
      if (dy < -strokeW * 0.2) return [255, 255, 255, 255];
      if (dx < -strokeW * 0.15) return [0, 102, 221, 255];
      return [255, 204, 0, 255];
    }
    return [204, 0, 0, 255];
  });
}

test('flat colourMode matches legacy knockout mask', () => {
  const source = {
    width: 4,
    height: 4,
    data: rgba(4, 4, () => [12, 12, 12, 255]),
  };
  const legacy = buildKnockoutMaskAlphasLegacy(source);
  const flat = buildKnockoutMaskAlphas(source, DEFAULT_KNOCKOUT_WHITE_THRESHOLD, {
    relief: 'deboss',
    colourMode: 'flat',
  });
  expect(masksEqual(legacy, flat)).toBe(true);
});

test('single-colour and high palette count fall back to legacy', () => {
  const single = {
    width: 8,
    height: 8,
    data: rgba(8, 8, () => [0, 0, 0, 255]),
  };
  const legacy = buildKnockoutMaskAlphasLegacy(single);
  const auto = buildKnockoutMaskAlphas(single, DEFAULT_KNOCKOUT_WHITE_THRESHOLD, {
    relief: 'deboss',
    colourMode: 'auto',
  });
  expect(masksEqual(legacy, auto)).toBe(true);

  const rainbow = rgba(16, 16, (x) => {
    const band = Math.floor(x / 3);
    const colours = [
      [255, 0, 0, 255],
      [0, 255, 0, 255],
      [0, 0, 255, 255],
      [255, 255, 0, 255],
      [255, 0, 255, 255],
      [0, 255, 255, 255],
    ];
    return colours[band % colours.length];
  });
  const src = { width: 16, height: 16, data: rainbow };
  const legacyRainbow = buildKnockoutMaskAlphasLegacy(src);
  const autoRainbow = buildKnockoutMaskAlphas(src, DEFAULT_KNOCKOUT_WHITE_THRESHOLD, {
    relief: 'emboss',
    colourMode: 'auto',
  });
  expect(masksEqual(legacyRainbow, autoRainbow)).toBe(true);
});

test('black-on-white and black-on-transparent stay byte-identical under auto', () => {
  const onWhite = {
    width: 6,
    height: 6,
    data: rgba(6, 6, () => [0, 0, 0, 255]),
  };
  const onTransparent = {
    width: 6,
    height: 6,
    data: rgba(6, 6, (x, y) => (x === 2 && y === 2 ? [0, 0, 0, 255] : [0, 0, 0, 0])),
  };
  for (const source of [onWhite, onTransparent]) {
    const legacy = buildKnockoutMaskAlphasLegacy(source);
    const auto = buildKnockoutMaskAlphas(source, DEFAULT_KNOCKOUT_WHITE_THRESHOLD, {
      relief: 'deboss',
      colourMode: 'auto',
    });
    expect(masksEqual(legacy, auto)).toBe(true);
  }
});

test('Merchi-like logo keeps coloured strokes at surface inside recessed disc', () => {
  const size = 128;
  const data = makeMerchiLikeLogo(size);
  const source = { width: size, height: size, data };
  const mask = buildColourAwareKnockoutMaskAlphas(source, {
    relief: 'deboss',
    colourMode: 'auto',
  });
  expect(mask).not.toBeNull();
  const legacy = buildKnockoutMaskAlphasLegacy(source);
  const cx = Math.floor(size / 2);
  const cy = Math.floor(size / 2);
  const discPixel = cy * size + (cx + Math.floor(size * 0.35));
  expect(mask![discPixel]).toBe(legacy[discPixel]);
  expect(mask![discPixel]).toBeGreaterThan(200);
  const whitePixel = (cy - Math.floor(size * 0.09)) * size + cx;
  const bluePixel = (cy + Math.floor(size * 0.02)) * size + (cx - Math.floor(size * 0.06));
  expect(mask![whitePixel]).toBe(0);
  expect(mask![bluePixel]).toBe(0);
});