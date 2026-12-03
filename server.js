import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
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

      // === Группы аналогов ===
      if (p === '/api/groups' && req.method === 'GET') {
        const { state } = getState(db);
        if (!state) return sendJson(res, 200, []);
        return sendJson(res, 200, groupCalc(state));
      }

      if (p.match(/^\/api\/positions\/[^/]+\/group$/) && req.method === 'PUT') {
        const id = decodeURIComponent(p.split('/')[3]);
        const raw = await readBody(req);
        let body;
        try { body = JSON.parse(raw); } catch { return sendJson(res, 400, { error: 'invalid json' }); }
        if (!body || typeof body !== 'object' || !('group_id' in body)) {
          return sendJson(res, 400, { error: 'group_id is required (string or null)' });
        }
        const gid = body.group_id;
        if (gid !== null && (typeof gid !== 'string' || gid.trim() === '')) {
          return sendJson(res, 400, { error: 'group_id must be a non-empty string or null' });
        }

        const { state } = getState(db);
        if (!state || !Array.isArray(state.positions)) return sendJson(res, 409, { error: 'state is empty' });
        const pos = state.positions.find((x) => x.id === id);
        if (!pos) return sendJson(res, 404, { error: 'position not found' });
        if (gid !== null && pos.section === 'discounts') {
          return sendJson(res, 400, { error: 'discounts cannot be grouped' });
        }

        pos.group_id = gid;
        setState(db, state);
        return sendJson(res, 200, pos);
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