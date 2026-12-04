// Оркестрация UI: состояние, автосейв, undo, поиск/фильтры/виды, группы,
// drawer, модалки, каталог (правка/удаление), импорт/экспорт/бэкап, drag, хоткеи, тур.
import { StateManager, createEmptyState, validateState, uid } from './state.js';
import { loadState, saveState, debounce } from './storage.js';
import { makeDemoState, isDemoState } from './demo-data.js';
import { totals, comparison, SECTIONS } from './calc.js';
import { renderSide, renderCards, esc, sideStructureKey, updateSide, updateCards } from './contractors.js';
import { renderTable, renderPartial } from './table.js';
import { openReport } from './report.js';
import { fmtMoney } from './ui-logic.js';
import { resolveInitialState, startTour } from './tour.js';

const $ = (s) => document.querySelector(s);
const LS_VIEWS = 'svod-views-v1';
const LS_PREFS = 'svod-prefs-v1';
const LS_TOUR = 'svod-tour-done';

let mgr, view = { query: '', filter: 'all', sort: 'ord' };
let selected = new Set(), views = [], catalog = [], drawerId = null, drawerMode = null, modalCb = null, dragId = null;
let drawerDirty = false;
let tourActive = false, tourOnDemo = false, tourWasEmpty = false;

const prefs = JSON.parse(localStorage.getItem(LS_PREFS) || '{}');
if (prefs.theme) document.documentElement.dataset.theme = prefs.theme;
if (prefs.density) document.documentElement.dataset.density = prefs.density;
views = JSON.parse(localStorage.getItem(LS_VIEWS) || '[]');
let collapsed = new Set(prefs.collapsed || []);

const persistPrefs = () => localStorage.setItem(LS_PREFS, JSON.stringify({
  theme: document.documentElement.dataset.theme,
  density: document.documentElement.dataset.density,
  collapsed: [...collapsed]
}));
const persistViews = () => localStorage.setItem(LS_VIEWS, JSON.stringify(views));

const queueSave = debounce(async () => {
  await saveState(mgr.getState());
  $('#status-line').textContent = 'сохранено ' + new Date().toLocaleTimeString('ru-RU');
}, 600);

function mutate(fn, label) {
  const next = structuredClone(mgr.getState());
  fn(next);
  mgr.setState(next, label);
}

function render() {
  const s = mgr.getState();
  const T = totals(s);
  const cmp = comparison(s);
  $('#tender-title').textContent = s.title || 'Свод тендеров';

  const side = $('#side-nav');
  const key = sideStructureKey(s, views);
  if (side.dataset.key !== key) {
    side.innerHTML = renderSide(s, T, views);
    side.dataset.key = key;
  } else {
    updateSide(side, s, T);
  }

  const cards = $('#cards');
  if (!cards.dataset.built) {
    cards.innerHTML = renderCards(s, T, cmp);
    cards.dataset.built = '1';
  } else if (!drawerDirty) {
    updateCards(cards, s, T, cmp);
  }

  $('#table-root').innerHTML = renderTable(s, view, selected, collapsed) + renderPartial(cmp, s);
  $('#bulk-bar').hidden = selected.size === 0;
  $('#bulk-count').textContent = selected.size;
  $('#btn-undo').disabled = !mgr.canUndo();
  $('#btn-redo').disabled = !mgr.canRedo();
  document.querySelectorAll('#chips .chip').forEach((ch) => ch.classList.toggle('on', ch.dataset.filter === view.filter));
}

function toast(msg, withUndo = false, warn = false) {
  const el = document.createElement('div');
  el.className = 'toast' + (warn ? ' warn' : '');
  el.innerHTML = `<span>${esc(msg)}</span>${withUndo ? '<button data-action="toast-undo">Отменить</button>' : ''}`;
  $('#toast-root').append(el);
  setTimeout(() => el.remove(), 6000);
}

function openModal(title, body, onOk) {
  modalCb = onOk;
  $('#modal-root').innerHTML = `<div class="scrim" data-action="modal-cancel"></div>
    <div class="modal"><h2>${esc(title)}</h2>${body}
    <div class="acts"><button data-action="modal-cancel">Отмена</button><button class="primary" data-action="modal-ok">Подтвердить</button></div></div>`;
  const f = $('#modal-root input, #modal-root select');
  if (f) f.focus();
}
const closeModal = () => { modalCb = null; $('#modal-root').innerHTML = ''; };

