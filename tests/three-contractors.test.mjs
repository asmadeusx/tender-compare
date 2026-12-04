import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDemoState, makeThreeContractorState } from '../js/demo-data.js';
import { totals, comparison, rowCalc } from '../js/calc.js';

const three = makeThreeContractorState();
const T3 = totals(three);

test('три контрагента: итоги DNS/CITILINK не меняются от добавления третьего', () => {
  const T2 = totals(makeDemoState());
  assert.equal(T3.per['c-dns'].total, T2.per['c-dns'].total);
  assert.equal(T3.per['c-cit'].total, T2.per['c-cit'].total);
  assert.equal(T3.per['c-dns'].total, 103286);
  assert.equal(T3.per['c-cit'].total, 97328);
});

test('три контрагента: итог Online-Trade = сумма его четырёх предложений', () => {
  assert.equal(T3.per['c-ot'].total, 3500 + 13500 + 8500 + 550);
});

test('три контрагента: смешанная корзина дешевле и с тремя источниками', () => {
  assert.equal(T3.mixed.total, 93673); // 94452 - 150 - 400 - 199 - 30
  assert.equal(T3.mixed.orders, 3);
  assert.deepEqual([...T3.mixed.sources].sort(), ['c-cit', 'c-dns', 'c-ot']);
});

test('три контрагента: победы перераспределяются (DNS 7, CIT 9, OT 4)', () => {
  assert.equal(T3.per['c-dns'].wins, 7);
  assert.equal(T3.per['c-cit'].wins, 9);
  assert.equal(T3.per['c-ot'].wins, 4);
});

test('comparison: частичные позиции знают всех троих (available/missing)', () => {
  const cmp = comparison(three);
  const p01 = cmp.partial.find((x) => x.id === 'p01');
  assert.ok(p01);
  assert.deepEqual(p01.available, ['c-dns', 'c-cit']);
  assert.deepEqual(p01.missing, ['c-ot']);
});

test('rowCalc: отсутствие предложения у третьего = missingOffer', () => {
  const p01 = three.positions.find((x) => x.id === 'p01');
  assert.equal(rowCalc(p01, three.contractors).missingOffer, true);
});

test('масштаб: 50 контрагентов × 500 позиций считаются корректно', () => {
  const contractors = Array.from({ length: 50 }, (_, i) => ({ id: 'c' + i, name: 'C' + i }));
  const positions = Array.from({ length: 500 }, (_, p) => ({
    id: 'p' + p,
    section: 'components',
    name: 'Товар ' + p,
    qty: 1,
    unit: 'шт',
    delivery: false,
    offers: Object.fromEntries(contractors.map((c, i) => [c.id, { name: 'x', art: '', url: '', price: 100 + p + i }]))
  }));
  const T = totals({ contractors, positions });
  const base = 500 * 100 + (499 * 500) / 2; // 174750
  assert.equal(T.per['c0'].total, base);
  assert.equal(T.per['c49'].total, base + 500 * 49);
  assert.equal(T.mixed.total, base);
  assert.equal(T.mixed.orders, 1);
  assert.equal(T.activeRows, 500);
});