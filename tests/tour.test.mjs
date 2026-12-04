import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveInitialState, tourSteps } from '../js/tour.js';

test('resolveInitialState: сохранённое состояние важнее всего', () => {
  assert.deepEqual(resolveInitialState({ saved: { contractors: [], positions: [] }, tourDone: false }), { contractors: [], positions: [] });
});

test('resolveInitialState: первый запуск без сохранения → демо', () => {
  assert.equal(resolveInitialState({ saved: null, tourDone: false }), 'demo');
});

test('resolveInitialState: тур пройден, сохранения нет → чистый лист', () => {
  assert.equal(resolveInitialState({ saved: null, tourDone: true }), 'empty');
});

test('tourSteps: 14 шагов, у каждого element и popover.title', () => {
  const steps = tourSteps();
  assert.equal(steps.length, 14);
  for (const s of steps) {
    assert.ok(s.element && s.element.length > 0);
    assert.ok(s.popover.title);
    assert.ok(s.popover.description);
  }
});