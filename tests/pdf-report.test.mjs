import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPdfDoc } from '../js/pdf-report.js';
import { SECTIONS } from '../js/calc.js';

const SEC = SECTIONS[0].id;
const state = {
  title: 'Тестовый тендер',
  contractors: [
    { id: 'c1', name: 'DNS', color: '#ffffff', ord: 0 },
    { id: 'c2', name: 'CITILINK', color: '#000000', ord: 1 }
  ],
  positions: [
    { id: 'p1', section: SEC, name: 'Корпус', qty: 1, unit: 'шт', ord: 0, offers: { c1: { price: 3099 }, c2: { price: 2580 } } },
    { id: 'p2', section: SEC, name: 'Кулер', qty: 2, unit: 'шт', ord: 1, offers: { c1: { price: 399 } } }
  ]
};

test('pdf: docDefinition содержит шапку, секции, позиции и подписи', () => {
  const s = JSON.stringify(buildPdfDoc(state));
  for (const needle of ['Тестовый тендер', 'DNS', 'CITILINK', 'Корпус', 'Кулер', 'Секция', 'Итог с доставкой', 'Без доставки', 'Подпись / дата', 'Согласовано / дата']) {
    assert.ok(s.includes(needle), 'нет строки: ' + needle);
  }
});

test('pdf: предупреждение о частичных позициях есть только когда есть partial', () => {
  assert.ok(JSON.stringify(buildPdfDoc(state)).includes('Внимание'));
  const full = structuredClone(state);
  full.positions[1].offers.c2 = { price: 450 };
  assert.ok(!JSON.stringify(buildPdfDoc(full)).includes('Внимание'));
});

test('pdf: кириллический шрифт Roboto, стили и нумерация страниц', () => {
  const doc = buildPdfDoc(state);
  assert.equal(doc.defaultStyle.font, 'Roboto');
  assert.ok(doc.styles.th && doc.styles.h1 && doc.styles.sig);
  assert.equal(doc.footer(1, 2).text, '1 / 2');
  assert.equal(doc.pageOrientation, 'portrait');
});

test('pdf: больше четырёх контрагентов — landscape', () => {
  const wide = structuredClone(state);
  wide.contractors = [1, 2, 3, 4, 5].map((i) => ({ id: 'c' + i, name: 'C' + i, color: '#000000', ord: i }));
  assert.equal(buildPdfDoc(wide).pageOrientation, 'landscape');
});

test('pdf: пустое состояние не падает и даёт заголовок по умолчанию', () => {
  const doc = buildPdfDoc({ contractors: [], positions: [] });
  assert.equal(doc.content[0].text, 'Свод тендеров');
  assert.ok(JSON.stringify(doc).includes('Секция'));
});