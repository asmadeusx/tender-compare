// Таблица сравнения: секции, строки, предложения, итоги, блок частичных позиций.
import { rowCalc, sectionSum, totals } from './calc.js';
import { visiblePositions, sortPositions, groupBySection, sectionName, fmtMoney, fmtPct, minPrice } from './ui-logic.js';
import { esc } from './contractors.js';

export function renderTable(state, view, selected) {
  const cs = state.contractors || [];
  const list = sortPositions(visiblePositions(state, view), cs, view.sort);
  const bySec = groupBySection(list);
  const T = totals(state);
  const cols = 3 + cs.length * 4 + 1;

  const head1 = `<tr><th class="pos" colspan="3">Позиция</th>${cs.map((c) =>
    `<th class="ctr-h" colspan="4" style="--c:${c.color}"><span class="dot"></span>${esc(c.name)}</th>`).join('')}<th>Δ цены</th></tr>`;
  const head2 = `<tr><th></th><th></th><th></th>${cs.map(() =>
    '<th class="ctr-h">товар</th><th>артикул</th><th>цена</th><th>сумма</th>').join('')}<th></th></tr>`;

  let body = '';
  for (const [sec, rows] of bySec) {
    body += `<tr class="sec"><td colspan="${cols}">${esc(sectionName(sec))}
      ${cs.map((c) => `<span class="sum">${esc(c.name)}: ${fmtMoney(sectionSum(state, sec, c.id))}</span>`).join('')}</td></tr>`;
    for (const p of rows) {
      const rc = rowCalc(p, cs);
      const sel = selected.has(p.id);
      body += `<tr class="row ${rc.active ? '' : 'off'} ${sel ? 'sel' : ''}" data-id="${p.id}" draggable="true">
        <td class="grip" title="Перетащить">⠿</td>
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
            <td><input class="cell-in num" type="number" min="0" step="1" data-edit="price" data-pos="${p.id}" data-cid="${c.id}" value="${o.price}"></td>
            <td class="sum-cell ${best ? 'best' : ''}">${fmtMoney((p.qty || 0) * o.price * (p.section === 'discounts' ? -1 : 1))}</td>`;
        }).join('')}
        <td class="spread ${rc.spreadPct >= 10 ? 'hot' : ''}">${rc.spreadPct > 0 ? fmtPct(rc.spreadPct) : '—'}</td>
      </tr>`;
    }
  }
  if (!list.length) body = `<tr><td colspan="${cols}" style="text-align:center;color:var(--muted);padding:28px">Ничего не найдено — измените поиск или фильтр</td></tr>`;

  const foot = `<tr>
    <td class="pos" colspan="3"><span class="lbl">Итог с доставкой</span>${cs.map((c) => '').join('')}</td>
    ${cs.map((c) => `<td class="ctr-c" colspan="2"><span class="lbl">${esc(c.name)}</span>${fmtMoney(T.per[c.id].total)}</td>
      <td colspan="2"><span class="lbl">без доставки</span>${fmtMoney(T.per[c.id].noDel)}</td>`).join('')}
    <td></td></tr>
    <tr><td class="pos" colspan="3"><span class="lbl">Доставка / скидка / победы</span></td>
    ${cs.map((c) => `<td class="ctr-c" colspan="4"><span class="lbl">дост. ${fmtMoney(T.per[c.id].delivery)} · скидка ${fmtMoney(T.per[c.id].discount)}</span>побед: ${T.per[c.id].wins}</td>`).join('')}
    <td></td></tr>`;

  return `<div class="tbl-wrap"><table class="grid"><thead>${head1}${head2}</thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table></div>`;
}

export function renderPartial(cmp, state) {
  if (!cmp.partial.length) return '';
  const name = (id) => esc((state.contractors.find((c) => c.id === id) || { name: id }).name);
  return `<div class="partial"><h3>Позиции, доступные не у всех (${cmp.partial.length})</h3><ul>${
    cmp.partial.map((p) => `<li><b>${esc(p.name)}</b> ×${p.qty}
      <span class="who">есть: ${p.available.map((id) => `<b class="ok">${name(id)}</b>`).join(', ') || '—'} · нет: ${p.missing.map((id) => `<b class="no">${name(id)}</b>`).join(', ') || '—'}</span></li>`).join('')
  }</ul></div>`;
}