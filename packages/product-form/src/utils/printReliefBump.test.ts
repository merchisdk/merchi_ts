import {
  PRINT_RELIEF_BUMP_DEPTH,
  PRINT_RELIEF_BUMP_FLAT,
  compositeReliefIntoBumpData,
  drawPrintReliefBumpMap,
  resolvePrintReliefSettings,
  writeSoftReliefHeight,
} from './printReliefBump';
import type { DraftCanvasState } from './types';

test('compositeReliefIntoBumpData recesses deboss and raises emboss', () => {
  const bump = new Uint8ClampedArray(16);
  bump.fill(PRINT_RELIEF_BUMP_FLAT, 0, 12);
  bump[3] = 255;
  const mask = new Uint8ClampedArray([255, 0, 0, 0]);
  compositeReliefIntoBumpData(bump, mask, 'deboss');
  expect(bump[0]).toBeLessThan(PRINT_RELIEF_BUMP_FLAT);
  const raised = new Uint8ClampedArray(16);
  raised.fill(PRINT_RELIEF_BUMP_FLAT, 0, 12);
  raised[3] = 255;
  compositeReliefIntoBumpData(raised, mask, 'emboss');
  expect(raised[0]).toBeGreaterThan(PRINT_RELIEF_BUMP_FLAT);
});

test('drawPrintReliefBumpMap leaves flat surface neutral', () => {
  if (typeof document === 'undefined') return;
  const probe = document.createElement('canvas');
  if (!probe.getContext('2d')) return;
  const state: DraftCanvasState = {
    width: 100,
    height: 40,
    objects: [{
      id: 't',
      type: 'text',
      x: 10,
      y: 5,
      width: 80,
      height: 30,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      text: 'Hi',
      fontSize: 24,
      engravedDepth: true,
    }],
  };
  const canvas = document.createElement('canvas');
  canvas.width = 50;
  canvas.height = 20;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  drawPrintReliefBumpMap(
    ctx,
    state,
    { x: 0, y: 0, width: 100, height: 40 },
    new Map(),
    50,
    20,
  );
  const px = ctx.getImageData(10, 10, 1, 1).data;
  expect(px[0]).not.toBe(PRINT_RELIEF_BUMP_FLAT);
});

test('writeSoftReliefHeight keeps a flat interior and a ramp at the edge', () => {
  const width = 16;
  const height = 1;
  const alphas = new Float32Array(width);
  for (let x = 6; x < width; x += 1) alphas[x] = 255;
  const bump = new Uint8ClampedArray(width * 4);
  bump.fill(PRINT_RELIEF_BUMP_FLAT);
  writeSoftReliefHeight(bump, alphas, width, height, 'deboss', PRINT_RELIEF_BUMP_DEPTH, 2);
  const interior = bump[15 * 4];
  const edge = bump[5 * 4];
  expect(interior).toBeLessThan(PRINT_RELIEF_BUMP_FLAT - 40);
  expect(edge).toBeGreaterThan(interior);
  expect(edge).toBeLessThan(PRINT_RELIEF_BUMP_FLAT);
  const raised = new Uint8ClampedArray(width * 4);
  raised.fill(PRINT_RELIEF_BUMP_FLAT);
  writeSoftReliefHeight(raised, alphas, width, height, 'emboss', PRINT_RELIEF_BUMP_DEPTH, 2);
  expect(raised[15 * 4]).toBeGreaterThan(PRINT_RELIEF_BUMP_FLAT);
});

test('resolvePrintReliefSettings defaults visible depth and clamps the texture edge', () => {
  const state = {
    width: 100,
    height: 40,
    objects: [{
      id: 't',
      type: 'text' as const,
      x: 0,
      y: 0,
      width: 40,
      height: 20,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      engravedDepth: true,
    }],
  };
  const tuned = resolvePrintReliefSettings({
    customisationMap: {
      knockoutDefaults: { bumpScale: 5, bumpBlur: 2, textureMaxEdge: 9000 },
    },
  }, state);
  expect(tuned.hasRelief).toBe(true);
  expect(tuned.bumpScale).toBe(5);
  expect(tuned.bumpBlur).toBe(2);
  expect(tuned.textureMaxEdge).toBe(4096);
  expect(tuned.reliefDepth).toBe(PRINT_RELIEF_BUMP_DEPTH);

  const plain = resolvePrintReliefSettings({
    customisationMap: { knockoutDefaults: { bumpScale: 9 } },
  }, {
    width: 100,
    height: 40,
    objects: [{
      id: 't',
      type: 'text' as const,
      x: 0,
      y: 0,
      width: 40,
      height: 20,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      text: 'Hi',
    }],
  });
  expect(plain.hasRelief).toBe(false);
  expect(plain.bumpScale).toBe(9);
});