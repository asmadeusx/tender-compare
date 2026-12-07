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

// Чистая функция: state → docDefinition. Тестируется в Node без браузера.
export function buildPdfDoc(state, T = totals(state)) {
  const cs = state.contractors || [];
  const cmp = comparison(state);
  const rows = (state.positions || []).filter((p) => (p.qty || 0) > 0);
  const many = cs.length > 4;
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
  const posBody = [
    [{ text: 'Позиция', style: 'th' }, { text: 'Кол-во', style: 'th' }, ...cs.map((c) => ({ text: c.name, style: 'th' }))],
    ...rows.map((p) => [
      { text: p.name + (p.group_id ? ` (аналог ${p.group_id})` : '') },
      { text: `${p.qty} ${p.unit || ''}`.trim(), alignment: 'right' },
      ...cs.map((c) => {
        const o = p.offers?.[c.id];
        return o ? money(o.price * p.qty * (p.section === 'discounts' ? -1 : 1)) : { text: '—', alignment: 'right' };
      })
    ])
  ];

  const lead = {
    table: {
      widths: ['*'],
      body: [[{
        fillColor: '#e9f8ef', margin: [8, 6, 8, 6],
        text: [
          { text: 'Лидер: ', bold: true },
          `${T.leader?.name || '—'} — ${fmtMoney(T.leader ? T.per[T.leader.id].total : 0)} с доставкой. `,
          { text: 'Экономия относительно худшего: ', bold: true },
          `${fmtMoney(T.savings)} (${fmtPct(T.savingsPct)}). `,
          { text: 'Смешанная корзина: ', bold: true },
          `${fmtMoney(T.mixed.total)} (${T.mixed.orders} заказ(а)).`
        ]
      }]]
    },
    layout: boxLayout('#79c79b'),
    margin: [0, 0, 0, 12]
  };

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
    { text: `Сравнение предложений · сформировано ${new Date().toLocaleString('ru-RU')} · позиций в расчёте: ${T.activeRows}`, style: 'sub' },
    lead,
    { table: { headerRows: 1, widths: widths(cs.length), body: secBody }, layout: 'lightHorizontalLines', margin: [0, 0, 0, 12] },
    { table: { headerRows: 1, widths: ['*', 'auto', ...Array(cs.length).fill('auto')], body: posBody }, layout: 'lightHorizontalLines', margin: [0, 0, 0, 12] },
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

export async function downloadReportPDF(state, filename) {
  const pdfMake = await ensurePdfMake();
  pdfMake.createPdf(buildPdfDoc(state)).download(filename);
}
