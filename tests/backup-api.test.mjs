import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { startServer } from '../server.js';

let ctx, base, tmp;

before(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'svod-bkfile-'));
  ctx = await startServer({ host: '127.0.0.1', port: 0, dbPath: join(tmp, 't.sqlite') });
  base = `http://127.0.0.1:${ctx.port}`;
});

after(() => {
  ctx?.server.close();
  ctx?.db.close();
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test('backup: GET /api/backup отдаёт валидный SQLite-снимок', async () => {
  const r = await fetch(`${base}/api/backup`);
  assert.equal(r.status, 200);
  const buf = Buffer.from(await r.arrayBuffer());
  assert.equal(buf.subarray(0, 16).toString('latin1'), 'SQLite format 3\0');
  const snap = join(tmp, 'snap.sqlite');
  writeFileSync(snap, buf);
  const db = new Database(snap, { readonly: true });
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((x) => x.name);
  db.close();
  assert.ok(tables.length >= 2, 'в снимке есть таблицы схемы');
});

test('backup+import: полный файл восстанавливает состояние и каталог', async () => {
  const pr = await fetch(`${base}/api/products`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'p-bk', name: 'Корпус', art: 'A-1', offers: {} })
  });
  assert.ok(pr.ok);
  const stateBefore = (await (await fetch(`${base}/api/state`)).json()).state;

  const snap = Buffer.from(await (await fetch(`${base}/api/backup`)).arrayBuffer());

  const rr = await fetch(`${base}/api/reset`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: true, catalog: true, factory: false })
  });
  assert.ok(rr.ok);
  const wiped = await (await fetch(`${base}/api/products`)).json();
  assert.equal(wiped.length, 0);

  const ir = await fetch(`${base}/api/import/sqlite`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-sqlite3' }, body: snap
  });
  assert.ok(ir.ok);
  const products = await (await fetch(`${base}/api/products`)).json();
  assert.ok(products.some((p) => p.id === 'p-bk'), 'каталог восстановлен');
  const stateAfter = (await (await fetch(`${base}/api/state`)).json()).state;
  assert.deepEqual(stateAfter, stateBefore, 'состояние восстановлено');
});

test('backup: серверные снимки удалены — POST /api/backup и GET /api/backups = 404', async () => {
  assert.equal((await fetch(`${base}/api/backups`)).status, 404);
  assert.equal((await fetch(`${base}/api/backup`, { method: 'POST' })).status, 404);
});