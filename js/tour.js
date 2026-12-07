// Обучающий тур на демо-данных: 14 шагов, по завершении — чистый лист.
// Фабрика driver.js: window.driver.js / .jsDriver / .driver / вложенный namespace,
// иначе — динамический импорт assets/driver/driver.module.js.
// Наблюдатель (poll 150ms) судит о жизни тура по ВИДИМОМУ оверлею/popover'у,
// с защитным окном 1 с после drive() (popover может отрисоваться с задержкой).
// Любое завершение → onDone({ finished }) ровно один раз.
// Модуль Node-safe: window/document/import трогаются только внутри вызовов.

function pickFactory(ns) {
  if (typeof ns === 'function') return ns;
  if (!ns || typeof ns !== 'object') return null;
  for (const k of ['js', 'jsDriver', 'driver', 'default']) {
    if (typeof ns[k] === 'function') return ns[k];
  }
  for (const v of Object.values(ns)) if (typeof v === 'function') return v;
  for (const k of ['js', 'jsDriver', 'driver', 'default']) {
    const nested = pickFactory(ns[k]);
    if (nested) return nested;
  }
  return null;
}

export function resolveDriverFactory(win) {
  return pickFactory(win ? win.driver : undefined);
}

let modulePromise = null;
function loadDriverModule() {
  if (!modulePromise) modulePromise = import('../assets/driver/driver.module.js');
  return modulePromise;
}

export function resolveInitialState({ saved, tourDone }) {
  if (saved) return saved;
  return tourDone ? 'empty' : 'demo';
}

