-- Миграция 002: каталог товаров и группировка аналогов.
CREATE TABLE products (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  art        TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE product_offers (
  product_id    TEXT NOT NULL REFERENCES products(id)    ON DELETE CASCADE,
  contractor_id TEXT NOT NULL REFERENCES contractors(id) ON DELETE CASCADE,
  name          TEXT NOT NULL DEFAULT '',
  art           TEXT NOT NULL DEFAULT '',
  url           TEXT NOT NULL DEFAULT '',
  last_price    REAL NOT NULL DEFAULT 0 CHECK (last_price >= 0),
  last_seen     TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (product_id, contractor_id)
);

ALTER TABLE positions ADD COLUMN group_id TEXT;

CREATE INDEX idx_products_name             ON products(name);
CREATE INDEX idx_product_offers_contractor ON product_offers(contractor_id);
CREATE INDEX idx_positions_group           ON positions(group_id);