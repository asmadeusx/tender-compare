// Обучающий тур на демо-данных. 14 шагов, по завершении — чистый лист.
// driver.js подключён глобально (vendor/driver/driver.js).
// Безопасно работает в Node.js (для тестов): factory = null, startTour() вернёт null.

const factory = typeof window !== 'undefined'
  ? (window.driver?.driver || window.driver)
  : null;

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
      description: 'Лидер по итогу, экономия относительно худшего предложения, смешанная корзина (лучшая цена каждой позиции у любого поставщика — сколько стоит собрать всё «из-под палки» и сколькими заказами), и число активных позиций.',
      side: 'bottom', align: 'start' } },
    { element: '#table-root .grid thead tr:first-child', popover: {
      title: 'Структура таблицы',
      description: 'Слева — позиция, затем блоки поставщиков, справа — расхождение цен. Шапка и левая колонка закреплены при прокрутке.',
      side: 'bottom', align: 'middle' } },
    { element: '#table-root tr.row', popover: {
      title: 'Строка позиции',
      description: 'Точка слева — перетащить позицию внутри секции. Чекбокс — выделить для массовых действий. Название, количество и единица редактируются прямо в таблице. Серая строка — qty=0, не участвует в расчёте.',
      side: 'right', align: 'start' } },
    { element: '#table-root tr.row td.ctr-c', popover: {
      title: 'Предложения поставщиков',
      description: 'На четыре колонки: товар, артикул, цена и сумма (qty × цена). Зелёная сумма — лучшее предложение строки. «нет предложения» — у этого поставщика позиции нет; это не ноль, а отсутствие.',
      side: 'bottom', align: 'start' } },
    { element: '#table-root .spread', popover: {
      title: 'Расхождение цены',
      description: 'Δ между лучшей и худшей ценой строки в процентах. Красный — расхождение больше 10%: стоит посмотреть, нет ли ошибки в артикуле.',
      side: 'bottom', align: 'end' } },
    { element: '#chips', popover: {
      title: 'Фильтры',
      description: '«С расхождением» — где цены сильно отличаются. «Без цены» — активные позиции с пустой ценой. «Частичные» — есть не у всех поставщиков. «Активные» — qty > 0.',
      side: 'bottom', align: 'start' } },
    { element: '#search', popover: {
      title: 'Поиск',
      description: 'Ищет по названию позиции и по товарам/артикулам всех поставщиков. Регистр не важен, кириллица работает. Горячая клавиша Ctrl+K.',
      side: 'bottom', align: 'start' } },
    { element: '#table-root .grid tfoot', popover: {
      title: 'Итоги',
      description: 'Итог с доставкой и без, сумма доставки и скидок, победы по позициям. Позиции-аналоги (группы) считаются по минимуму, поэтому итог группы может быть ниже суммы строк.',
      side: 'top', align: 'start' } },
    { element: '#table-root tr.row input[type=checkbox]', popover: {
      title: 'Массовые действия',
      description: 'Выделите несколько строк — появится панель: удалить выбранные или сгруппировать их как аналоги. Группировка: позиции с одним group_id считаются взаимозаменяемыми.',
      side: 'right', align: 'start' } },
    { element: '.top-actions [data-action=add-position]', popover: {
      title: 'Добавить позицию',
      description: 'Кнопка «+ Позиция» открывает карточку с секцией, названием, количеством и единицей. «+ Контрагент» добавляет нового поставщика с цветом.',
      side: 'bottom', align: 'end' } },
    { element: '#table-root tr.row', popover: {
      title: 'Карточка позиции',
      description: 'Клик по строке (мимо полей ввода) открывает карточку справа: там все поля позиции, предложения по каждому поставщику со ссылками, группа аналогов, кнопки «В каталог» и «Удалить».',
      side: 'right', align: 'start' } },
    { element: '[data-tour=helpers]', popover: {
      title: 'Вы готовы',
      description: 'Сейчас демо-данные исчезнут — перед вами пустой тендер. «🎓 Обучение» перезапускает тур, «📦 Демо» загружает пример ещё раз. Бэкап, экспорт и импорт — там же. Удачи с закупками!',
      side: 'right', align: 'end' } }
  ];
}

// onDone вызывается при любом завершении тура (кнопка/крестик/Esc).
export function startTour(onDone) {
  if (typeof factory !== 'function') { console.warn('[tour] driver.js не загружен'); return null; }
  const d = factory({
    showProgress: true,
    animate: true,
    opacity: 0.55,
    steps: tourSteps(),
    nextBtnText: 'Вперёд',
    prevBtnText: 'Назад',
    doneBtnText: 'Начать работу',
    onDestroyStarted: () => { onDone?.(); },
    onDestroyed: () => { onDone?.(); }
  });
  d.drive();
  return d;
}