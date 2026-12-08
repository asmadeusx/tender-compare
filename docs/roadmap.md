# Roadmap

## v1.0 «Свод тендеров» — закрыта (релиз 143 теста)
- ~~Фаза 1 «Движок»: схема v5, каталог, аналоги, Online-Trade, транспорт, бэкапы~~
- ~~Фаза 2 «Интерфейс»: layout, таблица, undo/redo, поиск/фильтры/виды, правки, drag, группы, итоги, каталог, бэкап в UI, сброс со scope'ами, HTML-отчёт, README~~
- ~~Релиз v1.0: build-release.ps1 → releases/*.zip + *.7z~~

## Трек A — v1.1 «Упрощение бэкапов» — ЗАКРЫТ (142 теста)
Принцип: бэкап = один скачанный файл полной БД. Восстановление = импорт этого файла.
- ~~A1. Удалены POST /api/backup, GET /api/backups, ротация KEEP и UI-обвязка (кнопка серверного снимка, строка «Последний бэкап», append-only блоки)~~
- ~~A2. GET /api/backup = алиас export/sqlite: VACUUM INTO во временный файл, поток, удаление. В файле состояние + каталог + группы; импорт полного файла восстанавливает обе сущности~~
- ~~A3. UI: одна кнопка «💾 Бэкап» → tender-<stamp>.sqlite; кнопки «Экспорт .json» и «Скачать .sqlite» убраны; импорт .json оставлен для старых файлов~~
- ~~A4. Сброс: перед выполнением автоматически скачивается бэкап-файл; галка убрана; в модалке подтверждения строка «Перед сбросом будет скачан бэкап-файл»~~
- ~~A5. tests/backup-api.test.mjs переписан: валидный SQLite-снимок; round-trip state+catalog; POST /api/backup и GET /api/backups = 404~~
- ~~A6. README/roadmap обновлены, тег v1.1, архивы~~
- ~~Попутно удалена мина в bind(): строка `if (typeof window.__ensureResetButton ...)`, разрывавшая else-if цепочку модалок.~~
- ~~CLI scripts/backup.mjs, replicate.mjs, restore.mjs оставлены как опциональные power-tools (ночной бэкап/репликация); UI их не использует.~~

## Трек B — v1.2 «Настоящий PDF» — ЗАКРЫТ (147 тестов)
- ~~B1. vendor/pdfmake/ (pdfmake.min.js + vfs_fonts.js, линия 0.2 через npm pack + tar)~~
- ~~B2. js/pdf-report.js: buildPdfDoc(state) → docDefinition (зеркало buildReportHTML); ensurePdfMake() — ленивая загрузка вендора; downloadReportPDF~~
- ~~B3. Кнопка «📄 PDF» в toolbar + ветка report-pdf в bind()~~
- ~~B4. tests/pdf-report.test.mjs: 5 тестов (структура, partial-warn, Roboto/стили/нумерация, landscape, пустое состояние)~~
- ~~B5. Чек-лист, README (GPL-3.0-only + раздел «Отчёты»), roadmap, тег v1.2, архивы~~
- ~~Окружение: fnm default 22 + профиль оболочки + .node-version; старый системный Node заменён на 22 MSI (иначе Explorer-запуск start.cmd брал бы его).~~

## Трек C — v2 «Go, один exe» — в процессе

### Закрыто
- ~~C0. Каркас: go.mod, main.go, embed web/, GET /api/health, автозапуск браузера~~
- ~~C1. Слой БД: миграции schema.sql (embed), WAL, схема v5; эндпоинты state/products/group~~
- ~~C2. API паритет с v1.2: backup (VACUUM INTO → поток), import sqlite/json, reset, export/json~~
- ~~C3. Фронтенд v1.2 без правок → прогнать сценарии UI против Go-сервера (чек-лист зелёный)~~
- ~~C6. Консольная панель управления: ASCII-рамка, [B] браузер, [Q] выход, graceful shutdown~~

### Осталось
- **C4. Go-тесты паритета** — ЗАКРЫТ:
  - ~~httptest для всех эндпоинтов (state, products, groups, backup, import, reset)~~
  - ~~Регресс-тест на дедлок `listProducts`/`exportEnvelope` (непустая таблица + вложенный запрос)~~
  - ~~Сверка `validateState` с оригиналом js/state.js (только проверка массивов contractors/positions)~~
  - ~~Цель: 100% покрытие критических путей, чтобы рефакторинг не ломал паритет~~

- **C5. Релиз v2.0** — ЗАКРЫТ:
  - ~~`build-go.ps1`: сборка exe, упаковка в zip + 7z с README + LICENSE~~
  - ~~Обновить README: раздел «Установка из exe (v2)» в начало~~
  - ~~Коммит + тег v2.0 + публикация релиза на GitHub~~
  - ~~Node-версия остаётся запасным вариантом (server.js + package.json не удаляем)~~
  - ~~Очистить .gitignore от Go-артефактов (sqlite, exe, snap)~~
  - ~~Очистить .gitignore от Go-артефактов (sqlite, exe, snap)~~
  - ~~Удалить tests/launcher.test.mjs (Node-лаунчеры удалены)~~

- **C6-стретч. Настоящее GUI-окно** (после v2.0, отдельным минорным релизом):
  - ~~**fyne** (pure-Go, кроссплатформенно) — окно с кнопками «Открыть браузер» / «Завершить», сворачивание в трей, иконка приложения. +1 МБ к exe.~~
  - ~~Шаг 1: тулчейн MinGW-w64 + спайк-окно собрано~~
  - ~~Шаг 2: `internal/gui` + интеграция в `main.go`; консольный fallback `SVOD_NOGUI=1`; CI: gcc + libgl1-mesa-dev + xorg-dev~~
  - ~~Шаг 4: иконка приложения `assets/icon.png` (📈, паритет с favicon), `SetIcon` — заголовок окна + панель задач~~
  - **Шаг 3: системный трей** (`SetSystemTrayMenu`): сворачивание в трей, выход из меню ← следующий
  - **Шаг 5: статус-строка** (URL, БД, версия схемы — сделано в шаге 2); автооткрытие браузера — опционально
  - **Шаг 6: упаковка релиза** `fyne package -icon` (иконка самого .exe в проводнике/«Пуске»), README, тег v2.1
  - **walk** (только Windows, CGO) — отклонено: fyne кроссплатформеннее.
  - **WebView2-обёртка** (wails.io) — отклонено: тянет runtime, сложнее сборка.
  - Отклонено: HTA/PowerShell-компаньон (вне exe), Electron (Node-зависимость).
  - Решение: fyne — сохраняет pure-Go, один exe, кроссплатформенность.

- **C7. Кросс-сборка Linux/macOS** (в последнюю очередь):
  - `GOOS=linux GOARCH=amd64 go build` → tender-compare-linux
  - `GOOS=darwin GOARCH=arm64 go build` → tender-compare-darwin
  - Упаковать в отдельные архивы с README для каждой платформы
  - Тестирование: минимальный smoke-тест (health endpoint + static) на каждой ОС
  - Документация: раздел в README «Installation on Linux/macOS»

## Договорённости
- Бэкап = скачанный файл полной БД; серверных снимков/ротации/списков нет; backups/ сервером не создаётся.
- Восстановление из UI = «Импорт файла…»; CLI-restore остаётся опциональным power-tool.
- PDF = клиентский pdfmake (офлайн, кириллица); HTML-отчёт остаётся; печать браузера — запасной путь.
- Фронтенд общий для v1 и v2; итоги считает клиент.
- Кнопки сайдбара — в renderSide(); модалки — openModal(title, body, onOk), вложенные через setTimeout.
- Постоянного импортёра xlsx/CSV нет; несколько тендеров и история цен — отклонены.
- PowerShell 7 не требуем: 5.1, pwsh подхватывается при наличии.
- Node 22 закреплён: fnm default + профиль + .node-version; системный Node тоже 22 (MSI), чтобы не-профильные процессы не брали древний.