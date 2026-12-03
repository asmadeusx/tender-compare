import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Database from 'better-sqlite3';

const schema = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');

const openDb = () => {
  const db = new Database(':memory:');
  db.exec(schema);
  return db;
};

test('схема создаёт все таблицы', () => {
  const db = openDb();
  const names = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name);
  for (const t of ['meta', 'contractors', 'positions', 'offers', 'kv_state']) {
    assert.ok(names.includes(t), `нет таблицы ${t}`);
  }
  db.close();
});

test('meta: schema_version проставлен', () => {
  const db = openDb();
  const row = db.prepare("SELECT value FROM meta WHERE key='schema_version'").get();
  assert.ok(row && Number(row.value) >= 1);
  db.close();
});

test('positions: CHECK отсекает левую секцию и отрицательное qty', () => {
  const db = openDb();
  assert.throws(() => db.prepare("INSERT INTO positions(id,section,name) VALUES('p1','bad','x')").run());
  assert.throws(() => db.prepare("INSERT INTO positions(id,section,name,qty) VALUES('p2','components','x',-1)").run());
  db.close();
});

test('offers: каскад при удалении позиции', () => {
  const db = openDb();
  db.prepare("INSERT INTO contractors(id,name) VALUES('c1','DNS')").run();
  db.prepare("INSERT INTO positions(id,section,name) VALUES('p1','components','Корпус')").run();
  db.prepare("INSERT INTO offers(position_id,contractor_id,price) VALUES('p1','c1',3099)").run();
  db.prepare("DELETE FROM positions WHERE id='p1'").run();
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM offers").get().c, 0);
  db.close();
});

test('offers: каскад при удалении контрагента', () => {
  const db = openDb();
  db.prepare("INSERT INTO contractors(id,name) VALUES('c1','DNS')").run();
  db.prepare("INSERT INTO positions(id,section,name) VALUES('p1','components','Корпус')").run();
  db.prepare("INSERT INTO offers(position_id,contractor_id,price) VALUES('p1','c1',3099)").run();
  db.prepare("DELETE FROM contractors WHERE id='c1'").run();
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM offers").get().c, 0);
  db.close();
});

test('offers: PK не даёт два предложения одной паре', () => {
  const db = openDb();
  db.prepare("INSERT INTO contractors(id,name) VALUES('c1','DNS')").run();
  db.prepare("INSERT INTO positions(id,section,name) VALUES('p1','components','Корпус')").run();
  db.prepare("INSERT INTO offers(position_id,contractor_id,price) VALUES('p1','c1',100)").run();
  assert.throws(() => db.prepare("INSERT INTO offers(position_id,contractor_id,price) VALUES('p1','c1',200)").run());
  db.close();
});

test('kv_state: updated_at проставляется сам', () => {
  const db = openDb();
  db.prepare("INSERT INTO kv_state(key,value) VALUES('state','{}')").run();
  const row = db.prepare("SELECT updated_at FROM kv_state WHERE key='state'").get();
  assert.ok(row.updated_at.length >= 10);
  db.close();
});