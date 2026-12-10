import {
  legacyPreviewDistance,
  pointsFitPreview,
  previewCameraDistance,
} from './previewFraming';

function ringPoints() {
  const points = [];
  const radius = 0.03;
  for (let step = 0; step < 64; step += 1) {
    const angle = (step / 64) * Math.PI * 2;
    points.push({
      x: radius * Math.cos(angle),
      y: 0.012,
      z: radius * Math.sin(angle),
    });
    points.push({
      x: radius * Math.cos(angle),
      y: -0.012,
      z: radius * Math.sin(angle),
    });
  }
  return points;
}

function stripPoints() {
  const points = [];
  for (let step = 0; step <= 20; step += 1) {
    const x = -0.108 + (step / 20) * 0.216;
    points.push({ x, y: 0.013, z: 0.004 });
    points.push({ x, y: -0.013, z: -0.004 });
  }
  return points;
}

const ringSize = { x: 0.06, y: 0.024, z: 0.06 };
const stripSize = { x: 0.216, y: 0.026, z: 0.012 };
const origin = { x: 0, y: 0, z: 0 };

test('a closed band that already fits keeps the historical camera distance', () => {
  const points = ringPoints();
  const legacy = legacyPreviewDistance(ringSize, 35);
  const distance = previewCameraDistance(points, origin, ringSize, 35, 960 / 720);
  expect(distance).toBe(legacy);
  expect(pointsFitPreview(points, origin, 35, 960 / 720, distance)).toBe(true);
});

test('a long strip in a tall pane moves back until the whole mesh fits', () => {
  const points = stripPoints();
  const aspect = 0.65;
  const legacy = legacyPreviewDistance(stripSize, 35);
  expect(pointsFitPreview(points, origin, 35, aspect, legacy)).toBe(false);
  const distance = previewCameraDistance(points, origin, stripSize, 35, aspect);
  expect(distance).toBeGreaterThan(legacy);
  expect(pointsFitPreview(points, origin, 35, aspect, distance)).toBe(true);
});
