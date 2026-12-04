import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { startServer } from '../server.js';

const cleanup = (t, c) => {
  try { c?.server.closeAllConnections(); } catch {} // рвём keep-alive сокеты fetch
  try { c?.server.close(); } catch {}
  try { c?.server.unref(); } catch {}               // не держим событийный цикл
  try { c?.db.close(); } catch {}
  rmSync(t, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
};

after(() => { cleanup(tmpA, A); cleanup(tmpB, B); });

let A, B, tmpA, tmpB;
const stateSeed = {
  contractors: [{ id: 'c-dns', name: 'DNS' }],
  positions: [{ id: 'p1', section: 'components', name: 'Корпус', qty: 1, unit: 'шт', delivery: false,
    offers: { 'c-dns': { name: 'x', art: '1', url: '', price: 100 } } }]
};
const urlA = (p) => `http://127.0.0.1:${A.port}${p}`;
const urlB = (p) => `http://127.0.0.1:${B.port}${p}`;
const post = (url, body, type = 'application/json') => fetch(url, {
  method: 'POST', headers: { 'Content-Type': type },
  body: type === 'application/json' ? JSON.stringify(body) : body
});

before(async () => {
  tmpA = mkdtempSync(join(tmpdir(), 'svod-tr-a-'));
  tmpB = mkdtempSync(join(tmpdir(), 'svod-tr-b-'));
  A = await startServer({ host: '127.0.0.1', port: 0, dbPath: join(tmpA, 'a.sqlite') });
  B = await startServer({ host: '127.0.0.1', port: 0, dbPath: join(tmpB, 'b.sqlite') });

  const rState = await fetch(urlA('/api/state'), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(stateSeed)
  });
  assert.equal(rState.status, 200);

  const rProd = await post(urlA('/api/products'), {
    id: 'pr1', name: 'Корпус ZALMAN', art: '4738217',
    offers: { 'c-dns': { name: 'x', art: '4738217', url: '', lastPrice: 3099 } }
  });
  assert.equal(rProd.status, 201);
});

test('export/json: конверт содержит состояние и каталог', async () => {
  const env = await (await fetch(urlA('/api/export/json'))).json();
  assert.equal(env.format, 'svod-tender-compare');
  assert.equal(env.version, 1);
  assert.equal(env.state.positions.length, 1);
  assert.equal(env.products.length, 1);
});

test('export/sqlite: отдаёт валидный файл БД со снимком состояния', async () => {
  const res = await fetch(urlA('/api/export/sqlite'));
  assert.equal(res.status, 200);
  const db = new Database(Buffer.from(await res.arrayBuffer()));
  const row = db.prepare("SELECT value FROM kv_state WHERE key = 'state'").get();
  assert.deepEqual(JSON.parse(row.value), stateSeed);
  db.close();
});

test('import/json: переносит состояние и каталог на другую машину', async () => {
  const env = await (await fetch(urlA('/api/export/json'))).json();
  const res = await post(urlB('/api/import/json'), env);
  assert.equal(res.status, 200);
  const got = await (await fetch(urlB('/api/state'))).json();
  assert.deepEqual(got.state, stateSeed);
  const prods = await (await fetch(urlB('/api/products'))).json();
  assert.equal(prods.length, 1);
  assert.equal(prods[0].offers['c-dns'].lastPrice, 3099);
});

test('import/sqlite: то же самое через файл БД', async () => {
  const buf = Buffer.from(await (await fetch(urlA('/api/export/sqlite'))).arrayBuffer());
  const res = await post(urlB('/api/import/sqlite'), buf, 'application/x-sqlite3');
  assert.equal(res.status, 200);
  const got = await (await fetch(urlB('/api/state'))).json();
  assert.deepEqual(got.state, stateSeed);
});

test('import/json: чужой формат → 400', async () => {
  assert.equal((await post(urlB('/api/import/json'), { format: 'other' })).status, 400);
});

test('import/json: битое состояние → 400', async () => {
  const res = await post(urlB('/api/import/json'), { format: 'svod-tender-compare', version: 1, state: { contractors: 'oops' } });
  assert.equal(res.status, 400);
});

test('import/sqlite: мусор вместо файла → 400', async () => {
  const res = await post(urlB('/api/import/sqlite'), Buffer.from('not a sqlite file'), 'application/x-sqlite3');
  assert.equal(res.status, 400);
});

test('roundtrip: экспорт после импорта совпадает с исходным состоянием', async () => {
  const env = await (await fetch(urlB('/api/export/json'))).json();
  assert.deepEqual(env.state, stateSeed);
});