import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advanceCheckoutTab } from '../src/checkoutNavigation.ts';

const confirm = Object.freeze({ id: 'confirm', title: 'Confirm', disabled: false });
const complete = Object.freeze({ id: 'complete', title: 'Complete', disabled: true });

test('advancing checkout unlocks the next step without mutating the current tabs', () => {
  const result = advanceCheckoutTab([confirm, complete], 0);
  assert.deepEqual(result, {
    tabs: [confirm, { ...complete, disabled: false }],
    activeTabIndex: 1,
  });
});

test('advancing after checkout completes or before tabs are available preserves the current step', () => {
  assert.equal(advanceCheckoutTab([confirm, complete], 1), null);
  assert.equal(advanceCheckoutTab([], 0), null);
});