export function tourSteps() {
  return [
    { element: '.top', popover: {
      title: 'Добро пожаловать в Свод тендеров',
      description: 'Это инструмент сравнения цен по позициям тендера между поставщиками. Сейчас перед вами демонстрационные данные — после обучения они исчезнут, и вы начнёте с чистого листа. Кнопки: «Вперёд», «Назад», крестик — закрыть.',
      side: 'bottom', align: 'start' } },
    { element: '[data-tour=contractors]', fallbacks: ['#side-nav', '.side'], popover: {
      title: 'Контрагенты',
      description: 'Список поставщиков с итоговой суммой и числом побед по позициям. Цвет — фирменный цвет магазина, используется по всему интерфейсу. Крестик удаляет контрагента (откатывается Ctrl+Z).',
      side: 'right', align: 'start' } },
    { element: '#cards', popover: {
      title: 'Карточки итогов',
      description: 'Лидер по итогу, экономия относительно худшего предложения, смешанная корзина (лучшая цена каждой позиции у любого поставщика — сколько стоит собрать всё и сколькими заказами), и число активных позиций.',
      side: 'bottom', align: 'start' } },
    { element: '.grid thead', fallbacks: ['.grid'], popover: {
      title: 'Шапка таблицы',
      description: 'Слева — позиция и количество; далее по колонке на каждого контрагента в его фирменном цвете. Итог колонки — сумма корзины этого поставщика с доставкой и скидками.',
      side: 'bottom', align: 'start' } },
    { element: '.grid tr.row:first-of-type td.pos', fallbacks: ['.grid tr.row:first-of-type', '.grid tr.row'], popover: {
      title: 'Строка позиции',
      description: 'Название, количество и единица измерения редактируются прямо в строке. Перетаскивание за grip меняет порядок; Ctrl+Z откатывает любое изменение.',
      side: 'bottom', align: 'start' } },
    { element: '.grid tr.row:first-of-type td.pos + td', fallbacks: ['.grid tr.row:first-of-type td:nth-child(4)', '.grid tr.row td.pos + td'], popover: {
      title: 'Предложения поставщиков',
      description: 'Подсвечена ячейка товара первого поставщика (DNS-SHOP): название и ссылка на магазин; правее в соседних колонках — артикул, цена и сумма. Минимальная цена подсвечивается зелёным; нулевая цена у активной позиции — красная рамка «цена не указана».',
      side: 'bottom', align: 'start' } },
    { element: '.grid tr.row:first-of-type td:last-child', fallbacks: ['.grid tr.row td:last-child', '.grid tr.row:first-of-type'], popover: {
      title: 'Расхождение цен',
      description: 'Подсвечена крайняя правая ячейка строки: Δ показывает разброс между минимальной и максимальной ценой позиции в процентах — сразу видно, где поставщики расходятся сильнее всего.',
      side: 'left', align: 'end' } },
    { element: '#chips', popover: {
      title: 'Поиск и фильтры',
      description: 'Ctrl+K — поиск по названию позиции и артикулу предложения. Чипы фильтруют: все, активные, частичные, без цены, с расхождением. Сохранённые виды запоминают комбинацию фильтров.',
      side: 'bottom', align: 'start' } },
    { element: '.grid tr.row:first-of-type input[type="checkbox"]', fallbacks: ['.grid input[type="checkbox"]', '.grid tr.row:first-of-type td.pos'], popover: {
      title: 'Массовые действия',
      description: 'Подсвечен чекбокс строки. Отметьте несколько строк — появится панель массовых действий: удалить, изменить количество, связать в группу аналогов. Группа аналогов считается по лучшей цене внутри группы, а не по сумме строк.',
      side: 'right', align: 'start' } },
    { element: '.top-actions', fallbacks: ['#top-actions', '.top'], popover: {
      title: 'Действия шапки',
      description: '«+Позиция» и «+Контрагент» открывают карточки добавления; «Отчёт» собирает стилизованный HTML-документ тендера для печати и сохранения в PDF.',
      side: 'bottom', align: 'end' } },
    { element: '.grid tr.row:nth-of-type(2) td.pos', fallbacks: ['.grid tr.row:first-of-type td.pos', '.grid tr.row'], popover: {
      title: 'Карточка позиции',
      description: 'Подсвечена строка: клик по ней мимо полей ввода открывает карточку справа — все поля позиции, предложения по каждому поставщику со ссылками, группа аналогов, кнопки «В каталог» и «Удалить».',
      side: 'right', align: 'start' } },
    { element: '.foot .hotkeys', fallbacks: ['.foot'], popover: {
      title: 'Горячие клавиши',
      description: 'Ctrl+Z / Ctrl+Y — отмена и повтор, Ctrl+K — поиск, Ctrl+S — принудительное сохранение. Автосохранение в SQLite работает само, локальный фолбэк — localStorage.',
      side: 'top', align: 'end' } },
    { element: '[data-tour=helpers]', fallbacks: ['#side-nav', '.side'], popover: {
      title: 'Демо и обучение',
      description: '«📦 Демо» загружает пример ещё раз, «🎓 Обучение» перезапускает этот тур. Бэкап, экспорт и импорт — в том же блоке сайдбара.',
      side: 'right', align: 'end' } },
    { element: '.side', popover: {
      title: 'Вы готовы',
      description: 'Сейчас демо-данные исчезнут — перед вами пустой тендер. «🎓 Обучение» перезапустит тур, «📦 Демо» вернёт пример. Удачи с закупками!',
      side: 'right', align: 'end' } }
  ];
}

function isVisible(el) {
  if (!el || typeof el.getClientRects !== 'function') return false;
  if (!el.getClientRects().length) return false;
  const s = getComputedStyle(el);
  return s.display !== 'none' && s.visibility !== 'hidden';
}

function resolveVisibleSteps() {
  return tourSteps().map((st) => {
    const cands = [st.element, ...(st.fallbacks || [])];
    for (const sel of cands) {
      const node = document.querySelector(sel);
      if (isVisible(node)) return { ...st, element: sel };
    }
    return { ...st };
  });
}

