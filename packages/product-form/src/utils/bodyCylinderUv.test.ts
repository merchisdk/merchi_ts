import {
  cylindricalBodyUvs,
  shouldGenerateCylindricalBodyUvs,
  uvBoundsDegenerate,
} from './bodyCylinderUv';

function positions(points: Array<[number, number, number]>) {
  return {
    count: points.length,
    getX: (index: number) => points[index][0],
    getY: (index: number) => points[index][1],
    getZ: (index: number) => points[index][2],
  };
}

function uvs(pairs: Array<[number, number]>) {
  return {
    count: pairs.length,
    getX: (index: number) => pairs[index][0],
    getY: (index: number) => pairs[index][1],
  };
}

test('cylindrical UVs map angle to u and height to v', () => {
  const generated = cylindricalBodyUvs(positions([
    [1, -0.0125, 0],
    [0, 0.0125, 1],
    [-1, 0, 0],
    [0, -0.0125, -1],
  ]));
  expect(generated[0]).toBeCloseTo(0.5, 5);
  expect(generated[1]).toBeCloseTo(1, 5);
  expect(generated[2]).toBeCloseTo(0.75, 5);
  expect(generated[3]).toBeCloseTo(0, 5);
  expect(generated[4]).toBeCloseTo(0, 5);
  expect(generated[5]).toBeCloseTo(0.5, 5);
  expect(generated[6]).toBeCloseTo(0.25, 5);
  expect(generated[7]).toBeCloseTo(1, 5);
});

test('uvBoundsDegenerate detects identical and zero-area UV sets', () => {
  expect(uvBoundsDegenerate(uvs([[0, 1], [0, 1], [0, 1]]))).toBe(true);
  expect(uvBoundsDegenerate(uvs([[0.5, 0.5], [0.5, 0.5]]))).toBe(true);
  expect(uvBoundsDegenerate(uvs([[0, 0], [1, 0], [1, 1], [0, 1]]))).toBe(false);
});

test('shouldGenerateCylindricalBodyUvs respects valid authored UVs', () => {
  const pos = positions([[1, 0, 0], [0, 1, 0]]);
  const degenerate = uvs([[0, 1], [0, 1]]);
  const valid = uvs([[0, 0], [0.5, 1]]);
  expect(shouldGenerateCylindricalBodyUvs(pos, null)).toBe(true);
  expect(shouldGenerateCylindricalBodyUvs(pos, degenerate)).toBe(true);
  expect(shouldGenerateCylindricalBodyUvs(pos, valid)).toBe(false);
});