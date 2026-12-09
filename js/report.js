// Печатный отчёт по тендеру: отдельный документ со своими стилями.
import { totals, comparison, sectionSum, SECTIONS } from './calc.js';
import { fmtMoney, fmtPct } from './ui-logic.js';
import { esc } from './contractors.js';

export function buildReportHTML(state, T) {
  const cs = state.contractors || [];
  const cmp = comparison(state);
  const rows = (state.positions || []).filter((p) => (p.qty || 0) > 0);
  const extended = (typeof localStorage !== 'undefined' && localStorage.getItem('reportMode') === 'extended');
  const leaderId = T.leader?.id;
  const missingAtLeader = extended ? rows.filter((p) => !p.offers?.[leaderId]).map((p) => p.name) : [];

  const secRows = SECTIONS.map((s) => `<tr><td>${esc(s.name)}</td>${cs.map((c) => `<td class="n">${fmtMoney(sectionSum(state, s.id, c.id))}</td>`).join('')}</tr>`).join('');

  const posRows = rows.map((p) => {
    const cells = cs.map((c) => {
      const o = p.offers?.[c.id];
      // В расширенном виде: в колонке лидера печатаем название товара
      if (extended && c.id === leaderId && o) {
        return `<td class="n"><b>${esc(o.name)}</b><br>${fmtMoney(o.price * p.qty * (p.section === 'discounts' ? -1 : 1))}</td>`;
      }
      return `<td class="n">${o ? fmtMoney(o.price * p.qty * (p.section === 'discounts' ? -1 : 1)) : '—'}</td>`;
    }).join('');
    return `<tr><td>${esc(p.name)}${p.group_id ? ` <i>(аналог ${esc(p.group_id)})</i>` : ''}</td><td class="n">${p.qty} ${esc(p.unit)}</td>${cells}</tr>`;
  }).join('');

  const headerLine = extended
    ? `<b>Закупка целиком у лидера:</b> ${esc(T.leader?.name || '—')} — ${fmtMoney(T.leader ? T.per[T.leader.id].total : 0)} с доставкой.`
    : `<b>Лидер:</b> ${esc(T.leader?.name || '—')} — ${fmtMoney(T.leader ? T.per[T.leader.id].total : 0)} с доставкой.
    <b>Экономия относительно худшего:</b> ${fmtMoney(T.savings)} (${fmtPct(T.savingsPct)}).
    <b>Смешанная корзина:</b> ${fmtMoney(T.mixed.total)} (${T.mixed.orders} заказ(а)).`;

  return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Отчёт · ${esc(state.title || 'Свод тендеров')}</title>
  <style>
    body{font:13px/1.5 Georgia,'Times New Roman',serif;color:#18222c;margin:34px;}
    h1{font-size:21px;margin:0 0 4px;} .sub{color:#5c6f80;margin:0 0 18px;font-size:12px;}
    table{border-collapse:collapse;width:100%;margin:10px 0 20px;}
    th,td{border:1px solid #b9c6d2;padding:6px 9px;text-align:left;vertical-align:top;}
    th{background:#eef2f6;font-size:11px;text-transform:uppercase;letter-spacing:.5px;}
    td.n{text-align:right;font-family:Consolas,monospace;white-space:nowrap;}
    td.n b{font-size:12px;color:#18222c;}
    .lead{background:#e9f8ef;border:1px solid #79c79b;padding:10px 14px;margin:14px 0;}
    .warn{background:#fdf4e3;border:1px solid #d9b36a;padding:10px 14px;margin:14px 0;}
    .sig{display:flex;gap:40px;margin-top:36px;} .sig div{flex:1;border-top:1px solid #18222c;padding-top:6px;font-size:11px;color:#5c6f80;}
    @media print{body{margin:12mm;}}
  </style></head><body>
  <h1>${esc(state.title || 'Свод тендеров')}</h1>
  <p class="sub">Сравнение предложений · сформировано ${new Date().toLocaleString('ru-RU')} · позиций в расчёте: ${T.activeRows}</p>
  <div class="lead">${headerLine}</div>
  <table><tr><th>Секция</th>${cs.map((c) => `<th>${esc(c.name)}</th>`).join('')}</tr>${secRows}
    <tr><th>Итог с доставкой</th>${cs.map((c) => `<th class="n">${fmtMoney(T.per[c.id].total)}</th>`).join('')}</tr>
    <tr><th>Без доставки</th>${cs.map((c) => `<th class="n">${fmtMoney(T.per[c.id].noDel)}</th>`).join('')}</tr></table>
  <table><tr><th>Позиция</th><th>Кол-во</th>${cs.map((c) => `<th>${esc(c.name)}</th>`).join('')}</tr>${posRows}</table>
  ${extended && missingAtLeader.length ? `<div class="warn"><b>Нет у лидера:</b> ${missingAtLeader.map(esc).join(', ')}. По этим позициям закупка у лидера невозможна — требуется решение вручную.</div>` : ''}
  ${cmp.partial.length ? `<div class="warn"><b>Внимание:</b> ${cmp.partial.length} позиц. доступны не у всех контрагентов; прямое сравнение итогов по ним некорректно:<ul>${cmp.partial.map((p) => `<li>${esc(p.name)} — нет у: ${p.missing.map((id) => esc((cs.find((c) => c.id === id) || {}).name || id)).join(',')}</li>`).join('')}</ul></div>` : ''}
  <div class="sig"><div>Подпись / дата</div><div>Согласовано / дата</div></div>
  </body></html>`;
}

export function openReport(state) {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write(buildReportHTML(state, totals(state)));
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 350);
  return true;
}

// Скачивание отчёта как standalone HTML-файла
export function downloadReportHTML(state, filename) {
  const html = buildReportHTML(state, totals(state));
  const blob = new Blob([html], { type: 'text/html; charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}