// onDone({ finished }) — ровно один раз при ЛЮБОМ завершении.
// finished = true, если дошли до последнего шага и не прерывались.
export function startTour(onDone) {
  const win = typeof window !== 'undefined' ? window : null;
  let instance = null;
  let timer = null;
  let onKey = null;
  let done = false;
  let aborted = false;
  let lastSeen = -1;
  let deadStreak = 0;
  let startedAt = 0;
  let stepCount = 0;

  const stop = () => { if (timer) { clearInterval(timer); timer = null; } };

  const finish = () => {
    if (done) return;
    done = true;
    stop();
    if (onKey) { document.removeEventListener('keydown', onKey, true); onKey = null; }
    if (!aborted && lastSeen === -1) {
      console.warn('[tour] тур не отрисовался: оверлей driver.js так и не появился');
    }
    setTimeout(() => {
      try {
        const left = document.querySelector('.driver-overlay, .driver-popover');
        if (isVisible(left)) instance?.destroy();
      } catch {}
    }, 120);
    const finished = !aborted && lastSeen === stepCount - 1;
    if (typeof onDone === 'function') onDone({ finished });
  };

  const doAbort = () => {
    aborted = true;
    try { instance?.destroy(); } catch {}
    finish();
  };

  // Тур жив, пока виден оверлей ИЛИ popover (оверлей переживает смену шагов).
  const tourAlive = () =>
    isVisible(document.querySelector('.driver-overlay')) ||
    isVisible(document.querySelector('.driver-popover'));

  const poll = () => {
    if (done) { stop(); return; }
    // защитное окно: drive() ещё мог не отрисовать оверлей/popover
    if (Date.now() - startedAt < 1000) return;
    if (tourAlive()) {
      deadStreak = 0;
      const pop = document.querySelector('.driver-popover');
      if (isVisible(pop)) {
        const pt = pop.querySelector('.driver-popover-progress-text');
        const m = pt && pt.textContent ? pt.textContent.match(/(\d+)\s*\/\s*(\d+)/) : null;
        if (m) lastSeen = Math.max(lastSeen, Number(m[1]) - 1);
        if (!pop.querySelector('[data-tour-abort]')) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'driver-popover-navigation-btn';
          btn.dataset.tourAbort = '1';
          btn.textContent = 'Прервать обучение';
          btn.addEventListener('click', (e) => { e.stopPropagation(); doAbort(); });
          const nav = pop.querySelector('.driver-popover-navigation-buttons');
          if (nav) nav.prepend(btn); else pop.append(btn);
        }
        const close = pop.querySelector('.driver-popover-close-btn');
        if (close && !close.dataset.tourHook) {
          close.dataset.tourHook = '1';
          close.addEventListener('click', () => { aborted = true; }, true);
        }
      }
    } else {
      deadStreak += 1;
      if (deadStreak >= 3) finish(); // оверлей и popover исчезли — тур окончен
    }
  };

  const handle = {
    destroy() { aborted = true; try { instance?.destroy(); } catch {} finish(); },
    get instance() { return instance; }
  };

  const boot = (factory) => {
    if (done) return;
    if (typeof factory !== 'function') {
      console.warn('[tour] фабрика driver.js не найдена ни в window.driver, ни в ESM-сборке');
      return;
    }
    const steps = resolveVisibleSteps();
    stepCount = steps.length;
    console.log('[svod] tour boot, шагов:', steps.length);
    onKey = (e) => { if (e.key === 'Escape' && !done) aborted = true; };
    document.addEventListener('keydown', onKey, true);
    instance = factory({
      showProgress: true,
      progressText: '{{current}} / {{total}}',
      animate: true,
      smoothScroll: true,
      overlayColor: '#04070c',
      overlayOpacity: 0.82,
      stagePadding: 8,
      stageRadius: 10,
      allowClose: true,
      showButtons: ['next', 'previous', 'close'],
      nextBtnText: 'Вперёд',
      prevBtnText: 'Назад',
      doneBtnText: 'Завершить',
      steps,
      onDestroyed: finish
    });
    startedAt = Date.now();
    timer = setInterval(poll, 150);
    instance.drive();
  };

  const direct = resolveDriverFactory(win);
  if (direct) { boot(direct); return handle; }
  loadDriverModule()
    .then((m) => boot(pickFactory(m)))
    .catch((e) => console.warn('[tour] ESM-сборка driver.js недоступна:', e && e.message));
  return handle;
}
