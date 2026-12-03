import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server.js';

let ctx, base, tmp;

before(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'svod-products-'));
  ctx = await startServer({ host: '127.0.0.1', port: 0, dbPath: join(tmp, 'test.sqlite') });
  base = `http://127.0.0.1:${ctx.port}`;
  // Тестовые контрагенты для FK в product_offers
  ctx.db.prepare(`INSERT INTO contractors(id, name) VALUES ('c-dns', 'DNS-SHOP')`).run();
  ctx.db.prepare(`INSERT INTO contractors(id, name) VALUES ('c-cit', 'CITILINK')`).run();
});

after(() => {
  ctx?.server.close();
  ctx?.db.close();
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test('POST /api/products: создаёт товар с offers', async () => {
  const res = await fetch(`${base}/api/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'prod-test-1',
      name: 'Блок питания Brand1',
      art: 'BP001',
      offers: {
        'c-dns': { name: 'БП Brand1 600W', art: '1684070', url: 'https://dns/1684070/', lastPrice: 4199 }
      }
    })
  });
  assert.equal(res.status, 201);
  const product = await res.json();
  assert.equal(product.id, 'prod-test-1');
  assert.equal(product.name, 'Блок питания Brand1');
});

test('GET /api/products: возвращает список товаров с offers', async () => {
  const res = await fetch(`${base}/api/products`);
  assert.equal(res.status, 200);
  const products = await res.json();
  assert.ok(Array.isArray(products));
  assert.ok(products.length > 0);
  const prod = products.find((p) => p.id === 'prod-test-1');
  assert.ok(prod);
  assert.ok(prod.offers['c-dns']);
  assert.equal(prod.offers['c-dns'].lastPrice, 4199);
});

test('GET /api/products?q=: поиск по названию', async () => {
  await fetch(`${base}/api/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'prod-test-2', name: 'Корпус ZALMAN', art: '4738217' })
  });
  
  const res = await fetch(`${base}/api/products?q=корпус`);
  const products = await res.json();
  assert.equal(products.length, 1);
  assert.equal(products[0].id, 'prod-test-2');
});

test('PUT /api/products/:id: обновляет name и добавляет offer', async () => {
  const res = await fetch(`${base}/api/products/prod-test-1`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Блок питания Brand1 Model2',
      offers: {
        'c-cit': { name: 'БП Brand1 600W Citilink', art: '2159029', lastPrice: 4100 }
      }
    })
  });
  assert.equal(res.status, 200);
  const product = await res.json();
  assert.equal(product.name, 'Блок питания Brand1 Model2');
  assert.ok(product.offers['c-dns']);
  assert.ok(product.offers['c-cit']);
  assert.equal(product.offers['c-cit'].lastPrice, 4100);
});

test('PUT /api/products/:id: 404 для несуществующего', async () => {
  const res = await fetch(`${base}/api/products/nonexistent`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Test' })
  });
  assert.equal(res.status, 404);
});

test('POST /api/products: 400 без name', async () => {
  const res = await fetch(`${base}/api/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ art: 'test' })
  });
  assert.equal(res.status, 400);
});