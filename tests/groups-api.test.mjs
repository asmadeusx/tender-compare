import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server.js';

let ctx, base, tmp;

const seedState = {
  contractors: [
    { id: 'c-dns', name: 'DNS', color: '#FFB224', note: '', ord: 0 },
    { id: 'c-cit', name: 'CIT', color: '#4D8DFF', note: '', ord: 1 }
  ],
  positions: [
    { id: 'a1', section: 'components', name: 'БП Brand1', qty: 1, unit: 'шт', note: '', delivery: false, ord: 0,
      offers: { 'c-dns': { name: 'x', art: '', url: '', price: 4000 }, 'c-cit': { name: 'x', art: '', url: '', price: 4100 } } },
    { id: 'a2', section: 'components', name: 'БП Brand2', qty: 1, unit: 'шт', note: '', delivery: false, ord: 1,
      offers: { 'c-dns': { name: 'x', art: '', url: '', price: 4200 }, 'c-cit': { name: 'x', art: '', url: '', price: 4000 } } },
    { id: 'd1', section: 'discounts', name: 'Скидка', qty: 1, unit: '—', note: '', delivery: false, ord: 2,
      offers: { 'c-cit': { name: 'x', art: '', url: '', price: 1000 } } }
  ]
};

const putGroup = (pid, gid) => fetch(`${base}/api/positions/${pid}/group`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ group_id: gid })
});

before(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'svod-groups-'));
  ctx = await startServer({ host: '127.0.0.1', port: 0, dbPath: join(tmp, 'test.sqlite') });
  base = `http://127.0.0.1:${ctx.port}`;
});

after(() => {
  try { ctx?.server.close(); } catch {}
  try { ctx?.db.close(); } catch {}
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test('GET /api/groups: пустое состояние → пустой список', async () => {
  const res = await fetch(`${base}/api/groups`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), []);
});

test('PUT group: пустое состояние → 409', async () => {
  const res = await putGroup('a1', 'g1');
  assert.equal(res.status, 409);
});

test('засеиваем состояние', async () => {
  const res = await fetch(`${base}/api/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(seedState)
  });
  assert.equal(res.status, 200);
});

test('PUT group: назначает группе позицию', async () => {
  const res = await putGroup('a1', 'g1');
  assert.equal(res.status, 200);
  const pos = await res.json();
  assert.equal(pos.group_id, 'g1');
});

test('PUT group: скидки не группируются → 400', async () => {
  const res = await putGroup('d1', 'g1');
  assert.equal(res.status, 400);
});

test('PUT group: несуществующая позиция → 404', async () => {
  const res = await putGroup('nope', 'g1');
  assert.equal(res.status, 404);
});

test('PUT group: невалидный group_id → 400', async () => {
  const res = await putGroup('a2', 123);
  assert.equal(res.status, 400);
});

test('GET /api/groups: группа собирается после назначения обеих позиций', async () => {
  await putGroup('a2', 'g1');
  const groups = await (await fetch(`${base}/api/groups`)).json();
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].positionIds, ['a1', 'a2']);
  assert.equal(groups[0].per['c-dns'], 4000);
  assert.equal(groups[0].per['c-cit'], 4000);
});

test('PUT group: снятие группы убирает её из списка', async () => {
  const res = await putGroup('a1', null);
  assert.equal(res.status, 200);
  const groups = await (await fetch(`${base}/api/groups`)).json();
  assert.deepEqual(groups, []);
});