import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server.js';

let ctx, base, tmp;

before(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'svod-test-'));
  ctx = await startServer({ host: '127.0.0.1', port: 0, dbPath: join(tmp, 'test.sqlite') });
  base = `http://127.0.0.1:${ctx.port}`;
});

after(() => {
  try { ctx?.server.close(); } catch {}
  try { ctx?.db.close(); } catch {}
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test('health: ok и версия схемы', async () => {
  const r = await fetch(`${base}/api/health`);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.ok, true);
  assert.equal(j.schema_version, 2);
});

test('state: PUT затем GET возвращает то же самое', async () => {
  const put = await fetch(`${base}/api/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hello: 1, contractors: [] })
  });
  assert.equal(put.status, 200);
  const get = await fetch(`${base}/api/state`);
  const j = await get.json();
  assert.deepEqual(j.state, { hello: 1, contractors: [] });
  assert.ok(j.updated_at);
});

test('state: битый json → 400', async () => {
  const r = await fetch(`${base}/api/state`, { method: 'PUT', body: '{oops' });
  assert.equal(r.status, 400);
});

test('state: массив вместо объекта → 400', async () => {
  const r = await fetch(`${base}/api/state`, { method: 'PUT', body: '[1,2]' });
  assert.equal(r.status, 400);
});

test('статика: index.html отдаётся как text/html', async () => {
  const r = await fetch(`${base}/`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
});

test('статика: db, package.json и обход пути не отдаются', async () => {
  for (const p of ['/package.json', '/db/tender.sqlite', '/server.js', '/%2e%2e/%2e%2e/package.json']) {
    const r = await fetch(`${base}${p}`);
    assert.equal(r.status, 404, `unexpected ${r.status} for ${p}`);
  }
});

test('неизвестный api → 404, POST в статику → 405', async () => {
  const r = await fetch(`${base}/api/nope`);
  assert.equal(r.status, 404);
  const r2 = await fetch(`${base}/index.html`, { method: 'POST' });
  assert.equal(r2.status, 405);
});