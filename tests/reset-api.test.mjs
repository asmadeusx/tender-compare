import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server.js';

let ctx, base, tmp;

before(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'svod-reset-'));
  ctx = await startServer({ host: '127.0.0.1', port: 0, dbPath: join(tmp, 't.sqlite') });
  base = `http://127.0.0.1:${ctx.port}`;
  // Засеиваем состояние и каталог
  await fetch(`${base}/api/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contractors: [{ id: 'c1', name: 'Test' }], positions: [] })
  });
  await fetch(`${base}/api/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Test Product', art: 'T001' })
  });
});

after(() => {
  ctx?.server.close();
  ctx?.db.close();
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test('reset: state only очищает kv_state, каталог остаётся', async () => {
  const r = await fetch(`${base}/api/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: true, catalog: false, factory: false })
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.ok, true);
  assert.equal(j.removed.state, true);
  assert.equal(j.removed.catalog, false);

  const state = await (await fetch(`${base}/api/state`)).json();
  assert.equal(state.state, null);

  const products = await (await fetch(`${base}/api/products`)).json();
  assert.ok(products.length > 0, 'каталог должен остаться');
});

test('reset: catalog only очищает products, состояние остаётся', async () => {
  // Восстанавливаем состояние
  await fetch(`${base}/api/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contractors: [{ id: 'c1', name: 'Test' }], positions: [] })
  });
  const r = await fetch(`${base}/api/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: false, catalog: true, factory: false })
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.removed.catalog, true);
  assert.equal(j.removed.state, false);

  const products = await (await fetch(`${base}/api/products`)).json();
  assert.equal(products.length, 0);

  const state = await (await fetch(`${base}/api/state`)).json();
  assert.ok(state.state !== null, 'состояние должно остаться');
});

test('reset: factory очищает всё', async () => {
  // Восстанавливаем состояние и каталог
  await fetch(`${base}/api/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contractors: [{ id: 'c1', name: 'Test' }], positions: [] })
  });
  await fetch(`${base}/api/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Test Product 2', art: 'T002' })
  });

  const r = await fetch(`${base}/api/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: false, catalog: false, factory: true })
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.removed.factory, true);
  assert.equal(j.removed.state, true);
  assert.equal(j.removed.catalog, true);

  const state = await (await fetch(`${base}/api/state`)).json();
  assert.equal(state.state, null);

  const products = await (await fetch(`${base}/api/products`)).json();
  assert.equal(products.length, 0);
});

test('reset: битый JSON → 400', async () => {
  const r = await fetch(`${base}/api/reset`, { method: 'POST', body: '{oops' });
  assert.equal(r.status, 400);
});

test('reset: не-boolean флаги → 400', async () => {
  const r = await fetch(`${base}/api/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: 'yes', catalog: false, factory: false })
  });
  assert.equal(r.status, 400);
});