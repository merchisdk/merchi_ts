import type { DraftCanvasState } from './types';
import {
  bodyFillModeForSurface,
  bodyFillRenderPlan,
  multiColourBodyFillStateForPrint,
  parseBodyFillMode,
  sharedMultiColourFill,
} from './previewBandFill';

const segmented: DraftCanvasState = {
  width: 800,
  height: 200,
  objects: [
    { id: 'a', type: 'rect', artworkRole: 'body_colour_fill', x: 0, y: 0, width: 400, height: 200, rotation: 0, scaleX: 1, scaleY: 1, fill: '#ffee00' },
    { id: 'b', type: 'rect', artworkRole: 'body_colour_fill', x: 400, y: 0, width: 400, height: 200, rotation: 0, scaleX: 1, scaleY: 1, fill: '#00aa44' },
  ],
};

const insideSolid: DraftCanvasState = {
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

const templates = [{ id: 10, name: 'Outside' }, { id: 11, name: 'Inside' }];
const states = { 10: segmented, 11: insideSolid };
const activeState = segmented;

test('parseBodyFillMode and bodyFillModeForSurface read snake_case from API payloads', () => {
  expect(parseBodyFillMode('inside_colour')).toBe('inside_colour');
  expect(parseBodyFillMode(undefined)).toBe('auto');
  expect(bodyFillModeForSurface({
    materialName: 'Body',
    role: 'body',
    body_fill: 'flat',
  } as any)).toBe('flat');
});

test('auto uses outside pattern texture when outside is multi-colour', () => {
  const plan = bodyFillRenderPlan(
    'auto',
    surfaces,
    templates,
    templates,
    states,
    11,
    [],
    activeState,
  );
  expect(plan.kind).toBe('texture');
  if (plan.kind === 'texture') {
    expect(plan.state).toBe(segmented);
    expect(plan.mirror).toBe(true);
  }
});

test('shared fill uses the inside pattern when the outside face is a single colour', () => {
  const singleOutside: DraftCanvasState = {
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
      fill: '#aabbcc',
    }],
  };
  const found = sharedMultiColourFill(
    surfaces,
    templates,
    templates,
    { 10: singleOutside, 11: segmented },
    11,
  );
  expect(found?.state).toBe(segmented);
});

test('shared fill prefers the outside pattern when both faces are segmented', () => {
  const found = sharedMultiColourFill(
    surfaces,
    templates,
    templates,
    { 10: segmented, 11: segmented },
    11,
  );
  expect(found?.state).toBe(segmented);
  expect(found?.template).toBe(templates[0]);
});

test('auto falls back to flat when outside is single colour', () => {
  const singleOutside: DraftCanvasState = {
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
      fill: '#aabbcc',
    }],
  };
  const plan = bodyFillRenderPlan(
    'auto',
    surfaces,
    templates,
    templates,
    { 10: singleOutside, 11: insideSolid },
    11,
    [],
    singleOutside,
  );
  expect(plan).toEqual({ kind: 'flat', fill: '#aabbcc' });
});

test('inside_colour mode uses inside template colour when not multi-colour', () => {
  const plan = bodyFillRenderPlan(
    'inside_colour',
    surfaces,
    templates,
    templates,
    states,
    11,
    [],
    activeState,
  );
  expect(plan).toEqual({ kind: 'flat', fill: '#123456' });
});

test('flat mode always uses active canvas fallback colour', () => {
  const plan = bodyFillRenderPlan(
    'flat',
    surfaces,
    templates,
    templates,
    states,
    11,
    [],
    activeState,
  );
  expect(plan.kind).toBe('flat');
});

test('outside_pattern mode uses texture when outside is segmented', () => {
  const plan = bodyFillRenderPlan(
    'outside_pattern',
    surfaces,
    templates,
    templates,
    states,
    11,
    [],
    activeState,
  );
  expect(plan.kind).toBe('texture');
});

test('multiColourBodyFillStateForPrint borrows outside swirl for inside print', () => {
  const outsideSwirl: DraftCanvasState = {
    width: 800,
    height: 200,
    objects: [{
      id: 'sw',
      type: 'rect',
      x: 0,
      y: 0,
      width: 800,
      height: 200,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      fill: '#aabbcc',
      fillStyle: 'swirl',
      fills: ['#ffee00', '#2244cc', '#22aa44'],
    }],
  };
  expect(
    multiColourBodyFillStateForPrint(
      'Print_inside',
      surfaces,
      templates,
      templates,
      { 10: outsideSwirl, 11: insideSolid },
      11,
      insideSolid,
    ),
  ).toBe(outsideSwirl);
  expect(
    multiColourBodyFillStateForPrint(
      'Print_outside',
      surfaces,
      templates,
      templates,
      { 10: outsideSwirl, 11: insideSolid },
      10,
      outsideSwirl,
    ),
  ).toBe(outsideSwirl);
});