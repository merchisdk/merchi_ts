import { acrylicDepthPixels, parseSvgContour, smoothClosed } from './shapeSolid';

const SQUARE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80" width="100" height="80"><path d="M 10 10 L 90 10 L 90 70 L 10 70 Z" fill="none" stroke="#000" stroke-width="1"/></svg>`;

describe('shape solid contour', () => {
  it('reads the view box and the outer path', () => {
    const contour = parseSvgContour(SQUARE);
    expect(contour).toEqual({
      width: 100,
      height: 80,
      points: [[10, 10], [90, 10], [90, 70], [10, 70]],
    });
  });

  it('keeps a letter hole as its own ring', () => {
    const svg = SQUARE.replace(
      'M 10 10',
      'M 20 20 L 40 20 L 40 40 L 20 40 Z M 10 10',
    );
    const contour = parseSvgContour(svg);
    expect(contour?.points[0]).toEqual([20, 20]);
    expect(contour?.holes?.[0]).toEqual([[10, 10], [90, 10], [90, 70], [10, 70]]);
  });

  it('rounds a staircased circle into an even rim', () => {
    const stairs: Array<[number, number]> = [];
    for (let index = 0; index < 180; index += 1) {
      const angle = (index / 180) * Math.PI * 2;
      stairs.push([
        Math.round(400 + Math.cos(angle) * 300),
        Math.round(400 + Math.sin(angle) * 300),
      ]);
    }
    const smooth = smoothClosed(stairs);
    const cx = smooth.reduce((sum, point) => sum + point[0], 0) / smooth.length;
    const cy = smooth.reduce((sum, point) => sum + point[1], 0) / smooth.length;
    const radii = smooth.map(([x, y]) => Math.hypot(x - cx, y - cy));
    expect(smooth.length).toBeGreaterThan(40);
    expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(8);
  });

  it('uses a 3mm acrylic thickness when the product has no size', () => {
    expect(acrylicDepthPixels(100)).toBeCloseTo(6);
    expect(acrylicDepthPixels(100, 40, 5)).toBeCloseTo(12.5);
  });
});
