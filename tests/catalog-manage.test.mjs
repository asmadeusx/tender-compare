import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server.js';

let ctx, base, tmp;
before(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'svod-cat-'));
  ctx = await startServer({ host: '127.0.0.1', port: 0, dbPath: join(tmp, 't.sqlite') });
  base = `http://127.0.0.1:${ctx.port}`;
});
after(() => {
  try { ctx.server.closeAllConnections(); } catch {}
  try { ctx.server.close(); } catch {}
  try { ctx.db.close(); } catch {}
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test('DELETE /api/products/:id удаляет товар и каскадно предложения', async () => {
  await fetch(base + '/api/products', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'pr-del', name: 'Тест', art: '1', offers: { 'c-x': { name: 'o', art: '1', url: '', lastPrice: 5 } } })
  });
  const r = await fetch(base + '/api/products/pr-del', { method: 'DELETE' });
  assert.equal(r.status, 200);
  const list = await (await fetch(base + '/api/products')).json();
  assert.equal(list.find((p) => p.id === 'pr-del'), undefined);
  assert.equal(ctx.db.prepare('SELECT COUNT(*) c FROM product_offers WHERE product_id = ?').get('pr-del').c, 0);
});

test('DELETE несуществующего товара → 404', async () => {
  assert.equal((await fetch(base + '/api/products/nope', { method: 'DELETE' })).status, 404);
});