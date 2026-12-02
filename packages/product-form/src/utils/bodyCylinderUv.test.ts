import { cylindricalBodyUvs } from './bodyCylinderUv';

function positions(points: Array<[number, number, number]>) {
  return {
    count: points.length,
    getX: (index: number) => points[index][0],
    getY: (index: number) => points[index][1],
    getZ: (index: number) => points[index][2],
  };
}

test('cylindrical UVs map angle to u and height to v', () => {
  const uvs = cylindricalBodyUvs(positions([
    [1, -0.0125, 0],
    [0, 0.0125, 1],
    [-1, 0, 0],
    [0, -0.0125, -1],
  ]));
  expect(uvs[0]).toBeCloseTo(0.5, 5);
  expect(uvs[1]).toBeCloseTo(1, 5);
  expect(uvs[2]).toBeCloseTo(0.75, 5);
  expect(uvs[3]).toBeCloseTo(0, 5);
  expect(uvs[4]).toBeCloseTo(0, 5);
  expect(uvs[5]).toBeCloseTo(0.5, 5);
  expect(uvs[6]).toBeCloseTo(0.25, 5);
  expect(uvs[7]).toBeCloseTo(1, 5);
});