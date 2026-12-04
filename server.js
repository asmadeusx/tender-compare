import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, rmSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join, normalize, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import Database from 'better-sqlite3';
import { createBackup, listBackups, rotateBackups, DEFAULT_DIR } from './scripts/backup.mjs';
import { validateState, createEmptyState } from './js/state.js';
import { groupCalc } from './js/calc.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const HOST = process.env.SVOD_HOST || '127.0.0.1';
const PORT = Number(process.env.SVOD_PORT ?? 8787);
const DB_PATH = process.env.SVOD_DB || join(ROOT, 'db', 'tender.sqlite');
const BODY_LIMIT = 5 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.map': 'application/json'
};

const STATIC_ALLOWED = new Set(['index.html', 'css', 'js', 'vendor', 'examples']);

export function openDb(dbPath = DB_PATH) {
  if (dbPath !== ':memory:') {
    const dir = join(dbPath, '..');
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  }
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(readFileSync(join(ROOT, 'db', 'schema.sql'), 'utf8'));
  runMigrations(db);
  return db;
}

const MIGRATIONS_DIR = join(ROOT, 'db', 'migrations');

export function runMigrations(db, dir = MIGRATIONS_DIR) {
  const row = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
  let version = row ? Number(row.value) : 1;
  if (!existsSync(dir)) return version;

  const files = readdirSync(dir)
    .filter((f) => /^\d+.*\.sql$/.test(f))
    .sort((a, b) => Number(/^\d+/.exec(a)[0]) - Number(/^\d+/.exec(b)[0]));

  for (const file of files) {
    const n = Number(/^\d+/.exec(file)[0]);
    if (n <= version) continue;

    const sql = readFileSync(join(dir, file), 'utf8')
      .split(/\r?\n/)
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n');

    const statements = sql.split(';').map((s) => s.trim()).filter(Boolean);

    db.transaction(() => {
      for (const stmt of statements) {
        try {
          db.prepare(stmt).run();
        } catch (e) {
          throw new Error(`Миграция ${file}: ${e.message} | оператор: ${stmt.slice(0, 100)}`);
        }
      }
      db.prepare(`INSERT INTO meta(key, value) VALUES ('schema_version', ?)
                  ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(String(n));
    })();

    version = n;
    console.log(`[svod] migration applied: ${file}`);
  }
  return version;
}

export function getState(db) {
  const row = db.prepare("SELECT value, updated_at FROM kv_state WHERE key = 'state'").get();
  if (!row) return { state: null, updated_at: null };
  return { state: JSON.parse(row.value), updated_at: row.updated_at };
}

export function setState(db, state) {
  db.prepare(`INSERT INTO kv_state(key, value) VALUES ('state', ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value,
                                             updated_at = datetime('now')`)
    .run(JSON.stringify(state));
  return getState(db);
}

export function exportEnvelope(db) {
  const { state, updated_at } = getState(db);
  const v = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
  const products = db.prepare('SELECT id, name, art FROM products ORDER BY id').all().map((pr) => {
    const offers = db.prepare(`SELECT contractor_id, name, art, url, last_price, last_seen
                               FROM product_offers WHERE product_id = ?`).all(pr.id);
    return {
      ...pr,
      offers: Object.fromEntries(offers.map((o) => [o.contractor_id, {
        name: o.name, art: o.art, url: o.url, lastPrice: o.last_price, lastSeen: o.last_seen
      }]))
    };
  });
  return {
    format: 'svod-tender-compare',
    version: 1,
    schema_version: v ? Number(v.value) : null,
    exported_at: new Date().toISOString(),
    state,
    state_updated_at: updated_at,
    products
  };
}

export function applyImport(db, env) {
  const bad = (msg) => { const e = new Error(msg); e.code = 400; throw e; };
  if (!env || typeof env !== 'object' || env.format !== 'svod-tender-compare' || env.version !== 1) bad('unknown format');
  if (env.state !== null && env.state !== undefined && !validateState(env.state)) bad('invalid state');
  const products = Array.isArray(env.products) ? env.products : [];
  return db.transaction(() => {
    if (env.state) setState(db, env.state);
    db.prepare('DELETE FROM product_offers').run();
    db.prepare('DELETE FROM products').run();
    for (const pr of products) {
      if (!pr || !pr.id || !pr.name) bad('invalid product');
      db.prepare('INSERT INTO products(id, name, art, name_lower, art_lower) VALUES (?,?,?,?,?)')
        .run(pr.id, pr.name, pr.art || '', pr.name.toLowerCase(), (pr.art || '').toLowerCase());
      for (const [cid, o] of Object.entries(pr.offers || {})) {
        db.prepare(`INSERT INTO product_offers(product_id, contractor_id, name, art, url, last_price)
                    VALUES (?,?,?,?,?,?)`)
          .run(pr.id, cid, o.name || '', o.art || '', o.url || '', o.lastPrice || 0);
      }
    }
    return {
      contractors: env.state?.contractors?.length || 0,
      positions: env.state?.positions?.length || 0,
      products: products.length
    };
  })();
}

function readBodyBuffer(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (ch) => {
      size += ch.length;
      if (size > BODY_LIMIT) {
        reject(Object.assign(new Error('payload too large'), { code: 413 }));
        req.destroy();
        return;
      }
      chunks.push(ch);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res, code, payload) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > BODY_LIMIT) {
        reject(Object.assign(new Error('payload too large'), { code: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function serveStatic(res, pathname, method) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const nrel = normalize(rel).replace(/\\/g, '/');
  if (nrel.startsWith('..') || nrel.startsWith('/')) return sendJson(res, 403, { error: 'forbidden' });
  const top = nrel.split('/')[0];
  if (!STATIC_ALLOWED.has(top)) return sendJson(res, 404, { error: 'not found' });
  const full = join(ROOT, nrel);
  let st;
  try { st = await stat(full); } catch { return sendJson(res, 404, { error: 'not found' }); }
  if (!st.isFile()) return sendJson(res, 404, { error: 'not found' });
  res.writeHead(200, {
    'Content-Type': MIME[extname(full).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-cache'
  });
  if (method === 'HEAD') return res.end();
  res.end(await readFile(full));
}

export function createApp(db) {
  let lastBackupWhen = 0; // монотонность имён: два снимка в одну секунду получают разные имена
  return createServer(async (req, res) => {
    const t0 = Date.now();
    res.on('finish', () => console.log(`[svod] ${req.method} ${req.url} → ${res.statusCode} (${Date.now() - t0}ms)`));
    try {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const p = url.pathname;

      // === Каталог товаров ===
      if (p === '/api/products' && req.method === 'GET') {
        const q = (url.searchParams.get('q') || '').toLowerCase();
        const like = `%${q}%`;
        const rows = db.prepare(`SELECT id, name, art, created_at, updated_at
                                 FROM products
                                 WHERE name_lower LIKE ? OR art_lower LIKE ?
                                 ORDER BY updated_at DESC`).all(like, like);

        const products = rows.map((prod) => {
          const offers = db.prepare(`SELECT contractor_id, name, art, url, last_price, last_seen
                                     FROM product_offers
                                     WHERE product_id = ?`).all(prod.id);
          return {
            ...prod,
            offers: Object.fromEntries(offers.map((o) => [o.contractor_id, {
              name: o.name,
              art: o.art,
              url: o.url,
              lastPrice: o.last_price,
              lastSeen: o.last_seen
            }]))
          };
        });

        return sendJson(res, 200, products);
      }

      if (p === '/api/products' && req.method === 'POST') {
        const raw = await readBody(req);
        let body;
        try { body = JSON.parse(raw); } catch { return sendJson(res, 400, { error: 'invalid json' }); }
        if (!body || typeof body !== 'object' || !body.name || typeof body.name !== 'string') {
          return sendJson(res, 400, { error: 'name is required' });
        }
        const id = body.id || randomUUID();
        const { name, art = '', offers = {} } = body;
        const nameLower = name.toLowerCase();
        const artLower = art.toLowerCase();

        const insertProduct = db.transaction(() => {
          db.prepare(`INSERT INTO products(id, name, art, name_lower, art_lower) VALUES (?, ?, ?, ?, ?)`)
            .run(id, name, art, nameLower, artLower);
          for (const [cid, offer] of Object.entries(offers)) {
            db.prepare(`INSERT INTO product_offers(product_id, contractor_id, name, art, url, last_price)
                        VALUES (?, ?, ?, ?, ?, ?)`).run(
              id, cid, offer.name || '', offer.art || '', offer.url || '', offer.lastPrice || 0
            );
          }
          return db.prepare(`SELECT id, name, art, created_at, updated_at FROM products WHERE id = ?`).get(id);
        });

        const product = insertProduct();
        return sendJson(res, 201, product);
      }

      if (p.match(/^\/api\/products\/[^/]+$/) && req.method === 'PUT') {
        const id = p.split('/').pop();
        const raw = await readBody(req);
        let body;
        try { body = JSON.parse(raw); } catch { return sendJson(res, 400, { error: 'invalid json' }); }

        const existing = db.prepare(`SELECT id FROM products WHERE id = ?`).get(id);
        if (!existing) return sendJson(res, 404, { error: 'product not found' });

        const { name, art, offers } = body;

        const updateProduct = db.transaction(() => {
          if (name !== undefined || art !== undefined) {
            const cur = db.prepare('SELECT name, art FROM products WHERE id = ?').get(id);
            const newName = name !== undefined ? name : cur.name;
            const newArt = art !== undefined ? art : cur.art;
            db.prepare(`UPDATE products
                        SET name = ?, art = ?, name_lower = ?, art_lower = ?, updated_at = datetime('now')
                        WHERE id = ?`)
              .run(newName, newArt, newName.toLowerCase(), newArt.toLowerCase(), id);
          }

          if (offers && typeof offers === 'object') {
            for (const [cid, offer] of Object.entries(offers)) {
              const has = db.prepare(`SELECT product_id FROM product_offers
                                      WHERE product_id = ? AND contractor_id = ?`).get(id, cid);
              if (has) {
                db.prepare(`UPDATE product_offers
                            SET name = ?, art = ?, url = ?, last_price = ?, last_seen = datetime('now')
                            WHERE product_id = ? AND contractor_id = ?`).run(
                  offer.name || '', offer.art || '', offer.url || '', offer.lastPrice || 0, id, cid
                );
              } else {
                db.prepare(`INSERT INTO product_offers(product_id, contractor_id, name, art, url, last_price)
                            VALUES (?, ?, ?, ?, ?, ?)`).run(
                  id, cid, offer.name || '', offer.art || '', offer.url || '', offer.lastPrice || 0
                );
              }
            }
          }

          const product = db.prepare(`SELECT id, name, art, created_at, updated_at FROM products WHERE id = ?`).get(id);
          const offersList = db.prepare(`SELECT contractor_id, name, art, url, last_price, last_seen
                                         FROM product_offers WHERE product_id = ?`).all(id);
          return {
            ...product,
            offers: Object.fromEntries(offersList.map((o) => [o.contractor_id, {
              name: o.name,
              art: o.art,
              url: o.url,
              lastPrice: o.last_price,
              lastSeen: o.last_seen
            }]))
          };
        });

        const product = updateProduct();
        return sendJson(res, 200, product);
      }

      if (p.match(/^\/api\/products\/[^/]+$/) && req.method === 'DELETE') {
        const id = p.split('/').pop();
        const ex = db.prepare('SELECT id FROM products WHERE id = ?').get(id);
        if (!ex) return sendJson(res, 404, { error: 'product not found' });
        db.prepare('DELETE FROM products WHERE id = ?').run(id);
        return sendJson(res, 200, { ok: true, id });
      }

      // === Группы аналогов ===
      if (p === '/api/groups' && req.method === 'GET') {
        const { state } = getState(db);
        if (!state) return sendJson(res, 200, []);
        return sendJson(res, 200, groupCalc(state));
      }

      const groupRoute = p.match(/^\/api\/positions\/([^/]+)\/group$/);
      if (groupRoute && req.method === 'PUT') {
        const id = decodeURIComponent(groupRoute[1]);
        const raw = await readBody(req);
        let body;
        try { body = JSON.parse(raw); } catch { return sendJson(res, 400, { error: 'invalid json' }); }
        if (!body || typeof body !== 'object' || !('group_id' in body)) {
          return sendJson(res, 400, { error: 'group_id is required' });
        }
        const gid = body.group_id;
        if (gid !== null && (typeof gid !== 'string' || gid.trim() === '' || gid.length > 100)) {
          return sendJson(res, 400, { error: 'group_id must be null or non-empty string' });
        }
        const { state } = getState(db);
        if (!state) return sendJson(res, 404, { error: 'state not found' });
        const pos = (state.positions || []).find((x) => x.id === id);
        if (!pos) return sendJson(res, 404, { error: 'position not found' });
        if (gid && pos.section === 'discounts') {
          return sendJson(res, 400, { error: 'discounts cannot be grouped' });
        }
        if (gid) pos.group_id = gid.trim(); else delete pos.group_id;
        setState(db, state);
        return sendJson(res, 200, { id, group_id: pos.group_id ?? null });
      }

      // === Импорт/экспорт ===
      if (p === '/api/export/json' && req.method === 'GET') {
        return sendJson(res, 200, exportEnvelope(db));
      }

      if (p === '/api/export/sqlite' && req.method === 'GET') {
        const tmpFile = join(tmpdir(), `svod-export-${randomUUID()}.sqlite`);
        try {
          db.prepare('VACUUM INTO ?').run(tmpFile);
          const buf = await readFile(tmpFile);
          res.writeHead(200, {
            'Content-Type': 'application/x-sqlite3',
            'Content-Disposition': 'attachment; filename="tender-compare.sqlite"',
            'Content-Length': buf.length
          });
          return res.end(buf);
        } finally {
          rmSync(tmpFile, { force: true });
        }
      }

      if (p === '/api/import/json' && req.method === 'POST') {
        const raw = await readBody(req);
        let env;
        try { env = JSON.parse(raw); } catch { return sendJson(res, 400, { error: 'invalid json' }); }
        try {
          return sendJson(res, 200, { ok: true, imported: applyImport(db, env) });
        } catch (e) {
          return sendJson(res, e.code === 400 ? 400 : 500, { error: e.message });
        }
      }

      if (p === '/api/import/sqlite' && req.method === 'POST') {
        const buf = await readBodyBuffer(req);
        const tmpFile = join(tmpdir(), `svod-import-${randomUUID()}.sqlite`);
        let src = null;
        try {
          writeFileSync(tmpFile, buf);
          src = new Database(tmpFile, { readonly: true });
          if (src.pragma('integrity_check', { simple: true }) !== 'ok') {
            return sendJson(res, 400, { error: 'corrupt sqlite file' });
          }
          const v = src.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
          const cur = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
          if (!v || Number(v.value) > Number(cur.value)) {
            return sendJson(res, 400, { error: 'missing or newer schema' });
          }
          const env = exportEnvelope(src);
          src.close(); src = null;
          try {
            return sendJson(res, 200, { ok: true, imported: applyImport(db, env) });
          } catch (e) {
            return sendJson(res, e.code === 400 ? 400 : 500, { error: e.message });
          }
        } catch (e) {
          return sendJson(res, 400, { error: 'not a valid sqlite database' });
        } finally {
          try { src?.close(); } catch { }
          rmSync(tmpFile, { force: true });
        }
      }

      // === Серверные бэкапы: снимок в backups/ + список для UI ===
      if (p === '/api/backup' && req.method === 'POST') {
        const bdir = process.env.SVOD_BACKUP_DIR || DEFAULT_DIR;
        const dbPath = db.name; // путь открытой БД, а не константа модуля — иначе тесты с tmp-БД ломаются
        if (!dbPath) return sendJson(res, 500, { error: 'in-memory db cannot be backed up' });
        try {
          let when = Date.now();
          if (when - lastBackupWhen < 1000) when = lastBackupWhen + 1000;
          lastBackupWhen = when;
          const r = createBackup(dbPath, bdir, new Date(when));
          const removed = rotateBackups(bdir);
          const st = statSync(r.file);
          return sendJson(res, 200, { ok: true, file: basename(r.file), bytes: st.size, at: st.mtime.toISOString(), rotated: removed.length });
        } catch (e) {
          return sendJson(res, 500, { error: 'backup failed: ' + e.message });
        }
      }
      if (p === '/api/backups' && req.method === 'GET') {
        const bdir = process.env.SVOD_BACKUP_DIR || DEFAULT_DIR;
        const backups = listBackups(bdir).reverse().map((f) => {
          const st = statSync(join(bdir, f));
          return { file: f, bytes: st.size, at: st.mtime.toISOString() };
        });
        return sendJson(res, 200, { ok: true, backups });
      }

            // === Сброс ===
      if (p === '/api/reset' && req.method === 'POST') {
        const raw = await readBody(req);
        let body;
        try { body = JSON.parse(raw); } catch { return sendJson(res, 400, { error: 'invalid json' }); }
        if (!body || typeof body !== 'object') return sendJson(res, 400, { error: 'body must be object' });
        const { state = false, catalog = false, factory = false } = body;
        if (typeof state !== 'boolean' || typeof catalog !== 'boolean' || typeof factory !== 'boolean') {
          return sendJson(res, 400, { error: 'flags must be booleans' });
        }

        const reset = db.transaction(() => {
          const removed = { state: false, catalog: false, factory: false };

          if (state || factory) {
            db.prepare("DELETE FROM kv_state WHERE key = 'state'").run();
            removed.state = true;
          }

          if (catalog || factory) {
            db.prepare('DELETE FROM product_offers').run();
            db.prepare('DELETE FROM products').run();
            removed.catalog = true;
          }

          if (factory) {
            // factory = state + catalog + очистка всех флагов в kv_state (кроме schema_version)
            db.prepare("DELETE FROM kv_state WHERE key != 'schema_version'").run();
            removed.factory = true;
          }

          return removed;
        })();

        return sendJson(res, 200, { ok: true, removed });
      }

      // === Прочие эндпоинты ===
      if (p === '/api/health' && req.method === 'GET') {
        const v = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
        return sendJson(res, 200, { ok: true, schema_version: v ? Number(v.value) : null });
      }
      if (p === '/api/state' && req.method === 'GET') {
        return sendJson(res, 200, getState(db));
      }
      if (p === '/api/state' && req.method === 'PUT') {
        const raw = await readBody(req);
        let parsed;
        try { parsed = JSON.parse(raw); } catch { return sendJson(res, 400, { error: 'invalid json' }); }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return sendJson(res, 400, { error: 'state must be an object' });
        }
        return sendJson(res, 200, setState(db, parsed));
      }
      if (p.startsWith('/api/')) return sendJson(res, 404, { error: 'not found' });
      if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'method not allowed' });
      return await serveStatic(res, p, req.method);
    } catch (err) {
      const code = err.code === 413 ? 413 : 500;
      return sendJson(res, code, { error: code === 413 ? 'payload too large' : 'internal error' });
    }
  });
}

export function startServer({ host = HOST, port = PORT, dbPath = DB_PATH } = {}) {
  const db = openDb(dbPath);
  const server = createApp(db);
  return new Promise((resolve) => {
    server.listen(port, host, () => resolve({ server, db, port: server.address().port }));
  });
}

const isDirectRun = process.argv[1] &&
  normalize(fileURLToPath(import.meta.url)) === normalize(process.argv[1]);

if (isDirectRun) {
  const { server, db, port } = await startServer();
  console.log(`[svod] http://${HOST}:${port} · db: ${DB_PATH}`);
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => {
      server.close(() => { db.close(); process.exit(0); });
      setTimeout(() => process.exit(0), 2000).unref();
    });
  }
}