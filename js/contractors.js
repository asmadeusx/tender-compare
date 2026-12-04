// Сайдбар (контрагенты, виды, данные) и карточки итогов.
// render* — полная сборка HTML (первый рендер / смена структуры).
// update* — точечное обновление цифр без пересоздания DOM (нет дёрганья).
import { fmtMoney, fmtPct } from './ui-logic.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

// Ключ структуры сайдбара: набор контрагентов + набор имён видов.
export function sideStructureKey(state, views) {
  const c = (state.contractors || []).map((x) => x.id).join('|');
  const v = (views || []).map((x) => x.name).join('|');
  return c + '##' + v;
}

export function renderSide(state, T, views) {
  const ctrs = (state.contractors || []).map((c, i) => `
    <div class="ctr" data-cid="${c.id}" style="--c:${c.color}; animation-delay:${i * 0.05}s">
      <span class="dot"></span>
      <span class="nm"><b>${esc(c.name)}</b><span>${fmtMoney(T.per[c.id]?.total || 0)} · побед ${T.per[c.id]?.wins || 0}</span></span>
      <button data-action="del-contractor" data-id="${c.id}" title="Удалить контрагента">✕</button>
    </div>`).join('');

  const viewList = (views || []).map((v, i) => `
    <div class="view-item">
      <button data-action="apply-view" data-i="${i}">${esc(v.name)}</button>
      <button data-action="del-view" data-i="${i}" title="Удалить вид">✕</button>
    </div>`).join('') || '<div class="who" style="color:var(--muted);font-size:12px">Сохранённых видов нет</div>';

  return `
    <div data-tour="contractors"><p class="side-h">Контрагенты</p>${ctrs}
      <button data-action="add-contractor" style="width:100%">+ Добавить контрагента</button></div>
    <div><p class="side-h">Сохранённые виды</p>${viewList}
      <button data-action="save-view" style="width:100%">Сохранить текущий вид</button></div>
    <div data-tour="helpers"><p class="side-h">Данные</p>
      <div class="side-btns">
        <button data-action="start-tour">🎓 Обучение</button>
        <button data-action="load-demo">📦 Демо</button>
        <button data-action="catalog">Каталог товаров</button>
        <button data-action="backup">Бэкап .sqlite</button>
        <button data-action="reset" style="color:var(--red,#ff5063)">🔄 Сброс…</button>
        <button data-action="export-json">Экспорт .json</button>
        <button data-action="import">Импорт файла…</button>
      </div></div>`;
}

export function updateSide(root, state, T) {
  for (const el of root.querySelectorAll('.ctr[data-cid]')) {
    const p = T.per[el.dataset.cid];
    const span = el.querySelector('.nm span');
    if (span && p) {
      const txt = `${fmtMoney(p.total)} · побед ${p.wins}`;
      if (span.textContent !== txt) span.textContent = txt;
    }
  }
}

const mixedHtml = (state, T) =>
  (T.mixed.sources || []).map((id) => {
    const c = (state.contractors || []).find((x) => x.id === id);
    return c ? `<span style="color:${c.color}">${esc(c.name)}</span>` : esc(id);
  }).join(' · ') || '—';

export function renderCards(state, T, cmp) {
  const leader = T.leader;
  return `
    <div class="card" data-card="leader" style="--edge:${leader?.color || 'var(--accent)'}">
      <div class="k">Лидер по итогу</div>
      <div class="v" data-v="leader-name">${leader ? esc(leader.name) : '—'}</div>
      <div class="s" data-v="leader-sub">${leader ? fmtMoney(T.per[leader.id].total) + ' с доставкой' : 'нет данных'}</div>
    </div>
    <div class="card" style="--edge:var(--good)">
      <div class="k">Экономия лидера</div>
      <div class="v" data-v="save-total" style="color:var(--good)">${fmtMoney(T.savings)}</div>
      <div class="s" data-v="save-sub">${fmtPct(T.savingsPct)} относительно худшего итога</div>
    </div>
    <div class="card" style="--edge:var(--info)">
      <div class="k">Смешанная корзина</div>
      <div class="v" data-v="mixed-total" style="color:var(--info)">${fmtMoney(T.mixed.total)}</div>
      <div class="s"><span data-v="mixed-orders">${T.mixed.orders} заказ(а):</span> <span data-v="mixed-src">${mixedHtml(state, T)}</span></div>
    </div>
    <div class="card" style="--edge:var(--warn)">
      <div class="k">Позиции</div>
      <div class="v" data-v="pos-total">${T.activeRows}</div>
      <div class="s" data-v="pos-sub">частичных (есть не у всех): ${cmp.partial.length}</div>
    </div>`;
}

export function updateCards(root, state, T, cmp) {
  const set = (key, val) => {
    const el = root.querySelector(`[data-v="${key}"]`);
    if (el && el.textContent !== val) el.textContent = val;
  };
  const leader = T.leader;
  set('leader-name', leader ? leader.name : '—');
  set('leader-sub', leader ? fmtMoney(T.per[leader.id].total) + ' с доставкой' : 'нет данных');
  set('save-total', fmtMoney(T.savings));
  set('save-sub', fmtPct(T.savingsPct) + ' относительно худшего итога');
  set('mixed-total', fmtMoney(T.mixed.total));
  set('mixed-orders', `${T.mixed.orders} заказ(а):`);
  const src = root.querySelector('[data-v="mixed-src"]');
  if (src) { const h = mixedHtml(state, T); if (src.innerHTML !== h) src.innerHTML = h; }
  set('pos-total', String(T.activeRows));
  set('pos-sub', `частичных (есть не у всех): ${cmp.partial.length}`);
  const lc = root.querySelector('[data-card="leader"]');
  if (lc) lc.style.setProperty('--edge', leader?.color || 'var(--accent)');
}