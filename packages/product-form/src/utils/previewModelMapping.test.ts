import { bandFillMapping, printUvsAreCylindrical } from './previewModelMapping';

const TURN = Math.PI * 2;

function ring(radius: number, segments: number, authoredU: (turns: number) => number) {
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let segment = 0; segment <= segments; segment += 1) {
    const turns = -0.5 + segment / segments;
    const angle = turns * TURN;
    positions.push(radius * Math.cos(angle), 0.01, radius * Math.sin(angle));
    uvs.push(authoredU(turns), 0);
    positions.push(radius * Math.cos(angle), -0.01, radius * Math.sin(angle));
    uvs.push(authoredU(turns), 1);
  }
  return {
    positions: {
      count: positions.length / 3,
      getX: (index: number) => positions[index * 3],
      getY: (index: number) => positions[index * 3 + 1],
      getZ: (index: number) => positions[index * 3 + 2],
    },
    uvs: {
      count: uvs.length / 2,
      getX: (index: number) => uvs[index * 2],
      getY: (index: number) => uvs[index * 2 + 1],
    },
  };
}

function strip() {
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let step = 0; step <= 24; step += 1) {
    const s = step / 24;
    const x = -0.1 + s * 0.2;
    positions.push(x, 0.012, 0.002, x, -0.012, 0.002);
    uvs.push(s, 0, s, 1);
  }
  return {
    positions: {
      count: positions.length / 3,
      getX: (index: number) => positions[index * 3],
      getY: (index: number) => positions[index * 3 + 1],
      getZ: (index: number) => positions[index * 3 + 2],
    },
    uvs: {
      count: uvs.length / 2,
      getX: (index: number) => uvs[index * 2],
      getY: (index: number) => uvs[index * 2 + 1],
    },
  };
}

test('a closed wristband keeps the cylindrical inside fill', () => {
  const outsideU = (turns: number) => ((0.75 - turns) % 1 + 1) % 1;
  const band = ring(0.03, 48, outsideU);
  expect(printUvsAreCylindrical(band.positions, band.uvs)).toBe(true);
  expect(bandFillMapping(true)).toEqual({
    insideMirror: true,
    insideTranspose: true,
    bodyMirror: true,
  });
});

test('a laid out strip uses authored UVs and only mirrors the inside fill', () => {
  const band = strip();
  expect(printUvsAreCylindrical(band.positions, band.uvs)).toBe(false);
  expect(bandFillMapping(false)).toEqual({
    insideMirror: true,
    insideTranspose: false,
    bodyMirror: false,
  });
});
