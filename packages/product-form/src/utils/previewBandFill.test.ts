import { hasMultiColourBodyFill } from './draftTemplates';
import { outsideBandFillSource } from './previewBandFill';
import type { DraftCanvasState } from './types';

test('hasMultiColourBodyFill detects swirl and segmented fills', () => {
  const segmented: DraftCanvasState = {
    width: 800,
    height: 200,
    objects: [
      { id: 'a', type: 'rect', artworkRole: 'body_colour_fill', x: 0, y: 0, width: 400, height: 200, rotation: 0, scaleX: 1, scaleY: 1, fill: '#ff0000' },
      { id: 'b', type: 'rect', artworkRole: 'body_colour_fill', x: 400, y: 0, width: 400, height: 200, rotation: 0, scaleX: 1, scaleY: 1, fill: '#00ff00' },
    ],
  };
  expect(hasMultiColourBodyFill(segmented)).toBe(true);
  expect(hasMultiColourBodyFill({
    width: 800,
    height: 200,
    objects: [{
      id: 's',
      type: 'rect',
      x: 0,
      y: 0,
      width: 800,
      height: 200,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      fill: '#112233',
      fillStyle: 'swirl',
      fills: ['#112233', '#aabbcc'],
    }],
  })).toBe(true);
  expect(hasMultiColourBodyFill({
    width: 800,
    height: 200,
    objects: [{
      id: 'one',
      type: 'rect',
      artworkRole: 'body_colour_fill',
      x: 0,
      y: 0,
      width: 800,
      height: 200,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      fill: '#cccccc',
    }],
  })).toBe(false);
});

test('outsideBandFillSource uses the outside print face, not inside', () => {
  const outside: DraftCanvasState = {
    width: 800,
    height: 200,
    objects: [
      { id: 'a', type: 'rect', artworkRole: 'body_colour_fill', x: 0, y: 0, width: 400, height: 200, rotation: 0, scaleX: 1, scaleY: 1, fill: '#ffee00' },
      { id: 'b', type: 'rect', artworkRole: 'body_colour_fill', x: 400, y: 0, width: 400, height: 200, rotation: 0, scaleX: 1, scaleY: 1, fill: '#00aa44' },
    ],
  };
  const inside: DraftCanvasState = {
    width: 800,
    height: 200,
    objects: [{
      id: 'in',
      type: 'rect',
      artworkRole: 'body_colour_fill',
      x: 0,
      y: 0,
      width: 800,
      height: 200,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      fill: '#123456',
    }],
  };
  const surfaces = [
    { materialName: 'Print_outside', role: 'print', templateId: 10, regionIndex: 0 },
    { materialName: 'Print_inside', role: 'print', templateId: 11, regionIndex: 0 },
    { materialName: 'Body', role: 'body' },
  ];
  const states = { 10: outside, 11: inside };
  const templates = [{ id: 10, name: 'Outside' }, { id: 11, name: 'Inside' }];
  const picked = outsideBandFillSource(surfaces, templates, templates, states, 11);
  expect(picked?.template.id).toBe(10);
  expect(picked?.state.objects[0].fill).toBe('#ffee00');
});