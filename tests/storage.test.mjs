import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { loadState, saveState, debounce } from '../js/storage.js';

const LS_KEY = 'svod-tender-state-v1';

// Заглушка localStorage на Map
function makeLocalStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    _store: store
  };
}

beforeEach(() => {
  globalThis.localStorage = makeLocalStorage();
  mock.restoreAll();
});

test('loadState: успешный ответ сервера', async () => {
  mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ state: { contractors: [{ id: 'c1' }] }, updated_at: 'now' }), { status: 200 }));
  const state = await loadState();
  assert.deepEqual(state, { contractors: [{ id: 'c1' }] });
});

test('loadState: сервер недоступен → читает localStorage', async () => {
  mock.method(globalThis, 'fetch', async () => { throw new Error('network'); });
  globalThis.localStorage.setItem(LS_KEY, JSON.stringify({ contractors: [{ id: 'from-ls' }] }));
  const state = await loadState();
  assert.deepEqual(state, { contractors: [{ id: 'from-ls' }] });
});

test('loadState: сервер вернул 500 → читает localStorage', async () => {
  mock.method(globalThis, 'fetch', async () => new Response('fail', { status: 500 }));
  globalThis.localStorage.setItem(LS_KEY, JSON.stringify({ contractors: [{ id: 'ls' }] }));
  const state = await loadState();
  assert.deepEqual(state, { contractors: [{ id: 'ls' }] });
});

test('loadState: нет ни сервера, ни localStorage → null', async () => {
  mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  globalThis.localStorage.clear();
  const state = await loadState();
  assert.equal(state, null);
});

test('saveState: успешный PUT на сервер', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () => new Response('ok', { status: 200 }));
  const ok = await saveState({ contractors: [], positions: [] });
  assert.equal(ok, true);
  assert.equal(fetchMock.mock.calls.length, 1);
  const [url, opts] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, '/api/state');
  assert.equal(opts.method, 'PUT');
  assert.match(opts.headers['Content-Type'], /application\/json/);
  assert.deepEqual(JSON.parse(opts.body), { contractors: [], positions: [] });
});

test('saveState: сервер упал → фолбэк в localStorage', async () => {
  mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  const ok = await saveState({ contractors: [], positions: [] });
  assert.equal(ok, true);
  const saved = JSON.parse(globalThis.localStorage.getItem(LS_KEY));
  assert.deepEqual(saved, { contractors: [], positions: [] });
});

test('saveState: ни сервер, ни localStorage → false', async () => {
  mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  globalThis.localStorage = { getItem: () => { throw new Error('q'); }, setItem: () => { throw new Error('q'); } };
  const ok = await saveState({ contractors: [] });
  assert.equal(ok, false);
});

test('debounce: вызывается один раз за указанный интервал', async () => {
  let count = 0;
  const fn = debounce(() => { count++; }, 30);
  fn(); fn(); fn();
  assert.equal(count, 0);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(count, 1);
});