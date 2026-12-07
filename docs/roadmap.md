# Roadmap

## v1.0 «Свод тендеров» — закрыта (релиз 143 теста)
- ~~Фаза 1 «Движок»: схема v5, каталог, аналоги, Online-Trade, транспорт, бэкапы~~
- ~~Фаза 2 «Интерфейс»: layout, таблица, undo/redo, поиск/фильтры/виды, правки, drag,
  группы, итоги, каталог, бэкап в UI, сброс со scope'ами, HTML-отчёт, README~~
- ~~Релиз v1.0: build-release.ps1 → releases/*.zip + *.7z~~

## Трек A — v1.1 «Упрощение бэкапов» — ЗАКРЫТ (142 теста)
Принцип: бэкап = один скачанный файл полной БД. Восстановление = импорт этого файла.
- ~~A1. Удалены POST /api/backup, GET /api/backups, ротация KEEP и UI-обвязка
      (кнопка серверного снимка, строка «Последний бэкап», append-only блоки)~~
- ~~A2. GET /api/backup = алиас export/sqlite: VACUUM INTO во временный файл, поток, удаление.
      В файле состояние + каталог + группы; импорт полного файла восстанавливает обе сущности~~
- ~~A3. UI: одна кнопка «💾 Бэкап» → tender-<stamp>.sqlite; кнопки «Экспорт .json» и
      «Скачать .sqlite» убраны; импорт .json оставлен для старых файлов~~
- ~~A4. Сброс: перед выполнением автоматически скачивается бэкап-файл; галка убрана;
      в модалке подтверждения строка «Перед сбросом будет скачан бэкап-файл»~~
- ~~A5. tests/backup-api.test.mjs переписан: валидный SQLite-снимок; round-trip
      state+catalog; POST /api/backup и GET /api/backups = 404~~
- ~~A6. README/roadmap обновлены, тег v1.1, архивы~~
- Попутно удалена мина в bind(): строка `if (typeof window.__ensureResetButton ...)`,
  разрывавшая else-if цепочку модалок.
- CLI scripts/backup.mjs, replicate.mjs, restore.mjs оставлены как опциональные
  power-tools (ночной бэкап/репликация); UI их не использует.

## Трек B — v1.2 «Настоящий PDF» — ЗАКРЫТ (147 тестов)
- ~~B1. vendor/pdfmake/ (pdfmake.min.js + vfs_fonts.js, линия 0.2 через npm pack + tar)~~
- ~~B2. js/pdf-report.js: buildPdfDoc(state) → docDefinition (зеркало buildReportHTML);
      ensurePdfMake() — ленивая загрузка вендора; downloadReportPDF~~
- ~~B3. Кнопка «📄 PDF» в toolbar + ветка report-pdf в bind()~~
- ~~B4. tests/pdf-report.test.mjs: 5 тестов (структура, partial-warn, Roboto/стили/нумерация,
      landscape, пустое состояние)~~
- ~~B5. Чек-лист, README (GPL-3.0-only + раздел «Отчёты»), roadmap, тег v1.2, архивы~~
- Окружение: fnm default 22 + профиль оболочки + .node-version; старый системный Node
  заменён на 22 MSI (иначе Explorer-запуск start.cmd брал бы его).

## Трек C — v2 «Go, один exe» — план (~12-16 ч, параллельно)
Принцип: сервер на Go (modernc.org/sqlite, pure Go без CGO), фронтенд v1.2 как есть в embed.FS;
БД рядом с exe; лаунчер не нужен — exe сам открывает браузер.
- C0. Каркас: go.mod, main.go, embed web/, GET /api/health, автозапуск браузера,
      go build -ldflags "-s -w"; CI: go vet + go build + node-тесты клиента.
- C1. Слой БД: миграции schema.sql (embed), WAL, схема v5.
- C2. API паритет с v1.1: state GET/PUT, products CRUD, groups, GET /api/backup (поток),
      import sqlite/json, reset. Никаких серверных папок снимков.
- C3. Фронтенд v1.2 без правок → прогнать сценарии UI против Go-сервера.
- C4. Go httptest-тесты (паритет-набор); node-тесты клиентской логики остаются.
- C5. build-go.ps1 → releases/tender-compare-v2.0-win-x64.zip (один exe + README);
      кросс-сборка linux/darwin опционально.
- C6. Приёмка на exe без Node: тур, демо, сброс, бэкап-файл, импорт, HTML, PDF, темы, drag.
- C7. Тег v2.0; v1 — запасной вариант до подтверждения паритета.
- C8. Окно управления (полировка v2):
  - База (ноль зависимостей): консоль-панель — заголовок «Свод тендеров запущен»,
    адрес и путь БД, хоткеи [B] открыть браузер, [Q] graceful stop; окно сворачивается;
    при двойном клике из Explorer это «лицо» приложения.
  - Стретч: tray-иконка (pure-Go systray, build-tag windows) с меню
    «Открыть страницу» / «Завершить работу»; на linux/darwin — фолбэк консоль-панели.
  - Отклонено: WebView/WinForms (CGO), HTA/PowerShell-компаньон (вне exe).
  - Опция: увести логи в файл через SVOD_LOG, чтобы панель не смешивалась с потоком запросов.

## Договорённости
- Бэкап = скачанный файл полной БД; серверных снимков/ротации/списков нет; backups/ сервером не создаётся.
- Восстановление из UI = «Импорт файла…»; CLI-restore остаётся опциональным power-tool.
- PDF = клиентский pdfmake (офлайн, кириллица); HTML-отчёт остаётся; печать браузера — запасной путь.
- Фронтенд общий для v1 и v2; итоги считает клиент.
- Кнопки сайдбара — в renderSide(); модалки — openModal(title, body, onOk), вложенные через setTimeout.
- Постоянного импортёра xlsx/CSV нет; несколько тендеров и история цен — отклонены.
- PowerShell 7 не требуем: 5.1, pwsh подхватывается при наличии.
- Node 22 закреплён: fnm default + профиль + .node-version; системный Node тоже 22 (MSI), чтобы не-профильные процессы не брали древний.