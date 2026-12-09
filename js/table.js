// Таблица сравнения: секции, группы аналогов (скобки/сворачивание), итоги, частичные.
import { rowCalc, sectionSum, totals } from './calc.js';
import { visiblePositions, sortPositions, groupBySection, sectionName, fmtMoney, fmtPct, partitionGroups } from './ui-logic.js';
import { esc } from './contractors.js';

export function renderTable(state, view, selected, collapsed = new Set()) {
  const cs = state.contractors || [];
  const list = sortPositions(visiblePositions(state, view), cs, view.sort);
  const part = partitionGroups(list, cs, collapsed);
  const T = totals(state);
  const cols = 3 + cs.length * 4 + 1;
  const seen = new Set();


  // --- Ширины колонок: структурные фикс в px; блоки контрагентов равные;
  // числовые колонки компактные фикс, «товар» забирает весь остаток поровну ---
  const N = Math.max(cs.length, 1);
    const FIX_GRIP = 26, FIX_CHECK = 34, FIX_POS = 180, FIX_SPREAD = 80;
  const FIX_TOTAL = FIX_GRIP + FIX_CHECK + FIX_POS + FIX_SPREAD; // 400px
  const NUM = 78;        // компактная ширина артикул/цена/сумма
  const NAME_MIN = 180;  // минимум для колонки «товар»
  const reserved = FIX_TOTAL + N * 3 * NUM;
  const nameW = `calc((100% - ${reserved}px) / ${N})`;
  const colWidths = [`${FIX_GRIP}px`, `${FIX_CHECK}px`, `${FIX_POS}px`];
  for (let i = 0; i < cs.length; i++) {
    colWidths.push(nameW, `${NUM}px`, `${NUM}px`, `${NUM}px`);
  }
  colWidths.push(`${FIX_SPREAD}px`);
  const colgroup = `<colgroup>${colWidths.map((w) => `<col style="width:${w}">`).join('')}</colgroup>`;
  // Пол таблицы: если блоки не дотягивают до минимума «товара» — скролл, не обрезание
  const minW = FIX_TOTAL + N * (3 * NUM + NAME_MIN);



  const head1 = `<tr><th class="pos" colspan="3">Позиция</th>${cs.map((c) =>
    `<th class="ctr-h" colspan="4" style="--c:${c.color}"><span class="dot"></span>${esc(c.name)}</th>`).join('')}<th>Δ цены</th></tr>`;
  const head2 = `<tr><th></th><th></th><th></th>${cs.map(() =>
    '<th class="ctr-h">товар</th><th>артикул</th><th>цена</th><th>сумма</th>').join('')}<th></th></tr>`;

  const memberRow = (p, grouped) => {
    const rc = rowCalc(p, cs);
    const sel = selected.has(p.id);
    // draggable — ТОЛЬКО на grip. На tr его быть не должно: иначе браузер
    // перехватывает mousedown в input'ах и ломает выделение текста/двойной клик.
    return `<tr class="row ${rc.active ? '' : 'off'} ${sel ? 'sel' : ''} ${grouped ? 'grouped' : ''}" data-id="${p.id}">
      <td class="grip"><span class="grip-dots" draggable="true" title="Перетащить за точки"></span></td>
      <td><input type="checkbox" data-select="${p.id}" ${sel ? 'checked' : ''}></td>
      <td class="pos">
        <input class="cell-in pname" data-edit="name" data-pos="${p.id}" value="${esc(p.name)}">
        <div class="meta">
          <input class="cell-in num" type="number" min="0" step="1" data-edit="qty" data-pos="${p.id}" value="${p.qty}" title="Количество">
          <input class="cell-in" data-edit="unit" data-pos="${p.id}" value="${esc(p.unit)}" title="Единица">
          ${p.group_id ? `<span class="gbadge">⇄ ${esc(p.group_id)}</span>` : ''}
          ${p.delivery ? '<span class="gbadge" style="color:var(--info);border-color:var(--info)">доставка</span>' : ''}
        </div>
      </td>
      ${cs.map((c) => {
        const o = p.offers?.[c.id];
        if (!o) return `<td class="ctr-c" colspan="4"><span class="missing">нет предложения<button data-action="add-offer" data-pos="${p.id}" data-cid="${c.id}">+ добавить</button></span></td>`;
        const best = rc.active && rc.best.includes(c.id);
        return `<td class="ctr-c"><input class="cell-in" data-edit="offer-name" data-pos="${p.id}" data-cid="${c.id}" value="${esc(o.name)}" placeholder="название товара"></td>
          <td><input class="cell-in" data-edit="art" data-pos="${p.id}" data-cid="${c.id}" value="${esc(o.art)}" placeholder="арт."></td>
                    <td><span class="price-box"><input class="cell-in num price-in" type="number" min="0" step="1" data-edit="price" data-pos="${p.id}" data-cid="${c.id}" value="${o.price}"><span class="rub">₽</span></span></td>
          <td class="sum-cell ${best ? 'best' : ''}">${fmtMoney((p.qty || 0) * o.price * (p.section === 'discounts' ? -1 : 1))}</td>`;
      }).join('')}
      <td class="spread ${rc.spreadPct >= 10 ? 'hot' : ''}">${rc.spreadPct > 0 ? fmtPct(rc.spreadPct) : '—'}</td>
    </tr>`;
  };

  const groupHead = (h) => `<tr class="grow"><td colspan="${cols}">
    <button data-action="toggle-group" data-g="${esc(h.id)}">${collapsed.has(h.id) ? '▸' : '▾'}</button>
    ⇄ ${esc(h.id)} · аналогов: ${h.ids.length}
    ${cs.map((c) => `<span class="sum">${esc(c.name)}: ${h.per[c.id] === null ? '—' : fmtMoney(h.per[c.id])}</span>`).join('')}
  </td></tr>`;

  const groupSum = (h) => `<tr class="row gsum" data-action="toggle-group" data-g="${esc(h.id)}" title="Развернуть группу">
    <td class="grip"></td><td></td>
    <td class="pos">⇄ ${esc(h.id)} — свёрнуто (${h.ids.length}), минимум по группе</td>
    ${cs.map((c) => `<td class="ctr-c" colspan="3"></td><td class="sum-cell ${h.best === c.id ? 'best' : ''}">${h.per[c.id] === null ? '—' : fmtMoney(h.per[c.id])}</td>`).join('')}
    <td class="spread">—</td></tr>`;

  let body = '';
  for (const [sec, rows] of groupBySection(list)) {
    body += `<tr class="sec"><td colspan="${cols}">${esc(sectionName(sec))}
      ${cs.map((c) => `<span class="sum">${esc(c.name)}: ${fmtMoney(sectionSum(state, sec, c.id))}</span>`).join('')}</td></tr>`;
    for (const p of rows) {
      const h = p.group_id ? part.heads.get(p.group_id) : null;
      if (h && !seen.has(h.id)) {
        seen.add(h.id);
        body += groupHead(h);
        if (collapsed.has(h.id)) { body += groupSum(h); continue; }
      }
      if (h && collapsed.has(h.id)) continue;
      body += memberRow(p, !!h);
    }
  }
  if (!list.length) body = `<tr><td colspan="${cols}" style="text-align:center;color:var(--muted);padding:28px">Ничего не найдено — измените поиск или фильтр</td></tr>`;

  const foot = `<tr>
    <td class="pos" colspan="3"><span class="lbl">Итог с доставкой</span></td>
    ${cs.map((c) => `<td class="ctr-c" colspan="2"><span class="lbl">${esc(c.name)}</span>${fmtMoney(T.per[c.id].total)}</td>
      <td colspan="2"><span class="lbl">без доставки</span>${fmtMoney(T.per[c.id].noDel)}</td>`).join('')}
    <td></td></tr>
    <tr><td class="pos" colspan="3"><span class="lbl">Доставка / скидка / победы</span></td>
    ${cs.map((c) => `<td class="ctr-c" colspan="4"><span class="lbl">дост. ${fmtMoney(T.per[c.id].delivery)} · скидка ${fmtMoney(T.per[c.id].discount)}</span>побед: ${T.per[c.id].wins}</td>`).join('')}
    <td></td></tr>`;

  return `<div class="tbl-wrap"><table class="grid" style="min-width:${minW}px">${colgroup}<thead>${head1}${head2}</thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table></div>`;
}

export function renderPartial(cmp, state) {
  if (!cmp.partial.length) return '';
  const name = (id) => esc((state.contractors.find((c) => c.id === id) || { name: id }).name);
  return `<div class="partial"><h3>Позиции, доступные не у всех (${cmp.partial.length})</h3><ul>${
    cmp.partial.map((p) => `<li><b>${esc(p.name)}</b> ×${p.qty}
      <span class="who">есть: ${p.available.map((id) => `<b class="ok">${name(id)}</b>`).join(', ') || '—'} · нет: ${p.missing.map((id) => `<b class="no">${name(id)}</b>`).join(', ') || '—'}</span></li>`).join('')
  }</ul></div>`;
}