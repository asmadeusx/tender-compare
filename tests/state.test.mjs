import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StateManager, createEmptyState, validateState, uid } from '../js/state.js';

test('createEmptyState: пустой контракт и позиции', () => {
  const s = createEmptyState();
  assert.deepEqual(s.contractors, []);
  assert.deepEqual(s.positions, []);
});

test('validateState: отсекает битые структуры', () => {
  assert.equal(validateState(null), false);
  assert.equal(validateState({}), false);
  assert.equal(validateState({ contractors: [], positions: [] }), true);
  assert.equal(validateState({ contractors: 'oops', positions: [] }), false);
});

test('uid: генерирует уникальные id', () => {
  const ids = new Set();
  for (let i = 0; i < 100; i++) ids.add(uid());
  assert.equal(ids.size, 100);
});

test('StateManager: pushUndo и undo/redo', () => {
  const mgr = new StateManager(createEmptyState());
  mgr.pushUndo('Шаг 1');
  mgr.state.contractors.push({ id: 'c1', name: 'DNS' });
  assert.equal(mgr.canUndo(), true);
  assert.equal(mgr.canRedo(), false);
  const label = mgr.undo();
  assert.equal(label, 'Шаг 1');
  assert.equal(mgr.state.contractors.length, 0);
  assert.equal(mgr.canRedo(), true);
  mgr.redo();
  assert.equal(mgr.state.contractors.length, 1);
});

test('StateManager: undo стек ограничен MAX_UNDO', () => {
  const mgr = new StateManager(createEmptyState());
  for (let i = 0; i < 60; i++) {
    mgr.pushUndo('Шаг ' + i);
    mgr.state.contractors.push({ id: 'c' + i, name: 'Name' });
  }
  assert.ok(mgr.undoStack.length <= 50);
});

test('StateManager: setState валидирует и уведомляет подписчиков', () => {
  const mgr = new StateManager(createEmptyState());
  let notified = false;
  mgr.subscribe(() => { notified = true; });
  const ok = mgr.setState({ contractors: [{ id: 'c1', name: 'DNS' }], positions: [] }, 'Установка');
  assert.equal(ok, true);
  assert.equal(notified, true);
  assert.equal(mgr.state.contractors.length, 1);
});

test('StateManager: setState с битым состоянием возвращает false', () => {
  const mgr = new StateManager(createEmptyState());
  const ok = mgr.setState({ contractors: 'oops' }, 'Битый');
  assert.equal(ok, false);
  assert.deepEqual(mgr.state.contractors, []);
});