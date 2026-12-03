import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Database from 'better-sqlite3';
import { openDb, runMigrations } from '../server.js';

const schema = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');

test('openDb: свежая база сразу версии 2, каталог на месте', () => {
  const db = openDb(':memory:');
  const v = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
  assert.equal(Number(v.value), 2);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
  assert.ok(tables.includes('products'));
  assert.ok(tables.includes('product_offers'));
  const cols = db.prepare('PRAGMA table_info(positions)').all().map((c) => c.name);
  assert.ok(cols.includes('group_id'));
  db.close();
});

test('миграция 002 сохраняет данные v1', () => {
  const db = new Database(':memory:');
  db.exec(schema); // только v1, без миграций
  db.prepare("INSERT INTO contractors(id, name) VALUES ('c1', 'DNS')").run();
  db.prepare("INSERT INTO positions(id, section, name) VALUES ('p1', 'components', 'Корпус')").run();
  const v = runMigrations(db);
  assert.equal(v, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM positions').get().c, 1);
  assert.equal(db.prepare("SELECT group_id FROM positions WHERE id = 'p1'").get().group_id, null);
  db.close();
});

test('миграции идемпотентны: повторный прогон не падает', () => {
  const db = openDb(':memory:');
  const v = runMigrations(db); // второй проход по уже мигрированной базе
  assert.equal(v, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM products').get().c, 0);
  db.close();
});

test('product_offers: каскад при удалении товара', () => {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO contractors(id, name) VALUES ('c1', 'DNS')").run();
  db.prepare("INSERT INTO products(id, name, art) VALUES ('pr1', 'Блок питания', '1684070')").run();
  db.prepare("INSERT INTO product_offers(product_id, contractor_id, last_price) VALUES ('pr1', 'c1', 4199)").run();
  db.prepare("DELETE FROM products WHERE id = 'pr1'").run();
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM product_offers').get().c, 0);
  db.close();
});