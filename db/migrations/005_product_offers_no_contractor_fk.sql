-- Миграция 005: каталог ссылается на id контрагентов из снимка состояния,
-- а не на нормализованную таблицу contractors (она зарезервирована под API тендеров).
CREATE TABLE product_offers_new (
  product_id    TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  contractor_id TEXT NOT NULL,
  name          TEXT NOT NULL DEFAULT '',
  art           TEXT NOT NULL DEFAULT '',
  url           TEXT NOT NULL DEFAULT '',
  last_price    REAL NOT NULL DEFAULT 0 CHECK (last_price >= 0),
  last_seen     TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (product_id, contractor_id)
);

INSERT INTO product_offers_new SELECT * FROM product_offers;
DROP TABLE product_offers;
ALTER TABLE product_offers_new RENAME TO product_offers;
CREATE INDEX idx_product_offers_contractor ON product_offers(contractor_id);