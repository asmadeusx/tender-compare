import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, setState, getState } from '../server.js';
import { createBackup, listBackups, rotateBackups } from '../scripts/backup.mjs';
import { replicateBackups } from '../scripts/replicate.mjs';
import { restoreBackup } from '../scripts/restore.mjs';

let tmp, dbPath, seed;
before(() => {
  tmp = mkdtempSync(join(tmpdir(), 'svod-bk-'));
  dbPath = join(tmp, 'live.sqlite');
  const db = openDb(dbPath);
  seed = {
    contractors: [{ id: 'c1', name: 'DNS' }],
    positions: [{ id: 'p1', section: 'components', name: 'Корпус', qty: 1, unit: 'шт', delivery: false,
      offers: { c1: { name: 'x', art: '', url: '', price: 100 } } }]
  };
  setState(db, seed);
  db.close();
});
after(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

test('backup: консистентный снимок, integrity ok, версия схемы на месте', () => {
  const r = createBackup(dbPath, join(tmp, 'b1'), new Date('2026-12-04T02:30:00Z'));
  assert.equal(r.integrity, 'ok');
  assert.equal(r.schema_version, 5);
  assert.ok(existsSync(r.file));
});

test('rotation: хранится не больше KEEP, старые удаляются', () => {
  const dir = join(tmp, 'b2');
  for (let i = 0; i < 5; i++) createBackup(dbPath, dir, new Date(Date.UTC(2026, 11, 4, 2, i, 0)));
  assert.equal(listBackups(dir).length, 5);
  const removed = rotateBackups(dir, 3);
  assert.equal(removed.length, 2);
  assert.equal(listBackups(dir).length, 3);
  assert.ok(listBackups(dir).includes('tender-20261204020400.sqlite'));
});

test('replicate: две цели, повторный прогон идемпотентен', () => {
  const src = join(tmp, 'b3');
  createBackup(dbPath, src, new Date('2026-12-04T02:30:00Z'));
  const t1 = join(tmp, 'r1'), t2 = join(tmp, 'r2');
  const first = replicateBackups(src, [t1, t2], 14);
  assert.equal(first[0].copied, 1);
  const second = replicateBackups(src, [t1, t2], 14);
  assert.equal(second[0].copied, 0);
  assert.equal(second[0].skipped, 1);
  assert.equal(listBackups(t1).length, 1);
  assert.equal(listBackups(t2).length, 1);
});

test('restore: из снимка поднимается рабочая база с тем же состоянием', () => {
  const r = createBackup(dbPath, join(tmp, 'b4'), new Date('2026-12-04T02:30:00Z'));
  const target = join(tmp, 'restored', 'tender.sqlite');
  const v = restoreBackup(r.file, target);
  assert.equal(v.integrity, 'ok');
  const db = openDb(target);
  assert.deepEqual(getState(db).state, seed);
  db.close();
});

test('restore: битый файл отклоняется', () => {
  const bad = join(tmp, 'bad.sqlite');
  writeFileSync(bad, 'garbage');
  assert.throws(() => restoreBackup(bad, join(tmp, 'x.sqlite')));
});