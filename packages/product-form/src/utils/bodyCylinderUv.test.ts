import {
  bodyFillLayoutFor,
  calibratedBodyUvs,
  cylindricalBodyUvs,
  fitAngularU,
  flipAngularFit,
  measureBodyFillLayouts,
  orderUvReferences,
  shouldGenerateCylindricalBodyUvs,
  unwrapTriangleU,
  uvBoundsDegenerate,
  vSlopeOf,
  wallFacing,
  wallLayoutOf,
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
  // atan2 gives +pi on the negative X axis, so u lands on the seam: 1, which wraps to 0.
  expect(generated[4]).toBeCloseTo(1, 5);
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

const TURN = 2 * Math.PI;

/** A closed ring of `segments` quads between two heights, as a non-indexed triangle list. */
function ring(radius: number, segments: number, authoredU: (turns: number) => number) {
  const pts: Array<[number, number, number]> = [];
  const pairs: Array<[number, number]> = [];
  const at = (segment: number, top: boolean) => {
    const turns = -0.5 + segment / segments;
    const angle = turns * TURN;
    pts.push([radius * Math.cos(angle), top ? 0.01 : -0.01, radius * Math.sin(angle)]);
    pairs.push([authoredU(turns), top ? 0 : 1]);
  };
  for (let segment = 0; segment < segments; segment += 1) {
    const next = segment + 1;
    [[segment, true], [segment, false], [next, true], [next, true], [segment, false], [next, false]]
      .forEach(([index, top]) => at(index as number, top as boolean));
  }
  return { pts, pairs };
}

// The shapes found in band-fixed.glb: the outside strip runs u backwards from 0.75, the
// inside strip runs forwards from 0.25.
const outsideU = (turns: number) => ((0.75 - turns) % 1 + 1) % 1;
const insideU = (turns: number) => ((0.25 + turns) % 1 + 1) % 1;

test('fitAngularU recovers an outside and an inside print mapping', () => {
  const outside = ring(0.03, 48, outsideU);
  const inside = ring(0.0285, 48, insideU);
  const outsideFit = fitAngularU(positions(outside.pts), uvs(outside.pairs));
  const insideFit = fitAngularU(positions(inside.pts), uvs(inside.pairs));
  expect(outsideFit?.sign).toBe(-1);
  expect(outsideFit?.offset).toBeCloseTo(0.75, 3);
  expect(insideFit?.sign).toBe(1);
  expect(insideFit?.offset).toBeCloseTo(0.25, 3);
  expect(outsideFit?.strength).toBeGreaterThan(0.99);
});

test('fitAngularU rejects meshes whose u does not follow the angle', () => {
  const flat = ring(0.03, 48, () => 0.5);
  expect(fitAngularU(positions(flat.pts), uvs(flat.pairs))).toBeNull();
  const scrambled = ring(0.03, 48, (turns) => ((Math.sin(turns * 1000) * 10000) % 1 + 1) % 1);
  expect(fitAngularU(positions(scrambled.pts), uvs(scrambled.pairs))).toBeNull();
  expect(fitAngularU(positions([]), uvs([]))).toBeNull();
});

test('a flipped outside fit equals the inside mapping of the same band', () => {
  const outside = ring(0.03, 48, outsideU);
  const flipped = flipAngularFit(fitAngularU(positions(outside.pts), uvs(outside.pairs))!);
  expect(flipped.sign).toBe(1);
  expect(flipped.offset).toBeCloseTo(0.25, 3);
});

test('calibrated Body UVs match the reference print mesh at every angle', () => {
  const inside = ring(0.0285, 48, insideU);
  const fit = fitAngularU(positions(inside.pts), uvs(inside.pairs))!;
  const body = ring(0.0286, 36, () => 0.5);
  const generated = calibratedBodyUvs(positions(body.pts), fit);
  for (let index = 0; index < body.pts.length; index += 1) {
    const [x, , z] = body.pts[index];
    const turns = Math.atan2(z, x) / TURN;
    expect(generated[index * 2]).toBeCloseTo(insideU(turns), 4);
  }
  // The old generator is a quarter turn out of step with this mapping.
  const legacy = cylindricalBodyUvs(positions(body.pts));
  const [x, , z] = body.pts[5];
  const turns = Math.atan2(z, x) / TURN;
  const drift = Math.abs(legacy[10] - insideU(turns));
  expect(Math.min(drift, 1 - drift)).toBeCloseTo(0.25, 3);
});

test('calibrated Body colours agree with the outside print through the mirrored fill', () => {
  // A texture drawn mirrored satisfies tex'(u) = tex(1 - u). The Body must show what the
  // outside print shows at the same physical angle.
  const outside = ring(0.03, 48, outsideU);
  const reference = flipAngularFit(fitAngularU(positions(outside.pts), uvs(outside.pairs))!);
  const body = ring(0.0286, 36, () => 0.5);
  const generated = calibratedBodyUvs(positions(body.pts), reference);
  for (let index = 0; index < body.pts.length; index += 1) {
    const [x, , z] = body.pts[index];
    const turns = Math.atan2(z, x) / TURN;
    const mirroredSample = 1 - generated[index * 2];
    const outsideSample = outsideU(turns);
    const gap = Math.abs(mirroredSample - outsideSample);
    expect(Math.min(gap, 1 - gap)).toBeLessThan(1e-4);
  }
});

test('unwrapTriangleU removes the seam jump without moving other triangles', () => {
  const uv = new Float32Array([
    0.95, 0, 0.05, 0, 0.98, 1,
    0.3, 0, 0.35, 0, 0.32, 1,
    0.02, 0, 0.97, 0, 0.99, 1,
  ]);
  expect(unwrapTriangleU(uv)).toBe(2);
  expect(Array.from(uv).filter((_, i) => i % 2 === 0).slice(0, 3)).toEqual([
    expect.closeTo(0.95, 5), expect.closeTo(1.05, 5), expect.closeTo(0.98, 5),
  ]);
  expect(uv[6]).toBeCloseTo(0.3, 5);
  expect(uv[8]).toBeCloseTo(0.35, 5);
  expect(uv[12]).toBeCloseTo(0.02, 5);
  expect(uv[14]).toBeCloseTo(-0.03, 5);
  expect(uv[16]).toBeCloseTo(-0.01, 5);
});

test('every generated Body triangle spans less than half a turn after unwrapping', () => {
  const body = ring(0.0286, 7, () => 0.5);
  const inside = ring(0.0285, 48, insideU);
  const fit = fitAngularU(positions(inside.pts), uvs(inside.pairs))!;
  const generated = calibratedBodyUvs(positions(body.pts), fit);
  let straddling = 0;
  for (let tri = 0; tri < generated.length / 6; tri += 1) {
    const us = [0, 1, 2].map((corner) => generated[tri * 6 + corner * 2]);
    if (Math.max(...us) - Math.min(...us) > 0.5) straddling += 1;
  }
  expect(straddling).toBeGreaterThan(0);
  unwrapTriangleU(generated);
  for (let tri = 0; tri < generated.length / 6; tri += 1) {
    const us = [0, 1, 2].map((corner) => generated[tri * 6 + corner * 2]);
    expect(Math.max(...us) - Math.min(...us)).toBeLessThan(0.5);
  }
});

test('wallFacing reads inner and outer walls from the normals', () => {
  const body = ring(0.03, 12, () => 0.5);
  const pos = positions(body.pts);
  const normalsFor = (direction: number) => {
    const list = body.pts.map(([x, , z]) => {
      const radius = Math.hypot(x, z);
      return [direction * x / radius, 0, direction * z / radius];
    });
    return {
      count: list.length,
      getX: (i: number) => list[i][0],
      getY: (i: number) => list[i][1],
      getZ: (i: number) => list[i][2],
    };
  };
  expect(wallFacing(pos, normalsFor(-1))).toBe('inner');
  expect(wallFacing(pos, normalsFor(1))).toBe('outer');
  expect(wallFacing(pos, null)).toBe('unknown');
});

function wall(
  radius: number,
  segments: number,
  yBottom: number,
  yTop: number,
  authoredU: (turns: number) => number,
  authoredV: (top: boolean) => number = (top) => (top ? 0 : 1),
) {
  const pts: Array<[number, number, number]> = [];
  const pairs: Array<[number, number]> = [];
  const at = (segment: number, top: boolean) => {
    const turns = -0.5 + segment / segments;
    const angle = turns * TURN;
    pts.push([
      radius * Math.cos(angle),
      top ? yTop : yBottom,
      radius * Math.sin(angle),
    ]);
    pairs.push([authoredU(turns), authoredV(top)]);
  };
  for (let segment = 0; segment < segments; segment += 1) {
    const next = segment + 1;
    [[segment, true], [segment, false], [next, true], [next, true], [segment, false], [next, false]]
      .forEach(([index, top]) => at(index as number, top as boolean));
  }
  return { pts, pairs };
}

function uvFromArray(values: Float32Array) {
  return {
    count: values.length / 2,
    getX: (index: number) => values[index * 2],
    getY: (index: number) => values[index * 2 + 1],
  };
}

test('vSlopeOf is positive when v is zero at the top and negative when reversed', () => {
  const upright = wall(0.03, 24, -0.0125, 0.0125, insideU);
  const reversed = wall(0.03, 24, -0.0125, 0.0125, insideU, (top) => (top ? 1 : 0));
  expect(vSlopeOf(positions(upright.pts), uvs(upright.pairs))).toBeCloseTo(1, 4);
  expect(vSlopeOf(positions(reversed.pts), uvs(reversed.pairs))).toBeCloseTo(-1, 4);
  expect(vSlopeOf(positions([]), uvs([]))).toBe(0);
});

test('opposite u directions mirror with no shift, and the strip keeps its height window', () => {
  // The live band: outside u decreases from 0.75, inside u increases from 0.25,
  // and the inside print is the middle of the full inner wall.
  const outside = wall(0.03, 48, -0.0125, 0.0125, outsideU);
  const inside = wall(0.0285, 48, -0.008224, 0.008224, insideU);
  const bodyMesh = wall(0.0286, 36, -0.0125, 0.0125, () => 0.5);
  const reference = flipAngularFit(fitAngularU(positions(outside.pts), uvs(outside.pairs))!);
  const generated = calibratedBodyUvs(positions(bodyMesh.pts), reference);
  unwrapTriangleU(generated);
  const layouts = measureBodyFillLayouts([
    {
      id: 'Print_outside',
      positions: positions(outside.pts),
      uv: uvs(outside.pairs),
    },
    {
      id: 'Print_inside',
      inside: true,
      positions: positions(inside.pts),
      uv: uvs(inside.pairs),
    },
    {
      id: 'Body',
      body: true,
      positions: positions(bodyMesh.pts),
      uv: uvFromArray(generated),
    },
  ]);
  const strip = layouts.get('Print_inside');
  const body = layouts.get('Body');
  expect(layouts.has('Print_outside')).toBe(false);
  expect(strip?.flipX).toBe(true);
  expect(strip?.shiftU).toBeCloseTo(0, 3);
  expect(strip?.rowStart).toBeCloseTo(0.171, 3);
  expect(strip?.rowEnd).toBeCloseTo(0.829, 3);
  expect(strip && strip.rowStart < strip.rowEnd).toBe(true);
  expect(body?.flipX).toBe(true);
  expect(body?.shiftU).toBeCloseTo(0, 3);
  expect(body?.rowStart).toBeCloseTo(0, 3);
  expect(body?.rowEnd).toBeCloseTo(1, 3);
});

test('same u direction shifts by the offset difference and does not mirror', () => {
  const referenceU = (turns: number) => ((0.2 + turns) % 1 + 1) % 1;
  const shiftedU = (turns: number) => ((0.55 + turns) % 1 + 1) % 1;
  const reference = wall(0.03, 36, -0.01, 0.01, referenceU);
  const shifted = wall(0.028, 36, -0.01, 0.01, shiftedU);
  const layouts = measureBodyFillLayouts([
    { id: 'outside', positions: positions(reference.pts), uv: uvs(reference.pairs) },
    {
      id: 'inside',
      inside: true,
      positions: positions(shifted.pts),
      uv: uvs(shifted.pairs),
    },
  ]);
  const layout = layouts.get('inside');
  expect(layout?.flipX).toBe(false);
  expect(layout?.shiftU).toBeCloseTo(0.65, 3);
  expect(layout?.rowStart).toBeCloseTo(0, 3);
  expect(layout?.rowEnd).toBeCloseTo(1, 3);
});

test('a surface whose v runs upward is not drawn upside down', () => {
  const reference = wallLayoutOf(
    positions(wall(0.03, 24, -0.0125, 0.0125, outsideU).pts),
    uvs(wall(0.03, 24, -0.0125, 0.0125, outsideU).pairs),
  )!;
  const flipped = wall(0.0285, 24, -0.008224, 0.008224, insideU, (top) => (top ? 1 : 0));
  const surface = wallLayoutOf(positions(flipped.pts), uvs(flipped.pairs))!;
  const upright = wallLayoutOf(
    positions(wall(0.0285, 24, -0.008224, 0.008224, insideU).pts),
    uvs(wall(0.0285, 24, -0.008224, 0.008224, insideU).pairs),
  )!;
  const height = wallLayoutOf(
    positions(wall(0.0286, 24, -0.0125, 0.0125, insideU).pts),
    uvs(wall(0.0286, 24, -0.0125, 0.0125, insideU).pairs),
  )!;
  const matched = bodyFillLayoutFor(reference, upright, height);
  const reversed = bodyFillLayoutFor(reference, surface, height);
  expect(matched.rowStart).toBeLessThan(matched.rowEnd);
  expect(reversed.rowStart).toBeCloseTo(matched.rowEnd, 3);
  expect(reversed.rowEnd).toBeCloseTo(matched.rowStart, 3);
  expect(reversed.rowStart).toBeGreaterThan(reversed.rowEnd);
});

test('orderUvReferences uses inside faces as authored and flips outside faces', () => {
  const items = [{ name: 'out', inside: false }, { name: 'in', inside: true }];
  const inner = orderUvReferences(items, 'inner');
  expect(inner.map((entry) => [entry.candidate.name, entry.flipU])).toEqual([
    ['in', false], ['out', true],
  ]);
  const outer = orderUvReferences(items, 'outer');
  expect(outer.map((entry) => [entry.candidate.name, entry.flipU])).toEqual([
    ['out', true], ['in', false],
  ]);
  expect(orderUvReferences(items, 'unknown')[0].candidate.name).toBe('in');
  expect(orderUvReferences([], 'inner')).toEqual([]);
});
