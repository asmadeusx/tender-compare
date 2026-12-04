import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveInitialState, tourSteps, resolveDriverFactory } from '../js/tour.js';

test('resolveInitialState: сохранённое состояние важнее всего', () => {
  const saved = { contractors: [], positions: [] };
  assert.equal(resolveInitialState({ saved, tourDone: true }), saved);
  assert.equal(resolveInitialState({ saved, tourDone: false }), saved);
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
    assert.ok(typeof s.element === 'string' && s.element.length > 0, 'element обязателен');
    assert.ok(s.popover && typeof s.popover.title === 'string' && s.popover.title.length > 0, 'popover.title обязателен');
  }
});

test('tourSteps: шаги ячеек/чекбокса/строки имеют fallback-селекторы видимых узлов', () => {
  const steps = tourSteps();
  for (const i of [5, 6, 8, 10]) {
    assert.ok(Array.isArray(steps[i].fallbacks) && steps[i].fallbacks.length > 0,
      `шаг ${i + 1} обязан иметь fallbacks`);
    assert.ok(!steps[i].element.includes('bulk-bar'), 'скрытая панель не цель подсветки');
    assert.ok(!steps[i].element.includes('drawer-root'), 'закрытый drawer не цель подсветки');
  }
});

test('resolveDriverFactory: IIFE-сборка driver.js кладёт фабрику в window.driver.js', () => {
  const fn = () => ({});
  assert.equal(resolveDriverFactory({ driver: { js: fn } }), fn);
});

test('resolveDriverFactory: альтернативные имена jsDriver и driver', () => {
  const fn = () => ({});
  assert.equal(resolveDriverFactory({ driver: { jsDriver: fn } }), fn);
  assert.equal(resolveDriverFactory({ driver: { driver: fn } }), fn);
});

test('resolveDriverFactory: глобал-функция и отсутствие глобала', () => {
  const fn = () => ({});
  assert.equal(resolveDriverFactory({ driver: fn }), fn);
  assert.equal(resolveDriverFactory({}), null);
  assert.equal(resolveDriverFactory(null), null);
});

test('resolveDriverFactory: объект без фабрики → null, а не объект', () => {
  assert.equal(resolveDriverFactory({ driver: { js: 42 } }), null);
  assert.equal(resolveDriverFactory({ driver: {} }), null);
});

test('resolveDriverFactory: вложенный namespace и произвольный ключ сборки', () => {
  const fn = () => ({});
  assert.equal(resolveDriverFactory({ driver: { js: { driver: fn } } }), fn);
  assert.equal(resolveDriverFactory({ driver: { someBuildName: fn } }), fn);
});

test('resolveDriverFactory: ESM-namespace модуля { driver: fn }', () => {
  const fn = () => ({});
  assert.equal(resolveDriverFactory({ driver: { driver: fn, default: fn } }), fn);
});