function renderDrawer() {
  const s = mgr.getState();
  if (drawerMode === 'catalog') {
    $('#drawer-root').innerHTML = `<div class="scrim" data-action="close-drawer"></div>
      <div class="drawer"><h2>Каталог товаров (${catalog.length})</h2>
      <input id="cat-q" placeholder="Поиск по названию/артикулу" style="width:100%;margin-bottom:10px">
      <div id="cat-list">${catList('')}</div>
      <div class="acts" style="margin-top:12px"><button data-action="close-drawer">Закрыть</button></div></div>`;
    $('#cat-q').addEventListener('input', (e) => { $('#cat-list').innerHTML = catList(e.target.value); });
    return;
  }
  const p = s.positions.find((x) => x.id === drawerId);
  if (!p) { closeDrawer(); return; }
  const groups = [...new Set(s.positions.map((x) => x.group_id).filter(Boolean))];
  $('#drawer-root').innerHTML = `<div class="scrim" data-action="close-drawer"></div>
    <div class="drawer"><h2>${esc(p.name)}</h2>
      <div class="fld"><label>Название</label><input data-edit="name" data-pos="${p.id}" value="${esc(p.name)}"></div>
      <div class="row2">
        <div class="fld"><label>Количество</label><input type="number" min="0" data-edit="qty" data-pos="${p.id}" value="${p.qty}"></div>
        <div class="fld"><label>Единица</label><input data-edit="unit" data-pos="${p.id}" value="${esc(p.unit)}"></div>
      </div>
      <div class="fld"><label>Примечание</label><input data-edit="note" data-pos="${p.id}" value="${esc(p.note || '')}"></div>
      <div class="fld"><label>Группа аналогов</label>
        <select data-group="${p.id}"><option value="">— без группы —</option>
        ${groups.map((g) => `<option value="${esc(g)}" ${p.group_id === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}
        <option value="__new">+ новая группа…</option></select></div>
      ${s.contractors.map((c) => {
    const o = p.offers?.[c.id];
    return `<div class="offer-block" style="--c:${c.color}"><b>${esc(c.name)}</b>
          ${o ? `<div class="fld" style="margin-top:8px"><label>Товар</label><input data-edit="offer-name" data-pos="${p.id}" data-cid="${c.id}" value="${esc(o.name)}"></div>
          <div class="row2"><div class="fld"><label>Артикул</label><input data-edit="art" data-pos="${p.id}" data-cid="${c.id}" value="${esc(o.art)}"></div>
          <div class="fld"><label>Цена</label><input type="number" min="0" data-edit="price" data-pos="${p.id}" data-cid="${c.id}" value="${o.price}"></div></div>
          <div class="fld"><label>Ссылка</label><input data-edit="url" data-pos="${p.id}" data-cid="${c.id}" value="${esc(o.url)}" placeholder="https://…"></div>`
        : `<div style="margin-top:6px"><span class="missing">нет предложения</span> <button data-action="add-offer" data-pos="${p.id}" data-cid="${c.id}">+ добавить</button></div>`}
        </div>`;
  }).join('')}
      <div class="acts" style="display:flex;gap:8px;justify-content:flex-end">
        <button data-action="to-catalog" data-pos="${p.id}">В каталог…</button>
        <button class="danger" data-action="del-position" data-id="${p.id}">Удалить</button>
        <button data-action="close-drawer">Закрыть</button>
      </div></div>`;
}

function closeDrawer() {
  const wasDirty = drawerDirty;
  drawerDirty = false;
  drawerId = null;
  drawerMode = null;
  $('#drawer-root').innerHTML = '';
  if (wasDirty) {
    const s = mgr.getState();
    updateCards($('#cards'), s, totals(s), comparison(s));
  }
}

function catList(q) {
  const s = q.toLowerCase();
  const list = catalog.filter((p) => !s || p.name.toLowerCase().includes(s) || (p.art || '').toLowerCase().includes(s));
  if (!list.length) return '<div style="color:var(--muted)">Каталог пуст. Добавляйте товары из карточки позиции.</div>';
  return list.map((p) => `<div class="offer-block" style="--c:var(--accent)">
    <div style="display:flex;gap:6px;align-items:center"><b style="flex:1">${esc(p.name)}</b>
      <button data-action="cat-edit" data-id="${p.id}" title="Править">✎</button>
      <button class="danger" data-action="cat-del" data-id="${p.id}" title="Удалить">✕</button></div>
    <span style="color:var(--muted)">${esc(p.art || '')}</span>
    ${Object.entries(p.offers || {}).map(([cid, o]) => `<div style="font-size:12px;color:var(--muted)">${esc(cid)}: ${fmtMoney(o.lastPrice)} · ${esc(o.lastSeen || '')}</div>`).join('')}
  </div>`).join('');
}

async function openCatalog() {
  const r = await fetch('/api/products');
  catalog = r.ok ? await r.json() : [];
  drawerMode = 'catalog'; drawerId = null; renderDrawer();
}

async function download(url, name) {
  const r = await fetch(url);
  if (!r.ok) { toast('Не удалось получить файл', false, true); return; }
  const b = await r.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Файл сохранён: ' + name);
}
const stamp = () => new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);

async function handleImport(file) {
  openModal('Импорт файла', `<p>Заменить текущее состояние данными из <b>${esc(file.name)}</b>? Текущее состояние будет перезаписано (можно отменить через Ctrl+Z).</p>`, async () => {
    let r;
    if (file.name.endsWith('.json')) {
      r = await fetch('/api/import/json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: await file.text() });
    } else {
      r = await fetch('/api/import/sqlite', { method: 'POST', headers: { 'Content-Type': 'application/x-sqlite3' }, body: await file.arrayBuffer() });
    }
    if (!r.ok) { toast('Импорт отклонён сервером', false, true); return; }
    const st = await (await fetch('/api/state')).json();
    if (st.state) mgr.setState(st.state, 'Импорт');
    toast('Импортировано: ' + file.name);
  });
}

function commitEdit(el) {
  const { pos, cid, edit } = el.dataset;
  const v = el.value;
  mutate((s) => {
    const p = s.positions.find((x) => x.id === pos);
    if (!p) return;
    if (edit === 'name') p.name = v;
    else if (edit === 'qty') p.qty = Math.max(0, parseFloat(v) || 0);
    else if (edit === 'unit') p.unit = v;
    else if (edit === 'note') p.note = v;
    else if (cid) {
      const o = p.offers[cid] || (p.offers[cid] = { name: '', art: '', url: '', price: 0 });
      if (edit === 'price') o.price = Math.max(0, parseFloat(v) || 0);
      else if (edit === 'art') o.art = v;
      else if (edit === 'offer-name') o.name = v;
      else if (edit === 'url') o.url = v;
    }
  }, 'Правка');
  drawerDirty = true;
}

// Прямая привязка кнопки тура: регистрируется РАНЬШЕ делегированной цепочки
// и не зависит от её состояния (цепочка могла быть повреждена вставками).
function bindTourDirect() {
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action="tour"]');
    if (!t) return;
    e.preventDefault();
    e.stopImmediatePropagation(); // цепочка этот клик уже не увидит → двойного запуска нет
    if ((mgr.getState().positions || []).length === 0) {
      openModal('Обучение на демо', `<p>Ваш тендер пуст. Обучение удобнее проходить на демонстрационных данных — они подгрузятся временно и исчезнут после тура.</p>`, () => {
        mgr.setState(makeDemoState(), 'Демо для обучения');
        runTour({ restoreEmpty: true });
      });
    } else {
      runTour({});
    }
  });
}

// --- тур ---
function runTour({ onDemo, restoreEmpty } = {}) {
  if (tourActive) return;
  console.log('[svod] runTour:', { onDemo: !!onDemo, restoreEmpty: !!restoreEmpty });
  tourActive = true;
  const mustCleanup = !!(onDemo || restoreEmpty);
  startTour(({ finished }) => {
    if (!tourActive) return;
    tourActive = false;
    localStorage.setItem(LS_TOUR, '1');
    if (mustCleanup) {
      const empty = createEmptyState();
      mgr.setState(empty, finished ? 'Завершение обучения' : 'Прерывание обучения');
      saveState(empty);
    }
    toast(finished
      ? 'Обучение завершено. Начните с чистого листа — или кнопка «📦 Демо» ещё раз.'
      : 'Обучение прервано. Вернуться к нему можно кнопкой «🎓 Обучение».');
  });
}

function loadDemo() {
  const demo = makeDemoState();
  mgr.setState(demo, 'Загрузка демо');
  toast('Демо-данные загружены. Ctrl+Z вернёт вас обратно.');
}

function bind() {
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) {
      const row = e.target.closest('tr.row');
      const drawer = e.target.closest('.drawer');
      if (drawer) return;
      if (row && !e.target.closest('input,button,select,.grip-dots')) {
        drawerId = row.dataset.id;
        drawerMode = 'row';
        renderDrawer();
      } else if (drawerMode === 'row' && drawerId) {
        closeDrawer();
      }
      return;
    }
    const a = t.dataset.action;
    if (a === 'undo') mgr.undo();
    else if (a === 'redo') mgr.redo();
    else if (a === 'toast-undo') { mgr.undo(); t.closest('.toast').remove(); }
    else if (a === 'chip') { view.filter = t.dataset.filter; render(); }
    else if (a === 'theme') { const d = document.documentElement; d.dataset.theme = d.dataset.theme === 'dark' ? 'light' : 'dark'; persistPrefs(); }
    else if (a === 'density') { const d = document.documentElement; d.dataset.density = d.dataset.density === 'compact' ? 'comfortable' : 'compact'; persistPrefs(); }
    else if (a === 'toggle-group') {
      const g = t.dataset.g;
      collapsed.has(g) ? collapsed.delete(g) : collapsed.add(g);
      persistPrefs(); render();
    }
    else if (a === 'start-tour') {
      const empty = (mgr.getState().positions || []).length === 0;
    } else if (a === 'tour') {
      if ((mgr.getState().positions || []).length === 0) {
        openModal('Обучение на демо', `<p>Ваш тендер пуст. Обучение удобнее проходить на демонстрационных данных — они подгрузятся временно и исчезнут после тура.</p>`, () => {
          mgr.setState(makeDemoState(), 'Демо для обучения');
          runTour({ restoreEmpty: true });
        });
      } else {
        runTour({});
      }
    }


    else if (a === 'load-demo') {
      openModal('Загрузить демо-данные?', '<p>Текущий тендер будет заменён примером (29 позиций, DNS-SHOP и CITILINK). Откатывается Ctrl+Z.</p>', loadDemo);
    }
    else if (a === 'bulk-group') openModal('Сгруппировать выбранные', `
      <div class="fld"><label>Идентификатор группы</label><input id="bg-id" value="grp-${Date.now().toString(36)}"></div>
      <p style="color:var(--muted);font-size:12px">Позиции с одинаковым id считаются аналогами; в итогах учитывается минимум. Скидки не группируются.</p>`, () => {
      const g = $('#bg-id').value.trim();
      if (!g) { toast('Укажите идентификатор группы', false, true); return false; }
      mutate((s) => { for (const p of s.positions) if (selected.has(p.id) && p.section !== 'discounts') p.group_id = g; }, 'Группировка');
      selected.clear(); toast('Выбранные позиции сгруппированы: ' + g);
    });
    else if (a === 'add-position') openModal('Новая позиция', `
      <div class="fld"><label>Секция</label><select id="np-sec">${SECTIONS.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
      <div class="fld"><label>Название</label><input id="np-name" placeholder="Например: Блок питания"></div>
      <div class="row2"><div class="fld"><label>Кол-во</label><input id="np-qty" type="number" min="0" value="1"></div>
      <div class="fld"><label>Единица</label><input id="np-unit" value="шт"></div></div>`, () => {
      const name = $('#np-name').value.trim();
      if (!name) { toast('Укажите название', false, true); return false; }
      const id = uid();
      mutate((s) => s.positions.push({ id, section: $('#np-sec').value, name, qty: Math.max(0, parseFloat($('#np-qty').value) || 0), unit: $('#np-unit').value || 'шт', note: '', delivery: false, ord: s.positions.length, offers: {} }), 'Новая позиция');
      drawerId = id; drawerMode = 'row'; drawerDirty = false; renderDrawer();
    });
    else if (a === 'add-contractor') openModal('Новый контрагент', `
      <div class="fld"><label>Название</label><input id="nc-name" placeholder="Например: ONLINE-TRADE"></div>
      <div class="row2"><div class="fld"><label>Цвет</label><input id="nc-color" type="color" value="#35d0ff"></div>
      <div class="fld"><label>Примечание</label><input id="nc-note" placeholder="сайт"></div></div>`, () => {
      const name = $('#nc-name').value.trim();
      if (!name) { toast('Укажите название', false, true); return false; }
      mutate((s) => s.contractors.push({ id: uid(), name, color: $('#nc-color').value, note: $('#nc-note').value, ord: s.contractors.length }), 'Новый контрагент');
    });
    else if (a === 'del-contractor') {
      const id = t.dataset.id;
      const c = mgr.getState().contractors.find((x) => x.id === id);
      openModal('Удалить контрагента?', `<p><b>${esc(c?.name)}</b> и все его предложения будут удалены из расчёта. Действие можно отменить.</p>`, () => {
        mutate((s) => { s.contractors = s.contractors.filter((x) => x.id !== id); for (const p of s.positions) delete p.offers[id]; }, 'Удаление контрагента');
        toast('Контрагент удалён', true);
      });
    }
    else if (a === 'add-offer') {
      mutate((s) => { const p = s.positions.find((x) => x.id === t.dataset.pos); if (p) p.offers[t.dataset.cid] = { name: '', art: '', url: '', price: 0 }; }, 'Новое предложение');
      drawerId = t.dataset.pos; drawerMode = 'row'; renderDrawer();
    }
    else if (a === 'del-position') {
      const id = t.dataset.id;
      mutate((s) => { s.positions = s.positions.filter((x) => x.id !== id); }, 'Удаление позиции');
      selected.delete(id); closeDrawer(); toast('Позиция удалена', true);
    }
    else if (a === 'bulk-delete') openModal('Удалить выбранные?', `<p>Будет удалено позиций: <b>${selected.size}</b>. Действие можно отменить.</p>`, () => {
      mutate((s) => { s.positions = s.positions.filter((x) => !selected.has(x.id)); }, 'Массовое удаление');
      selected.clear(); toast('Выбранные позиции удалены', true);
    });
    else if (a === 'bulk-clear') { selected.clear(); render(); }
    else if (a === 'save-view') openModal('Сохранить вид', `<div class="fld"><label>Название вида</label><input id="sv-name" placeholder="Например: только расхождения"></div>`, () => {
      const name = $('#sv-name').value.trim();
      if (!name) { toast('Укажите название вида', false, true); return false; }
      views.push({ name, ...view }); persistViews(); render(); toast('Вид сохранён');
    });
    else if (a === 'apply-view') { const v = views[+t.dataset.i]; if (v) { view = { query: v.query, filter: v.filter, sort: v.sort }; $('#search').value = v.query; document.querySelector('[data-view-sort]').value = v.sort; render(); } }
    else if (a === 'del-view') { views.splice(+t.dataset.i, 1); persistViews(); render(); }
    else if (a === 'catalog') openCatalog();
    else if (a === 'cat-edit') {
      const p = catalog.find((x) => x.id === t.dataset.id);
      if (!p) return;
      openModal('Правка карточки каталога', `
        <div class="fld"><label>Название</label><input id="ce-name" value="${esc(p.name)}"></div>
        <div class="fld"><label>Артикул</label><input id="ce-art" value="${esc(p.art || '')}"></div>
        ${Object.entries(p.offers || {}).map(([cid, o]) => `
          <div class="offer-block" style="--c:var(--accent)"><b>${esc(cid)}</b>
          <div class="row2" style="margin-top:6px">
            <div class="fld"><label>Цена</label><input type="number" min="0" id="ce-price-${esc(cid)}" value="${o.lastPrice}"></div>
            <div class="fld"><label>Ссылка</label><input id="ce-url-${esc(cid)}" value="${esc(o.url || '')}"></div>
          </div></div>`).join('')}`, async () => {
        const name = $('#ce-name').value.trim() || p.name;
        const art = $('#ce-art').value;
        const offers = {};
        for (const [cid, o] of Object.entries(p.offers || {})) {
          offers[cid] = {
            name: o.name || p.name, art: o.art || '',
            url: document.getElementById('ce-url-' + cid)?.value || '',
            lastPrice: Math.max(0, parseFloat(document.getElementById('ce-price-' + cid)?.value) || 0)
          };
        }
        const r = await fetch('/api/products/' + encodeURIComponent(p.id), {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, art, offers })
        });
        if (r.ok) { toast('Карточка обновлена'); openCatalog(); }
        else toast('Каталог отклонил правку', false, true);
      });
    }
    else if (a === 'cat-del') {
      const p = catalog.find((x) => x.id === t.dataset.id);
      openModal('Удалить из каталога?', `<p><b>${esc(p?.name)}</b> будет удалён из каталога вместе с последними ценами. На текущий тендер это не влияет.</p>`, async () => {
        const r = await fetch('/api/products/' + encodeURIComponent(t.dataset.id), { method: 'DELETE' });
        if (r.ok) { toast('Удалено из каталога'); openCatalog(); }
        else toast('Каталог отклонил удаление', false, true);
      });
    }
    else if (a === 'backup') download('/api/export/sqlite', `tender-${stamp()}.sqlite`);
    else if (a === 'export-json') download('/api/export/json', `tender-${stamp()}.json`);
    else if (a === 'import') $('#file-in').click();
    else if (a === 'report') { if (!openReport(mgr.getState())) toast('Разрешите всплывающие окна для отчёта', false, true); }
    else if (a === 'to-catalog') {
      const p = mgr.getState().positions.find((x) => x.id === t.dataset.pos);
      const offers = Object.fromEntries(Object.entries(p.offers || {}).filter(([, o]) => o.price > 0).map(([cid, o]) => [cid, { name: o.name, art: o.art, url: o.url, lastPrice: o.price }]));
      openModal('Добавить в каталог?', `<p>Проверьте карточку перед сохранением:</p>
        <div class="offer-block" style="--c:var(--accent)"><b>${esc(p.name)}</b><br>
        ${Object.entries(offers).map(([cid, o]) => `<div style="font-size:12px;color:var(--muted)">${esc(cid)}: ${esc(o.name)} · ${esc(o.art)} · ${fmtMoney(o.lastPrice)}</div>`).join('') || '<i>нет предложений с ценой</i>'}</div>`, async () => {
        const r = await fetch('/api/products', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: uid(), name: p.name, art: Object.values(offers)[0]?.art || '', offers }) });
        if (r.ok) { toast('Товар добавлен в каталог'); if (drawerMode === 'catalog') openCatalog(); }
        else toast('Каталог отклонил запись', false, true);
      });
    }
    else if (a === 'close-drawer') closeDrawer();
    else if (a === 'modal-ok') { const cb = modalCb; modalCb = null; if (cb && cb() !== false) closeModal(); }
    else if (a === 'modal-cancel') closeModal();
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.edit) commitEdit(el);
    else if (el.dataset.select) { el.checked ? selected.add(el.dataset.select) : selected.delete(el.dataset.select); render(); }
    else if (el.hasAttribute('data-view-sort')) { view.sort = el.value; render(); }
    else if (el.dataset.group) {
      const pid = el.dataset.group; let g = el.value;
      if (g === '__new') {
        openModal('Новая группа', `<div class="fld"><label>Идентификатор группы</label><input id="ng-id" placeholder="например: grp-bp-600w"></div>`, () => {
          const id = $('#ng-id').value.trim();
          if (!id) { toast('Укажите идентификатор', false, true); return false; }
          mutate((s) => { const p = s.positions.find((x) => x.id === pid); if (p) p.group_id = id; }, 'Группа');
        }); return;
      }
      mutate((s) => { const p = s.positions.find((x) => x.id === pid); if (!p) return; if (g) p.group_id = g; else delete p.group_id; }, 'Группа');
    }
    else if (el.id === 'file-in' && el.files[0]) { handleImport(el.files[0]); el.value = ''; }
  });

  document.addEventListener('input', (e) => { if (e.target.hasAttribute('data-view-query')) { view.query = e.target.value; render(); } });

  document.addEventListener('dragstart', (e) => {
    const g = e.target.closest('.grip-dots');
    if (!g) return;
    const row = g.closest('tr.row');
    if (!row) return;
    dragId = row.dataset.id;
    row.classList.add('dragging');
    e.dataTransfer.setData('text/plain', dragId);
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setDragImage(row, 12, 12); } catch { }
  });
  document.addEventListener('dragover', (e) => {
    const r = e.target.closest('tr.row');
    if (!r || !dragId || !r.dataset.id) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    r.classList.add('over');
  });
  document.addEventListener('dragleave', (e) => {
    const r = e.target.closest('tr.row');
    if (r) r.classList.remove('over');
  });
  document.addEventListener('drop', (e) => {
    const r = e.target.closest('tr.row');
    if (!r || !dragId || !r.dataset.id) return;
    e.preventDefault();
    const targetId = r.dataset.id;
    mutate((s) => {
      const src = s.positions.find((x) => x.id === dragId); const dst = s.positions.find((x) => x.id === targetId);
      if (!src || !dst || src.section !== dst.section || src.id === dst.id) return;
      const sec = s.positions.filter((x) => x.section === src.section).sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0));
      const from = sec.findIndex((x) => x.id === src.id); const to = sec.findIndex((x) => x.id === dst.id);
      sec.splice(from, 1); sec.splice(to, 0, src);
      sec.forEach((x, i) => { x.ord = i; });
    }, 'Перестановка');
    dragId = null;
  });
  document.addEventListener('dragend', () => {
    dragId = null;
    document.querySelectorAll('tr.over,tr.dragging').forEach((x) => x.classList.remove('over', 'dragging'));
  });

  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); mgr.undo(); }
    else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); mgr.redo(); }
    else if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#search').focus(); }
    else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveState(mgr.getState()).then(() => $('#status-line').textContent = 'сохранено ' + new Date().toLocaleTimeString('ru-RU')); }
    else if (e.key === 'Escape') { closeModal(); closeDrawer(); }
  });
}

(async function boot() {
  const savedRaw = await loadState();
  const saved = savedRaw && validateState(savedRaw) ? savedRaw : null;
  const tourDone = localStorage.getItem(LS_TOUR) === '1';
  const kind = resolveInitialState({ saved, tourDone });
  const initial = kind === 'demo' ? makeDemoState() : (saved || createEmptyState());

  mgr = new StateManager(initial);
  if (!saved) await saveState(initial);
  mgr.subscribe(() => { render(); queueSave(); });
  bindTourDirect();
  bind();
  render();
  $('#status-line').textContent = 'загружено ' + new Date().toLocaleTimeString('ru-RU');
  console.log('svod: ready');

  if (kind === 'demo') {
    // первый запуск: тур на демо, по завершении — чистый лист
    runTour({ onDemo: true });
  }
})();

/* ============ ТУР: ПРЯМАЯ ПРИВЯЗКА (append-only; не зависит от bind() и имён data-action) ============ */
(function bindTourDirect() {
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.side button');
    if (!btn || !(btn.textContent || '').includes('Обучение')) return;
    if (typeof tourActive !== 'undefined' && tourActive) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    console.log('[svod] tour button clicked');
    const st = mgr.getState();
    const isEmpty = (st.positions || []).length === 0;
    const isDemo = isDemoState(st);
    if (isEmpty) {
      // openModal(title, body, onOk): title — текст (экранируется в <h2>),
      // body — HTML без своих кнопок, onOk — колбэк встроенной «Подтвердить»
      openModal(
        '🎓 Обучение на демо',
        '<p class="m-text">Тендер пуст. Обучение идёт на демонстрационных данных — они подгрузятся временно и исчезнут после тура.</p>',
        () => {
          mgr.setState(makeDemoState(), 'Демо для обучения');
          runTour({ restoreEmpty: true });
        }
      );
    } else {
      // демо-набор как состояние = тоже «подгружен обучением» → убрать после тура;
      // живые пользовательские данные не трогаем ни при каком завершении
      runTour({ restoreEmpty: isDemo });
    }
  });
})();

/* ============ БЭКАП В UI: кнопка серверного снимка + строка последнего бэкапа (append-only) ============ */
(function bindServerBackup() {
  let tries = 0;
  const wait = setInterval(() => {
    tries += 1;
    const anchor = document.querySelector('[data-action="backup"]');
    if (anchor) { clearInterval(wait); setup(anchor); }
    else if (tries > 50) clearInterval(wait); // сайдбар так и не появился — молча выходим
  }, 100);

  function setup(anchor) {
    // Транспортный экспорт переименовываем, чтобы не было двух «бэкапов» с разным смыслом
    const aLab = anchor.querySelector('.mi-t') || anchor;
    if (aLab.textContent.includes('Бэкап')) aLab.textContent = 'Скачать .sqlite';
    const aSub = anchor.querySelector('.mi-s');
    if (aSub) aSub.textContent = 'Файл текущего состояния — храните рядом с приложением';

    // Кнопка серверного бэкапа: клон сохраняет стили сайдбара/меню
    const btn = anchor.cloneNode(true);
    btn.dataset.action = 'server-backup';
    const bLab = btn.querySelector('.mi-t') || btn;
    bLab.textContent = '💾 Бэкап';
    const bSub = btn.querySelector('.mi-s');
    if (bSub) bSub.textContent = 'Снимок БД на сервере, папка backups/';
    anchor.parentNode.insertBefore(btn, anchor);

    const line = document.createElement('div');
    line.className = 'side-note';
    line.id = 'lastBackupLine';
    line.textContent = 'Последний бэкап: —';
    btn.parentNode.insertBefore(line, btn.nextSibling);

    const fmt = (f) => f.replace(/^tender-/, '').replace(/\.sqlite$/, '')
      .replace(/(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})\d*/, '$1-$2-$3 $4:$5');
    const refresh = async () => {
      try {
        const j = await (await fetch('/api/backups')).json();
        const b = (j.backups || [])[0];
        line.textContent = b ? `Последний бэкап: ${fmt(b.file)} (${Math.round(b.bytes / 1024)} КБ)` : 'Последний бэкап: —';
      } catch {
        line.textContent = 'Последний бэкап: — (сервер недоступен)';
      }
    };

    document.addEventListener('click', (e) => {
      const t = e.target.closest('[data-action="server-backup"]');
      if (!t) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      (async () => {
        try {
          const r = await fetch('/api/backup', { method: 'POST' });
          const j = await r.json();
          if (!r.ok || !j.ok) throw new Error(j.error || 'server error');
          showToast(`Бэкап создан: ${j.file}`, 'ok');
          refresh();
        } catch (err) {
          showToast(`Не удалось создать бэкап: ${err.message}`, 'warn');
        }
      })();
    });
    refresh();
  }
})();

/* ============ СБРОС: модалка с тремя галочками + двойное подтверждение (append-only) ============ */
(function bindReset() {
  let tries = 0;
  const wait = setInterval(() => {
    tries += 1;
    const anchor = document.querySelector('[data-action="server-backup"]');
    if (anchor) { clearInterval(wait); setup(anchor); }
    else if (tries > 50) clearInterval(wait);
  }, 100);

  function setup(anchor) {
    // Кнопка сброса: последним пунктом блока «Данные», красноватая
    const btn = anchor.cloneNode(true);
    btn.dataset.action = 'reset';
    const bLab = btn.querySelector('.mi-t') || btn;
    bLab.textContent = '🔄 Сброс…';
    const bSub = btn.querySelector('.mi-s');
    if (bSub) bSub.textContent = 'Очистка данных, каталога или заводской сброс';
    btn.style.color = 'var(--red, #ff5063)';
    anchor.parentNode.insertBefore(btn, anchor.nextSibling);

    document.addEventListener('click', (e) => {
      const t = e.target.closest('[data-action="reset"]');
      if (!t) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      openResetModal();
    });
  }

  function openResetModal() {
    const html = `
      <div class="reset-modal">
        <h2>🔄 Сброс данных</h2>
        <p class="m-text">Выберите, что нужно очистить. Это действие <strong>необратимо</strong>.</p>
        <label class="reset-option">
          <input type="checkbox" id="reset-state" checked>
          <span>Очистить текущие данные тендера (позиции, контрагенты, виды)</span>
        </label>
        <label class="reset-option">
          <input type="checkbox" id="reset-catalog">
          <span>Очистить каталог товаров</span>
        </label>
        <label class="reset-option">
          <input type="checkbox" id="reset-factory">
          <span>Заводской сброс (всё выше + сброс флагов → при следующем запуске откроется обучение)</span>
        </label>
        <label class="reset-option">
          <input type="checkbox" id="reset-backup" checked>
          <span>Сделать бэкап перед сбросом</span>
        </label>
        <div class="m-actions">
          <button class="btn" data-action="modal-close">Отмена</button>
          <button class="btn btn-danger" id="reset-confirm">Сбросить</button>
        </div>
      </div>
    `;
    openModal(html, { type: 'custom' });

    // Мастер-логика: «Заводской сброс» включает и блокирует первые две
    const factoryCb = document.getElementById('reset-factory');
    const stateCb = document.getElementById('reset-state');
    const catalogCb = document.getElementById('reset-catalog');
    factoryCb.addEventListener('change', () => {
      if (factoryCb.checked) {
        stateCb.checked = true;
        catalogCb.checked = true;
        stateCb.disabled = true;
        catalogCb.disabled = true;
      } else {
        stateCb.disabled = false;
        catalogCb.disabled = false;
      }
    });

    // Двойное подтверждение
    document.getElementById('reset-confirm').addEventListener('click', async () => {
      const state = stateCb.checked;
      const catalog = catalogCb.checked;
      const factory = factoryCb.checked;
      const backup = document.getElementById('reset-backup').checked;

      const summary = [];
      if (state) summary.push('данные тендера');
      if (catalog) summary.push('каталог товаров');
      if (factory) summary.push('флаги (заводской сброс)');

      const confirmHtml = `
        <div class="reset-confirm">
          <h2>⚠️ Подтверждение сброса</h2>
          <p class="m-text">Будут удалены: <strong>${summary.join(', ')}</strong>.</p>
          <p class="m-text">Это действие <strong>необратимо</strong>.</p>
          <div class="m-actions">
            <button class="btn" data-action="modal-close">Отмена</button>
            <button class="btn btn-danger" id="reset-final">Да, удалить</button>
          </div>
        </div>
      `;
      openModal(confirmHtml, { type: 'custom' });

      document.getElementById('reset-final').addEventListener('click', async () => {
        try {
          if (backup) {
            showToast('Создаю бэкап…', 'info');
            const br = await fetch('/api/backup', { method: 'POST' });
            const bj = await br.json();
            if (!br.ok || !bj.ok) throw new Error(bj.error || 'backup failed');
            showToast(`Бэкап создан: ${bj.file}`, 'ok');
          }

          const r = await fetch('/api/reset', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ state, catalog, factory })
          });
          const j = await r.json();
          if (!r.ok || !j.ok) throw new Error(j.error || 'reset failed');

          // Очистка клиентских флагов
          if (factory) {
            localStorage.removeItem('svod-tour-done');
            localStorage.removeItem('svod-tour-active');
          }

          showToast('Сброс выполнен', 'ok');
          setTimeout(() => location.reload(), 800);
        } catch (err) {
          showToast(`Ошибка сброса: ${err.message}`, 'warn');
        }
      });
    });
  }
})();

/* ============ СБРОС: модалка с тремя галочками + двойное подтверждение (append-only) ============ */
(function bindReset() {
  let tries = 0;
  const wait = setInterval(() => {
    tries += 1;
    const anchor = document.querySelector('[data-action="server-backup"]');
    if (anchor) { clearInterval(wait); setup(anchor); }
    else if (tries > 50) clearInterval(wait);
  }, 100);

  function setup(anchor) {
    const btn = anchor.cloneNode(true);
    btn.dataset.action = 'reset';
    const bLab = btn.querySelector('.mi-t') || btn;
    bLab.textContent = '🔄 Сброс…';
    const bSub = btn.querySelector('.mi-s');
    if (bSub) bSub.textContent = 'Очистка данных, каталога или заводской сброс';
    btn.style.color = 'var(--red, #ff5063)';
    anchor.parentNode.insertBefore(btn, anchor.nextSibling);

    document.addEventListener('click', (e) => {
      const t = e.target.closest('[data-action="reset"]');
      if (!t) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      openResetModal();
    });
  }

  function openResetModal() {
    const html = `
      <div class="reset-modal">
        <h2>🔄 Сброс данных</h2>
        <p class="m-text">Выберите, что нужно очистить. Это действие <strong>необратимо</strong>.</p>
        <label class="reset-option">
          <input type="checkbox" id="reset-state" checked>
          <span>Очистить текущие данные тендера (позиции, контрагенты, виды)</span>
        </label>
        <label class="reset-option">
          <input type="checkbox" id="reset-catalog">
          <span>Очистить каталог товаров</span>
        </label>
        <label class="reset-option">
          <input type="checkbox" id="reset-factory">
          <span>Заводской сброс (всё выше + сброс флагов → при следующем запуске откроется обучение)</span>
        </label>
        <label class="reset-option">
          <input type="checkbox" id="reset-backup" checked>
          <span>Сделать бэкап перед сбросом</span>
        </label>
        <div class="m-actions">
          <button class="btn" data-action="modal-close">Отмена</button>
          <button class="btn btn-danger" id="reset-confirm">Сбросить</button>
        </div>
      </div>
    `;
    openModal(html, { type: 'custom' });

    const factoryCb = document.getElementById('reset-factory');
    const stateCb = document.getElementById('reset-state');
    const catalogCb = document.getElementById('reset-catalog');
    factoryCb.addEventListener('change', () => {
      if (factoryCb.checked) {
        stateCb.checked = true;
        catalogCb.checked = true;
        stateCb.disabled = true;
        catalogCb.disabled = true;
      } else {
        stateCb.disabled = false;
        catalogCb.disabled = false;
      }
    });

    document.getElementById('reset-confirm').addEventListener('click', () => {
      const state = stateCb.checked;
      const catalog = catalogCb.checked;
      const factory = factoryCb.checked;
      const backup = document.getElementById('reset-backup').checked;

      const summary = [];
      if (state) summary.push('данные тендера');
      if (catalog) summary.push('каталог товаров');
      if (factory) summary.push('флаги (заводской сброс)');

      const confirmHtml = `
        <div class="reset-confirm">
          <h2>⚠️ Подтверждение сброса</h2>
          <p class="m-text">Будут удалены: <strong>${summary.join(', ')}</strong>.</p>
          <p class="m-text">Это действие <strong>необратимо</strong>.</p>
          <div class="m-actions">
            <button class="btn" data-action="modal-close">Отмена</button>
            <button class="btn btn-danger" id="reset-final">Да, удалить</button>
          </div>
        </div>
      `;
      openModal(confirmHtml, { type: 'custom' });

      document.getElementById('reset-final').addEventListener('click', async () => {
        try {
          if (backup) {
            showToast('Создаю бэкап…', 'info');
            const br = await fetch('/api/backup', { method: 'POST' });
            const bj = await br.json();
            if (!br.ok || !bj.ok) throw new Error(bj.error || 'backup failed');
            showToast(`Бэкап создан: ${bj.file}`, 'ok');
          }

          const r = await fetch('/api/reset', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ state, catalog, factory })
          });
          const j = await r.json();
          if (!r.ok || !j.ok) throw new Error(j.error || 'reset failed');

          if (factory) {
            localStorage.removeItem('svod-tour-done');
            localStorage.removeItem('svod-tour-active');
          }

          showToast('Сброс выполнен', 'ok');
          setTimeout(() => location.reload(), 800);
        } catch (err) {
          showToast(`Ошибка сброса: ${err.message}`, 'warn');
        }
      });
    });
  }
})();