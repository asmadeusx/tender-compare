import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDemoState } from '../js/demo-data.js';
import { totals, rowCalc, sectionSum, comparison } from '../js/calc.js';

const r2 = (x) => Math.round(x * 100) / 100;
const demo = makeDemoState();
const T = totals(demo);
const byId = (id) => demo.positions.find((p) => p.id === id);

test('итоги с доставкой совпадают с Excel', () => {
  assert.equal(T.per['c-dns'].total, 103286);
  assert.equal(T.per['c-cit'].total, 97328);
});

test('итоги без доставки и сумма доставки', () => {
  assert.equal(T.per['c-dns'].noDel, 102727);
  assert.equal(T.per['c-cit'].noDel, 96678);
  assert.equal(T.per['c-dns'].delivery, 559);
  assert.equal(T.per['c-cit'].delivery, 650);
});

test('суммы по секциям совпадают с подытогами листа', () => {
  assert.equal(sectionSum(demo, 'components', 'c-dns'), 56342);
  assert.equal(sectionSum(demo, 'components', 'c-cit'), 53300);
  assert.equal(sectionSum(demo, 'software', 'c-dns'), 16890);
  assert.equal(sectionSum(demo, 'peripherals', 'c-cit'), 26488);
  assert.equal(sectionSum(demo, 'services', 'c-dns'), 2709);
  assert.equal(sectionSum(demo, 'services', 'c-cit'), 3850);
  assert.equal(sectionSum(demo, 'discounts', 'c-cit'), -3200); // вклад со знаком минус
});

test('лидер, разница и процент экономии', () => {
  assert.equal(T.leader.id, 'c-cit');
  assert.equal(T.savings, 5958);
  assert.equal(r2(T.savingsPct), 5.77);
});

test('смешанная корзина: 94 452 двумя заказами', () => {
  assert.equal(T.mixed.total, 94452);
  assert.equal(T.mixed.orders, 2);
});

test('победы по позициям: DNS 8, CITILINK 12, ничья не засчитана', () => {
  assert.equal(T.per['c-dns'].wins, 8);
  assert.equal(T.per['c-cit'].wins, 12);
  assert.equal(T.activeRows, 22);
});

test('rowCalc: расхождение и флаги строки «Процессор»', () => {
  const rc = rowCalc(byId('p04'), demo.contractors);
  assert.equal(r2(rc.spreadPct), 6.47);
  assert.deepEqual(rc.best, ['c-cit']);
  assert.equal(rc.missingOffer, false);
  assert.equal(rc.noPrice, false);
});

test('rowCalc: пустая ячейка DNS у кулера 80 мм = нет предложения', () => {
  const rc = rowCalc(byId('p16'), demo.contractors);
  assert.equal(rc.missingOffer, true);
  assert.equal(rc.validCount, 1);
  assert.deepEqual(rc.best, ['c-cit']);
});

test('rowCalc: qty=0 не участвует в расчёте', () => {
  const rc = rowCalc(byId('p13'), demo.contractors);
  assert.equal(rc.active, false);
  assert.equal(rc.spreadPct, 0);
});

test('comparison: разделяет позиции на общие и частичные', () => {
  const cmp = comparison(demo);
  assert.ok(cmp.common.positions.length > 0);
  assert.ok(cmp.partial.length > 0);
  // Кулер 80 мм — частичный (нет у DNS)
  const p16 = cmp.partial.find((p) => p.id === 'p16');
  assert.ok(p16);
  assert.deepEqual(p16.available, ['c-cit']);
  assert.deepEqual(p16.missing, ['c-dns']);
});

test('comparison: итоги по общим позициям корректны', () => {
  const cmp = comparison(demo);
  // Общие позиции не включают p16 (кулер 80 мм)
  assert.equal(cmp.common.positions.find((p) => p.id === 'p16'), undefined);
  // Итоги по общим отличаются от полных (разница в 450₽ у CITILINK)
  assert.equal(cmp.common.totals['c-cit'].total, 96878); // 97328 - 450
});

test('comparison: полные корзины совпадают с totals()', () => {
  const cmp = comparison(demo);
  assert.equal(cmp.full.totals['c-dns'].total, 103286);
  assert.equal(cmp.full.totals['c-cit'].total, 97328);
});