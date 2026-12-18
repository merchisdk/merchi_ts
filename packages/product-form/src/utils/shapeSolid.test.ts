import { acrylicDepthPixels, parseSvgContour } from './shapeSolid';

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

  it('uses a 3mm acrylic thickness when the product has no size', () => {
    expect(acrylicDepthPixels(100)).toBeCloseTo(6);
    expect(acrylicDepthPixels(100, 40, 5)).toBeCloseTo(12.5);
  });
});
