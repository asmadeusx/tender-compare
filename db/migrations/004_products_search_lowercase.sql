ALTER TABLE products ADD COLUMN name_lower TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN art_lower TEXT NOT NULL DEFAULT '';

CREATE INDEX idx_products_name_lower ON products(name_lower);
CREATE INDEX idx_products_art_lower ON products(art_lower);