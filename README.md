# Свод тендеров

Веб-приложение для сравнения предложений контрагентов по тендеру. Позволяет загрузить позиции, добавить контрагентов с их ценами, сгруппировать аналоги, посчитать итоги с доставкой и без, выбрать лучшую смешанную корзину и выгрузить отчёт.

Работает локально, без внешних сервисов. Данные хранятся в SQLite. Бэкап — один скачанный файл полной БД; восстановление — импорт этого файла.

## Возможности

- **Позиции и контрагенты** — добавление, редактирование, удаление, drag-and-drop для сортировки
- **Аналоги** — группировка похожих позиций, в итогах учитывается минимум по группе
- **Итоги** — по каждому контрагенту, с доставкой и без, экономия лидера, смешанная корзина
- **Каталог товаров** — централизованное хранение карточек с последними ценами
- **Undo/redo** — неограниченная история изменений (Ctrl+Z / Ctrl+Y)
- **Поиск и фильтры** — по названию, артикулу; фильтры «Все / С расхождением / Без цены / Частичные / Активные»
- **Сохранённые виды** — быстрые пресеты поиска и сортировки
- **Бэкап одним файлом** — «💾 Бэкап» скачивает полный `.sqlite` (состояние + каталог + группы); восстановление — «Импорт файла…»
- **Сброс** — модалка с выбором scope (данные / каталог / заводской), двойное подтверждение; перед сбросом автоматически скачивается бэкап-файл
- **Отчёт** — standalone HTML с инлайн-стилями и нативный PDF (pdfmake, vendored, офлайн, кириллица); печать браузера — запасной путь
- **Обучающий тур** — 14 шагов на driver.js, флаг `svod-tour-done`
- **Темы** — dark/light, плотность compact/comfortable

## Системные требования

- Windows 10+ (x64)
- Go 1.27+ (или просто "скачать релиз")
- Браузер: Chrome, Edge, Firefox (последние версии)

## Быстрый старт

## Установка (v2, Go)

Один файл, без Node.js, без зависимостей.

