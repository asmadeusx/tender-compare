// PDF-отчёт по тендеру: клиентский pdfmake (vendored, офлайн, кириллица Roboto).
// Структура зеркалит buildReportHTML из report.js.
import { totals, comparison, sectionSum, SECTIONS } from './calc.js';
import { fmtMoney, fmtPct } from './ui-logic.js';

const SRC_PDFMAKE = 'assets/pdfmake/pdfmake.min.js';
const SRC_VFS = 'assets/pdfmake/vfs_fonts.js';
let pdfMakePromise = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Не удалось загрузить ' + src));
    document.head.appendChild(s);
  });
}

// Ленивая загрузка вендоренного pdfmake: только при первом запросе PDF.
export function ensurePdfMake() {
  if (window.pdfMake && window.pdfMake.vfs) return Promise.resolve(window.pdfMake);
  if (!pdfMakePromise) {
    pdfMakePromise = loadScript(SRC_PDFMAKE)
      .then(() => loadScript(SRC_VFS))
      .then(() => {
        if (!window.pdfMake || !window.pdfMake.vfs) throw new Error('pdfmake не инициализирован');
        return window.pdfMake;
      })
      .catch((e) => { pdfMakePromise = null; throw e; });
  }
  return pdfMakePromise;
}

// Чистая функция: state → docDefinition.
// opts.extended = true → «расширенный» вид: закупаем целиком у лидера,
// в его колонке печатаются фактические наименования товаров; проигравшие — только цены.
export function buildPdfDoc(state, T = totals(state), opts = {}) {
  const cs = state.contractors || [];
  const cmp = comparison(state);
  const rows = (state.positions || []).filter((p) => (p.qty || 0) > 0);
  const many = cs.length > 4;
  const extended = opts.extended === true;
  const leaderId = extended ? T.leader?.id : null;
  const money = (v) => ({ text: fmtMoney(v), alignment: 'right' });
  const widths = (n) => ['*', ...Array(n).fill('auto')];
  const boxLayout = (line) => ({
    hLineWidth: () => 0.5, vLineWidth: () => 0.5,
    hLineColor: () => line, vLineColor: () => line
  });

  const secBody = [
    [{ text: 'Секция', style: 'th' }, ...cs.map((c) => ({ text: c.name, style: 'th' }))],
    ...SECTIONS.map((s) => [s.name, ...cs.map((c) => money(sectionSum(state, s.id, c.id)))]),
    [{ text: 'Итог с доставкой', bold: true }, ...cs.map((c) => ({ text: fmtMoney(T.per[c.id]?.total || 0), alignment: 'right', bold: true }))],
    [{ text: 'Без доставки', bold: true }, ...cs.map((c) => ({ text: fmtMoney(T.per[c.id]?.noDel || 0), alignment: 'right', bold: true }))]
  ];

  // В расширенном виде колонке лидера даём '*' (наименования длинные), остальным 'auto'.
  const posWidths = ['*', 'auto', ...cs.map((c) => (extended && c.id === leaderId ? '*' : 'auto'))];
  const posBody = [
    [{ text: 'Позиция', style: 'th' }, { text: 'Кол-во', style: 'th' },
      ...cs.map((c) => ({ text: c.name + (extended && c.id === leaderId ? ' — закупка' : ''), style: 'th' }))],
    ...rows.map((p) => [
      { text: p.name + (p.group_id ? ` (аналог ${p.group_id})` : '') },
      { text: `${p.qty} ${p.unit || ''}`.trim(), alignment: 'right' },
      ...cs.map((c) => {
        const o = p.offers?.[c.id];
        if (!o) return { text: '—', alignment: 'right' };
        const sum = o.price * p.qty * (p.section === 'discounts' ? -1 : 1);
        if (extended && c.id === leaderId) {
          return {
            text: [
              { text: o.name + '\n', fontSize: many ? 6.5 : 8, color: '#5c6f80' },
              { text: fmtMoney(sum) }
            ],
            alignment: 'right'
          };
        }
        return money(sum);
      })
    ])
  ];

  const leadText = extended
    ? [
        { text: 'Закупка целиком у лидера: ', bold: true },
        `${T.leader?.name || '—'} — ${fmtMoney(T.leader ? T.per[T.leader.id].total : 0)} с доставкой. `,
        { text: 'Наименования товаров лидера указаны в его колонке ниже; остальные колонки — для сравнения цен.', color: '#5c6f80', fontSize: many ? 7 : 8 }
      ]
    : [
        { text: 'Лидер: ', bold: true },
        `${T.leader?.name || '—'} — ${fmtMoney(T.leader ? T.per[T.leader.id].total : 0)} с доставкой. `,
        { text: 'Экономия относительно худшего: ', bold: true },
        `${fmtMoney(T.savings)} (${fmtPct(T.savingsPct)}). `,
        { text: 'Смешанная корзина: ', bold: true },
        `${fmtMoney(T.mixed.total)} (${T.mixed.orders} заказ(а)).`
      ];

  const lead = {
    table: {
      widths: ['*'],
      body: [[{ fillColor: '#e9f8ef', margin: [8, 6, 8, 6], text: leadText }]]
    },
    layout: boxLayout('#79c79b'),
    margin: [0, 0, 0, 12]
  };

  // Позиции, которых нет у лидера: единственная логистическая подсказка в расширенном виде.
  const missingAtLeader = extended ? rows.filter((p) => !p.offers?.[leaderId]).map((p) => p.name) : [];
  const leaderGap = missingAtLeader.length ? {
    table: {
      widths: ['*'],
      body: [[{
        fillColor: '#fdf4e3', margin: [8, 6, 8, 6],
        text: [
          { text: 'Нет у лидера: ', bold: true },
          `${missingAtLeader.join(', ')}. По этим позициям закупка у лидера невозможна — требуется решение вручную.`
        ]
      }]]
    },
    layout: boxLayout('#d9b36a'),
    margin: [0, 0, 0, 12]
  } : null;

  const warn = cmp.partial.length ? {
    table: {
      widths: ['*'],
      body: [[{
        fillColor: '#fdf4e3', margin: [8, 6, 8, 6],
        stack: [
          { text: [{ text: 'Внимание: ', bold: true }, `${cmp.partial.length} позиц. доступны не у всех контрагентов; прямое сравнение итогов по ним некорректно:`] },
          { ul: cmp.partial.map((p) => `${p.name} — нет у: ${p.missing.map((id) => (cs.find((c) => c.id === id) || {}).name || id).join(', ')}`), margin: [0, 4, 0, 0] }
        ]
      }]]
    },
    layout: boxLayout('#d9b36a'),
    margin: [0, 0, 0, 12]
  } : null;

  const sig = {
    table: { widths: ['*', '*'], body: [[{ text: 'Подпись / дата', style: 'sig' }, { text: 'Согласовано / дата', style: 'sig' }]] },
    layout: {
      hLineWidth: (i) => (i === 0 ? 0.7 : 0), vLineWidth: () => 0,
      hLineColor: () => '#18222c',
      paddingLeft: () => 0, paddingRight: () => 12, paddingTop: () => 6, paddingBottom: () => 0
    },
    margin: [0, 24, 0, 0]
  };

  const content = [
    { text: state.title || 'Свод тендеров', style: 'h1' },
    { text: `Сравнение предложений · сформировано ${new Date().toLocaleString('ru-RU')} · позиций в расчёте: ${T.activeRows}${extended ? ' · вид: расширенный' : ''}`, style: 'sub' },
    lead,
    { table: { headerRows: 1, widths: widths(cs.length), body: secBody }, layout: 'lightHorizontalLines', margin: [0, 0, 0, 12] },
    { table: { headerRows: 1, widths: posWidths, body: posBody }, layout: 'lightHorizontalLines', margin: [0, 0, 0, 12] },
    leaderGap,
    warn,
    sig
  ].filter(Boolean);

  return {
    pageSize: 'A4',
    pageOrientation: many ? 'landscape' : 'portrait',
    pageMargins: [34, 34, 34, 40],
    info: { title: state.title || 'Свод тендеров' },
    footer: (currentPage, pageCount) => ({ text: `${currentPage} / ${pageCount}`, alignment: 'center', fontSize: 8, color: '#5c6f80', margin: [0, 10, 0, 0] }),
    content,
    styles: {
      h1: { fontSize: 18, bold: true, margin: [0, 0, 0, 4] },
      sub: { fontSize: 9, color: '#5c6f80', margin: [0, 0, 0, 10] },
      th: { bold: true, fontSize: 8, fillColor: '#eef2f6', color: '#18222c' },
      sig: { fontSize: 8, color: '#5c6f80' }
    },
    defaultStyle: { font: 'Roboto', fontSize: many ? 7.5 : 9, color: '#18222c' }
  };
}

// Тонкая обёртка: вид читается из localStorage, геометрия — только из buildPdfDoc.
export async function downloadReportPDF(state, filename) {
  const extended = localStorage.getItem('reportMode') === 'extended';
  const doc = buildPdfDoc(state, totals(state), { extended });
  await ensurePdfMake();
  window.pdfMake.createPdf(doc).download(filename);
}