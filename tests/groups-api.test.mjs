import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server.js';

let ctx, base, tmp;

const initialState = {
  contractors: [{ id: 'c-dns', name: 'DNS' }, { id: 'c-cit', name: 'CIT' }],
  positions: [
    { id: 'p1', section: 'components', name: 'БП Brand1', qty: 1, unit: 'шт', delivery: false,
      offers: { 'c-dns': { name: 'a', art: '', url: '', price: 4000 }, 'c-cit': { name: 'b', art: '', url: '', price: 4100 } } },
    { id: 'p2', section: 'components', name: 'БП Brand2', qty: 1, unit: 'шт', delivery: false,
      offers: { 'c-dns': { name: 'c', art: '', url: '', price: 4200 }, 'c-cit': { name: 'd', art: '', url: '', price: 4000 } } },
    { id: 'p3', section: 'discounts', name: 'Скидка', qty: 1, unit: '—',
      offers: { 'c-cit': { name: 'e', art: '', url: '', price: 500 } } }
  ]
};

const putJson = (url, body) => fetch(url, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

const cleanup = (t, c) => {
  try { c?.server.close(); } catch {}
  try { c?.db.close(); } catch {}
  rmSync(t, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
};

before(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'svod-groups-'));
  ctx = await startServer({ host: '127.0.0.1', port: 0, dbPath: join(tmp, 'test.sqlite') });
  base = `http://127.0.0.1:${ctx.port}`;
  await putJson(`${base}/api/state`, initialState);
});

after(() => cleanup(tmp, ctx));

test('GET /api/groups: пусто, пока групп нет', async () => {
  const res = await fetch(`${base}/api/groups`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), []);
});

test('PUT group: назначение группы видно в GET /api/groups', async () => {
  let res = await putJson(`${base}/api/positions/p1/group`, { group_id: 'g-bp' });
  assert.equal(res.status, 200);
  res = await putJson(`${base}/api/positions/p2/group`, { group_id: 'g-bp' });
  assert.equal(res.status, 200);
  const groups = await (await fetch(`${base}/api/groups`)).json();
  assert.equal(groups.length, 1);
  assert.equal(groups[0].id, 'g-bp');
  assert.deepEqual(groups[0].positionIds, ['p1', 'p2']);
  assert.equal(groups[0].per['c-dns'], 4000);
  assert.equal(groups[0].per['c-cit'], 4000);
});

test('PUT group: null выводит позицию из группы', async () => {
  const res = await putJson(`${base}/api/positions/p2/group`, { group_id: null });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).group_id, null);
  // группа из одной позиции вырождается и не показывается
  assert.deepEqual(await (await fetch(`${base}/api/groups`)).json(), []);
});

test('PUT group: скидки группировать нельзя → 400', async () => {
  const res = await putJson(`${base}/api/positions/p3/group`, { group_id: 'g-bp' });
  assert.equal(res.status, 400);
});

test('PUT group: неизвестная позиция → 404', async () => {
  const res = await putJson(`${base}/api/positions/nope/group`, { group_id: 'g' });
  assert.equal(res.status, 404);
});

test('PUT group: невалидный group_id → 400', async () => {
  assert.equal((await putJson(`${base}/api/positions/p1/group`, { group_id: 42 })).status, 400);
  assert.equal((await putJson(`${base}/api/positions/p1/group`, { group_id: '   ' })).status, 400);
  assert.equal((await putJson(`${base}/api/positions/p1/group`, {})).status, 400);
});

test('GET /api/groups: нет состояния → пустой список, не ошибка', async () => {
  const tmp2 = mkdtempSync(join(tmpdir(), 'svod-groups-empty-'));
  const ctx2 = await startServer({ host: '127.0.0.1', port: 0, dbPath: join(tmp2, 'empty.sqlite') });
  try {
    const res = await fetch(`http://127.0.0.1:${ctx2.port}/api/groups`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), []);
  } finally {
    cleanup(tmp2, ctx2);
  }
});