### Windows
1. Скачай `tender-compare-vX.Y.Z-windows-amd64.zip` со страницы [Releases](https://github.com/asmadeusx/tender-compare/releases)
2. Распакуй, запусти `tender-compare.exe`
3. Откроется окно управления; кнопка «🌐 Открыть в браузере» запустит интерфейс.

### Linux (x86_64)
1. Скачай `tender-compare-vX.Y.Z-linux-amd64.tar.gz` со страницы [Releases](https://github.com/asmadeusx/tender-compare/releases)
2. Распакуй, tar xzf tender-compare-vX.Y.Z-linux-amd64.tar.gz
3. Запусти ./tender-compare
Требования: OpenGL-драйвер (обычно есть на десктопе). На headless-сервере — SVOD_NOGUI=1.



### macOS (Apple Silicon)
1. Скачай `tender-compare-vX.Y.Z-darwin-arm64.tar.gz` со страницы [Releases](https://github.com/asmadeusx/tender-compare/releases)
2. Распакуй архив
3. Запусти tender-compare
При первом запуске macOS может спросить разрешение — разреши в System Settings → Privacy & Security.

База данных `tender.sqlite` создаётся рядом с exe. Бэкапы — кнопка «💾 Бэкап» в UI.

**Требования:** Windows 10+ x64. Node.js не требуется.

## Установка из исходников (v2, Go)
Требования: Go 1.27+

```powershell
git clone https://github.com/asmadeusx/tender-compare.git
cd tender-compare
go build -ldflags "-s -w" -o tender-compare.exe .
.\tender-compare.exe
```

## Установка из исходников (v1, Node.js — запасной вариант)
Требования: Node.js 22+, npm.

```powershell
git clone https://github.com/asmadeusx/tender-compare.git
cd tender-compare
npm install
node server.js
```

Порт: 8787. Адрес и порт меняются через переменные окружения SVOD_HOST и SVOD_PORT.

## Переменные окружения

Переменная          По умолчанию    Описание
SVOD_HOST           127.0.0.1       Адрес сервера
SVOD_PORT           8787            Порт
SVOD_DB             tender.sqlite   Путь к БД
SVOD_NOGUI          (пусто)         1 = консольный режим без GUI

## API эндпоинты

```
GET         /api/health         Статус сервера и версия схемы
GET         /api/state          Текущее состояние тендера
PUT         /api/state          Сохранить состояние
GET         /api/products       Список товаров каталога
POST        /api/products       Добавить товар
PUT         /api/products/:id   Обновить товар
DELETE      /api/products/:id   Удалить товар
POST        /api/backup         Поток полного снимка БД (.sqlite: состояние + каталог + группы)
POST        /api/reset          Сброс (флаги state, catalog, factory)
GET         /api/export/sqlite  Legacy-алиас /api/backup
GET         /api/export/json    Legacy-экспорт состояния в .json
POST        /api/import/sqlite  Импорт полного файла (восстановление)
POST        /api/import/json    Импорт legacy .json
```
Серверных снимков, ротации и списка бэкапов нет (удалено в v1.1).

## Бэкапы и восстановление
### Бэкап
Кнопка «💾 Бэкап» скачивает tender-<YYYYMMDDHHMMSS>.sqlite — полный снимок БД
(VACUUM INTO во временный файл, отдача, удаление). Храните файл где удобно:
рядом с приложением, на сетевой шаре, в облаке. Сервер ничего не хранит и не ротирует.

### Восстановление
«Импорт файла…» → выбрать скачанный .sqlite (или legacy .json).
Импорт восстанавливает и состояние тендера, и каталог товаров.
Перед сбросом бэкап-файл скачивается автоматически — страховка без лишних галок.

### CLI (опционально)
Для ночных операций вне UI остаются scripts/backup.mjs, scripts/replicate.mjs,
scripts/restore.mjs. Это power-tools, не часть пользовательского сценария.

## Отчёты

- **HTML:** «📄 Скачать .html» — самодостаточный файл с инлайн-стилями.
- **PDF:** «📄 PDF» — нативная генерация на клиенте (pdfmake из `vendor/pdfmake/`, загружается лениво при первом клике). Кириллица — Roboto из vfs_fonts; landscape при >4 контрагентах; нумерация страниц; warn о частичных позициях; строки подписей.
- **Печать браузера** (Ctrl+P → «Сохранить как PDF») остаётся запасным путём из HTML-отчёта.

## Тесты
Для v1
```
npm test
```

Для v2
```
go test ./...
```

- 147 тестов покрывают:
- Серверные эндпоинты (state, products, groups, backup-файл, reset, export/import)
- Контракт бэкапа: валидный SQLite-снимок; round-trip state+catalog; удалённые эндпоинты = 404
- Контракт PDF: buildPdfDoc (секции, кириллица Roboto, partial-warn, landscape, пустое состояние)
- Логику расчётов (итоги, сравнение, группировка, mixed basket)
- UI-компоненты (модалки, тосты, форматирование)
- Миграции БД и схему
- Лаунчер (ASCII в start.cmd, BOM в _launch.ps1)
- Приватность (.gitignore для tools/, backups/, db/, releases/)

### Горячие клавиши

```
Клавиша                     Действие
Ctrl+Z                      Отмена
Ctrl+Y / Ctrl+Shift+Z       Повтор
Ctrl+K                      Фокус на поиск
Ctrl+S                      Принудительное сохранение
Escape                      Закрыть модалку / drawer
```

## Архитектурные решения
- SQLite как единственное хранилище — никаких внешних БД
- Миграции в db/schema.sql — идемпотентные, применяются при старте сервера
- State management — StateManager с undo/redo, валидация на каждом setState
- Автосейв — debounce 600 мс, фолбэк в localStorage при недоступности сервера
- Модалки — единая openModal(title, body, onOk); вложенные модалки через setTimeout,
- т.к. modal-ok вызывает closeModal() после колбэка
- Рендер сайдбара — через renderSide() в contractors.js; все кнопки в шаблоне,
- append-only вставки не используются
- Бэкап — один эндпоинт GET /api/backup, поток полного снимка;无任何 серверной ротации
- Темы — CSS-переменные, переключение через data-theme на <html>

## Автор

Asmadeus, 2026