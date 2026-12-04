import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, basename, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const DEFAULT_DB = process.env.SVOD_DB || join(ROOT, 'db', 'tender.sqlite');
export const DEFAULT_DIR = process.env.SVOD_BACKUP_DIR || join(ROOT, 'backups');
export const DEFAULT_KEEP = Number(process.env.SVOD_BACKUP_KEEP || 14);

const stamp = (d) => d.toISOString().replace(/[-:T]/g, '').slice(0, 14);

export function createBackup(dbPath = DEFAULT_DB, dir = DEFAULT_DIR, when = new Date()) {
  if (!existsSync(dbPath)) throw new Error('db not found: ' + dbPath);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `tender-${stamp(when)}.sqlite`);
  const db = new Database(dbPath, { fileMustExist: true });
  try { db.prepare('VACUUM INTO ?').run(file); } finally { db.close(); }

  const check = new Database(file, { readonly: true });
  let integrity, schema;
  try {
    integrity = check.pragma('integrity_check', { simple: true });
    const row = check.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
    schema = row ? Number(row.value) : null;
  } finally { check.close(); }
  if (integrity !== 'ok') { rmSync(file, { force: true }); throw new Error('backup failed integrity check'); }

  const bytes = statSync(file).size;
  writeFileSync(join(dir, 'last-backup.json'), JSON.stringify({
    file: basename(file), at: when.toISOString(), integrity, schema_version: schema, bytes
  }, null, 2));
  return { file, integrity, schema_version: schema, bytes };
}

export function listBackups(dir = DEFAULT_DIR) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => /^tender-\d{14}\.sqlite$/.test(f)).sort();
}

export function rotateBackups(dir = DEFAULT_DIR, keep = DEFAULT_KEEP) {
  const files = listBackups(dir);
  const removed = [];
  while (files.length > keep) {
    const f = files.shift();
    rmSync(join(dir, f), { force: true });
    removed.push(f);
  }
  return removed;
}

const isDirect = process.argv[1] && normalize(fileURLToPath(import.meta.url)) === normalize(process.argv[1]);
if (isDirect) {
  try {
    const r = createBackup();
    const removed = rotateBackups();
    console.log(`[backup] ok ${basename(r.file)} (${r.bytes} B, schema v${r.schema_version}); rotated ${removed.length}`);
  } catch (e) { console.error('[backup] FAIL', e.message); process.exit(1); }
}