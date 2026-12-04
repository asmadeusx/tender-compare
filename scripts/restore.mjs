import { mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

export function verifyBackup(file) {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const integrity = db.pragma('integrity_check', { simple: true });
    const row = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
    return { integrity, schema_version: row ? Number(row.value) : null };
  } finally { db.close(); }
}

export function restoreBackup(file, targetDbPath) {
  const v = verifyBackup(file);
  if (v.integrity !== 'ok') throw new Error('corrupt backup');
  mkdirSync(dirname(targetDbPath), { recursive: true });
  rmSync(targetDbPath + '-wal', { force: true });
  rmSync(targetDbPath + '-shm', { force: true });
  copyFileSync(file, targetDbPath);
  return v;
}

const isDirect = process.argv[1] && normalize(fileURLToPath(import.meta.url)) === normalize(process.argv[1]);
if (isDirect) {
  const from = process.argv[process.argv.indexOf('--from') + 1];
  const to = process.argv[process.argv.indexOf('--to') + 1];
  if (!from || !to) { console.error('usage: node scripts/restore.mjs --from <backup.sqlite> --to <db.sqlite> (сервер должен быть остановлен)'); process.exit(1); }
  const v = restoreBackup(from, to);
  console.log(`[restore] ok → ${to} (schema v${v.schema_version})`);
}