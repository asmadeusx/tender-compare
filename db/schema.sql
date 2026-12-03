-- Схема БД tender-compare, версия 1.
-- Файл идемпотентен: сервер может выполнять его при каждом старте.

-- Каскадные FK нужны на каждом соединении; включаем прямо здесь,
-- чтобы любой инструмент, выполнивший этот файл, получил их сразу.
PRAGMA foreign_keys = ON;

-- Служебные ключ-значения: версия схемы, заголовок тендера, настройки.
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Контрагенты (DNS-SHOP, CITILINK и любые следующие).
CREATE TABLE IF NOT EXISTS contractors (
  id    TEXT PRIMARY KEY,
  name  TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#4D8DFF',
  note  TEXT NOT NULL DEFAULT '',
  ord   INTEGER NOT NULL DEFAULT 0
);

-- Позиции закупки = строки листа Excel.
-- section повторяет блоки листа; qty=0 строки (ОЗУ 3/4, SSD 2, HDD,
-- Видеокарта, MS Office) хранятся как есть и просто не участвуют в итогах.
-- delivery=1 у строки «Доставка» — она исключается из итога «без доставки».
-- Скидки хранятся положительным числом, знак минус применяется при расчёте.
CREATE TABLE IF NOT EXISTS positions (
  id       TEXT PRIMARY KEY,
  section  TEXT NOT NULL CHECK (section IN
             ('components','software','peripherals','services','discounts')),
  name     TEXT NOT NULL,
  qty      REAL NOT NULL DEFAULT 1 CHECK (qty >= 0),
  unit     TEXT NOT NULL DEFAULT 'шт',
  note     TEXT NOT NULL DEFAULT '',
  delivery INTEGER NOT NULL DEFAULT 0 CHECK (delivery IN (0,1)),
  ord      INTEGER NOT NULL DEFAULT 0
);

-- Предложение контрагента по позиции = ячейка таблицы Excel
-- (название / артикул / цена). Сумма НЕ хранится — это qty * price.
-- Отсутствие строки = «у контрагента нет предложения» (как пустая ячейка
-- у DNS во втором «Кулер на Корпус»). PK не даёт двух предложений на пару.
CREATE TABLE IF NOT EXISTS offers (
  position_id   TEXT NOT NULL REFERENCES positions(id)   ON DELETE CASCADE,
  contractor_id TEXT NOT NULL REFERENCES contractors(id) ON DELETE CASCADE,
  name          TEXT NOT NULL DEFAULT '',
  art           TEXT NOT NULL DEFAULT '',
  url           TEXT NOT NULL DEFAULT '',
  price         REAL NOT NULL DEFAULT 0 CHECK (price >= 0),
  PRIMARY KEY (position_id, contractor_id)
);

-- JSON-снимок всего состояния UI для быстрого load/save через сервер.
CREATE TABLE IF NOT EXISTS kv_state (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Порядок строк внутри секций и порядок контрагентов (перетаскивание).
CREATE INDEX IF NOT EXISTS idx_positions_section_ord ON positions(section, ord);
CREATE INDEX IF NOT EXISTS idx_offers_contractor     ON offers(contractor_id);

INSERT OR IGNORE INTO meta(key, value) VALUES ('schema_version', '1');

-- NOTE: PRAGMA journal_mode = WAL здесь не ставим осознанно: режим журнала —
-- свойство файла БД, его включает сервер при открытии реальной базы.