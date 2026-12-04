import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server.js';

let ctx, base, tmp, bdir;

before(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'svod-bkapi-'));
  bdir = join(tmp, 'backups');
  process.env.SVOD_BACKUP_DIR = bdir; // эндпоинты читают env на запрос — боевой backups/ не трогаем
  ctx = await startServer({ host: '127.0.0.1', port: 0, dbPath: join(tmp, 't.sqlite') });
  base = `http://127.0.0.1:${ctx.port}`;
});

after(() => {
  delete process.env.SVOD_BACKUP_DIR;
  ctx?.server.close();
  ctx?.db.close();
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test('backups: пустой список на чистой папке', async () => {
  const j = await (await fetch(`${base}/api/backups`)).json();
  assert.deepEqual(j.backups, []);
});

test('backup: POST создаёт снимок в SVOD_BACKUP_DIR', async () => {
  const r = await fetch(`${base}/api/backup`, { method: 'POST' });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.ok, true);
  assert.match(j.file, /^tender-\d{14}\.sqlite$/);
  assert.ok(j.bytes > 0);
  assert.ok(existsSync(join(bdir, j.file)));
});

test('backups: список отдаёт снимок новым первым с метаданными', async () => {
  const j = await (await fetch(`${base}/api/backups`)).json();
  assert.equal(j.backups.length, 1);
  assert.match(j.backups[0].file, /^tender-\d{14}\.sqlite$/);
  assert.ok(j.backups[0].bytes > 0);
  assert.ok(j.backups[0].at);
});

test('backup: снимок — валидный sqlite (integrity ok)', async () => {
  const j = await (await fetch(`${base}/api/backup`, { method: 'POST' })).json();
  assert.ok(j.ok, 'backup должен вернуть ok: true');
  assert.ok(j.file, 'backup должен вернуть имя файла');
  const Database = (await import('better-sqlite3')).default;
  const db = new Database(join(bdir, j.file), { readonly: true, fileMustExist: true });
  assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
  db.close();
});