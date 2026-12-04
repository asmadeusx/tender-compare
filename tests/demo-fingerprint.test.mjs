import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDemoState, isDemoState } from '../js/demo-data.js';

test('isDemoState: нетронутый демо-набор распознаётся (в т.ч. через JSON-roundtrip)', () => {
  assert.equal(isDemoState(makeDemoState()), true);
  assert.equal(isDemoState(JSON.parse(JSON.stringify(makeDemoState()))), true);
});

test('isDemoState: правка цены, пустой набор и null — не демо', () => {
  const edited = makeDemoState();
  edited.positions[0].offers['c-dns'].price = 1;
  assert.equal(isDemoState(edited), false);
  assert.equal(isDemoState({ contractors: [], positions: [] }), false);
  assert.equal(isDemoState(null), false);
});