import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeMerchiApiData } from '../src/actions/helpers.ts';

test('Buy Now serializes shared field metadata without changing the checkout quote', () => {
  const field = { id: 42, shapePreview3d: false };
  const job = {
    quantity: 150,
    variations: [{ variationField: field, value: 'Blue' }],
    variationsGroups: [{ quantity: 150, variations: [{ variationField: field }] }],
  };
  const before = JSON.stringify(job);
  const data = encodeMerchiApiData({ jobs: [{ ...job }] });

  assert.equal(JSON.stringify(job), before);
  assert.equal(data.get('jobs-0-variations-0-variationField-0-shapePreview3D'), 'false');
  assert.equal(data.get('jobs-0-variationsGroups-0-variations-0-variationField-0-shapePreview3D'), 'false');
  assert.equal(data.get('jobs-0-variations-0-value'), 'Blue');
});

test('a quote can be encoded repeatedly from frozen inputs with a single JSON text style', () => {
  const textStyle = Object.freeze({ text_size: 12, scaleX: 1.5 });
  const variation = Object.freeze({ text_style: textStyle, value: 'Sample' });
  const quote = Object.freeze({ variations: [variation], client_files: [{ id: 7 }] });
  const first = encodeMerchiApiData(quote);

  assert.deepEqual([...encodeMerchiApiData(quote)], [...first]);
  assert.deepEqual(JSON.parse(first.get('variations-0-textStyle')), { textSize: 12, scaleX: 1.5 });
  assert.equal(first.get('clientFiles-0-id'), '7');
});
