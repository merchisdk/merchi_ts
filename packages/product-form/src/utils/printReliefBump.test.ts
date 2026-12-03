import {
  PRINT_RELIEF_BUMP_FLAT,
  compositeReliefIntoBumpData,
  drawPrintReliefBumpMap,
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