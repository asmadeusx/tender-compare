// Сайдбар (контрагенты, виды, данные) и карточки итогов.
import { fmtMoney, fmtPct } from './ui-logic.js';

export function renderSide(state, T, views) {
  const ctrs = (state.contractors || []).map((c, i) => `
    <div class="ctr" style="--c:${c.color}; animation-delay:${i * 0.05}s">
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
    <div><p class="side-h">Контрагенты</p>${ctrs}
      <button data-action="add-contractor" style="width:100%">+ Добавить контрагента</button></div>
    <div><p class="side-h">Сохранённые виды</p>${viewList}
      <button data-action="save-view" style="width:100%">Сохранить текущий вид</button></div>
    <div><p class="side-h">Данные</p>
      <div class="side-btns">
        <button data-action="catalog">Каталог товаров</button>
        <button data-action="backup">Бэкап .sqlite</button>
        <button data-action="export-json">Экспорт .json</button>
        <button data-action="import">Импорт файла…</button>
      </div></div>`;
}

export function renderCards(state, T, cmp) {
  const leader = T.leader;
  const mixedSources = (T.mixed.sources || []).map((id) => {
    const c = state.contractors.find((x) => x.id === id);
    return c ? `<span style="color:${c.color}">${esc(c.name)}</span>` : id;
  }).join(' · ');
  return `
    <div class="card" style="--edge:${leader?.color || 'var(--accent)'}">
      <div class="k">Лидер по итогу</div>
      <div class="v">${leader ? esc(leader.name) : '—'}</div>
      <div class="s">${leader ? fmtMoney(T.per[leader.id].total) + ' с доставкой' : 'нет данных'}</div>
    </div>
    <div class="card" style="--edge:var(--good)">
      <div class="k">Экономия лидера</div>
      <div class="v" style="color:var(--good)">${fmtMoney(T.savings)}</div>
      <div class="s">${fmtPct(T.savingsPct)} относительно худшего итога</div>
    </div>
    <div class="card" style="--edge:var(--info)">
      <div class="k">Смешанная корзина</div>
      <div class="v" style="color:var(--info)">${fmtMoney(T.mixed.total)}</div>
      <div class="s">${T.mixed.orders} заказ(а): ${mixedSources || '—'}</div>
    </div>
    <div class="card" style="--edge:var(--warn)">
      <div class="k">Позиции</div>
      <div class="v">${T.activeRows}</div>
      <div class="s">частичных (есть не у всех): ${cmp.partial.length}</div>
    </div>`;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}