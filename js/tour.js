// Обучающий тур на демо-данных: 14 шагов, по завершении — чистый лист.
// driver.js подключён глобально (vendor/driver/driver.js, IIFE-сборка).
// Реальная IIFE-сборка кладёт фабрику в window.driver.js; альтернативные
// сборки — в window.driver.jsDriver / window.driver.driver / сам window.driver.
// Модуль Node-safe: к window обращаемся только внутри вызовов.

export function resolveDriverFactory(win) {
  const g = win ? win.driver : undefined;
  if (!g) return null;
  if (typeof g === 'function') return g;
  const cand = g.js || g.jsDriver || g.driver;
  return typeof cand === 'function' ? cand : null;
}

export function resolveInitialState({ saved, tourDone }) {
  // saved — состояние с сервера/localStorage (уже валидировано снаружи или null)
  if (saved) return saved;
  return tourDone ? 'empty' : 'demo';
}

export function tourSteps() {
  return [
    { element: '.top', popover: {
      title: 'Добро пожаловать в Свод тендеров',
      description: 'Это инструмент сравнения цен по позициям тендера между поставщиками. Сейчас перед вами демонстрационные данные — после обучения они исчезнут, и вы начнёте с чистого листа. Кнопки: «Вперёд», «Назад», крестик — закрыть.',
      side: 'bottom', align: 'start' } },
    { element: '[data-tour=contractors]', popover: {
      title: 'Контрагенты',
      description: 'Список поставщиков с итоговой суммой и числом побед по позициям. Цвет — фирменный цвет магазина, используется по всему интерфейсу. Крестик удаляет контрагента (откатывается Ctrl+Z).',
      side: 'right', align: 'start' } },
    { element: '#cards', popover: {
      title: 'Карточки итогов',
      description: 'Лидер по итогу, экономия относительно худшего предложения, смешанная корзина (лучшая цена каждой позиции у любого поставщика — сколько стоит собрать всё и сколькими заказами), и число активных позиций.',
      side: 'bottom', align: 'start' } },
    { element: '.grid thead', popover: {
      title: 'Шапка таблицы',
      description: 'Слева — позиция и количество; далее по колонке на каждого контрагента в его фирменном цвете. Итог колонки — сумма корзины этого поставщика с доставкой и скидками.',
      side: 'bottom', align: 'start' } },
    { element: '.grid tbody tr', popover: {
      title: 'Строка позиции',
      description: 'Название, количество и единица измерения редактируются прямо в строке. Перетаскивание за grip меняет порядок; Ctrl+Z откатывает любое изменение.',
      side: 'bottom', align: 'start' } },
    { element: '[data-tour=offers]', popover: {
      title: 'Предложения поставщиков',
      description: 'В ячейке: название товара, артикул, ссылка на магазин и цена. Минимальная цена подсвечивается зелёным; нулевая цена у активной позиции — красная рамка «цена не указана».',
      side: 'left', align: 'start' } },
    { element: '[data-tour=spread]', popover: {
      title: 'Расхождение цен',
      description: 'Δ показывает разброс между минимальной и максимальной ценой позиции в процентах — сразу видно, где поставщики расходятся сильнее всего.',
      side: 'left', align: 'start' } },
    { element: '#chips', popover: {
      title: 'Поиск и фильтры',
      description: 'Ctrl+K — поиск по названию позиции и артикулу предложения. Чипы фильтруют: все, активные, частичные, без цены, с расхождением. Сохранённые виды запоминают комбинацию фильтров.',
      side: 'bottom', align: 'start' } },
    { element: '#bulk-bar', popover: {
      title: 'Массовые действия',
      description: 'Выделите строки чекбоксами — появится панель: удалить, изменить количество, связать в группу аналогов. Группа аналогов считается по лучшей цене внутри группы, а не по сумме строк.',
      side: 'bottom', align: 'start' } },
    { element: '.top-actions', popover: {
      title: 'Действия шапки',
      description: '«+Позиция» и «+Контрагент» открывают карточки добавления; «Отчёт» собирает стилизованный HTML-документ тендера для печати и сохранения в PDF.',
      side: 'bottom', align: 'end' } },
    { element: '#drawer-root', popover: {
      title: 'Карточка позиции',
      description: 'Клик по строке мимо полей ввода открывает карточку справа: все поля позиции, предложения по каждому поставщику со ссылками, группа аналогов, кнопки «В каталог» и «Удалить».',
      side: 'right', align: 'start' } },
    { element: '.foot .hotkeys', popover: {
      title: 'Горячие клавиши',
      description: 'Ctrl+Z / Ctrl+Y — отмена и повтор, Ctrl+K — поиск, Ctrl+S — принудительное сохранение. Автосохранение в SQLite работает само, локальный фолбэк — localStorage.',
      side: 'top', align: 'end' } },
    { element: '[data-tour=helpers]', popover: {
      title: 'Демо и обучение',
      description: '«📦 Демо» загружает пример ещё раз, «🎓 Обучение» перезапускает этот тур. Бэкап, экспорт и импорт — в том же блоке сайдбара.',
      side: 'right', align: 'end' } },
    { element: '.side', popover: {
      title: 'Вы готовы',
      description: 'Сейчас демо-данные исчезнут — перед вами пустой тендер. «🎓 Обучение» перезапустит тур, «📦 Демо» вернёт пример. Удачи с закупками!',
      side: 'right', align: 'end' } }
  ];
}

// onDone вызывается при любом завершении тура (кнопка/крестик/Esc).
export function startTour(onDone) {
  const win = typeof window !== 'undefined' ? window : null;
  const factory = resolveDriverFactory(win);
  if (!factory) {
    console.warn('[tour] driver.js не загружен или фабрика не найдена; ключи window.driver:',
      win && win.driver ? Object.keys(win.driver) : []);
    return null;
  }
  const d = factory({
    showProgress: true,
    progressText: '{{current}} / {{total}}',
    animate: true,
    smoothScroll: true,
    overlayOpacity: 0.55,
    stagePadding: 6,
    stageRadius: 10,
    allowClose: true,
    showButtons: ['next', 'previous', 'close'],
    nextBtnText: 'Вперёд',
    prevBtnText: 'Назад',
    doneBtnText: 'Завершить',
    steps: tourSteps(),
    onDestroyed: () => { if (typeof onDone === 'function') onDone(); }
  });
  d.drive();
  return d;
}