import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDemoState } from '../js/demo-data.js';
import { fmtMoney, fmtPct, rowMatches, rowPassesFilter, visiblePositions, sortPositions, groupBySection, minPrice } from '../js/ui-logic.js';

const s = makeDemoState();
const cs = s.contractors;
const byId = (id) => s.positions.find((p) => p.id === id);

test('fmtMoney: ru-формат с рублём', () => {
  assert.equal(fmtMoney(103286), '103 286 ₽');
  assert.equal(fmtMoney(0), '0 ₽');
});

test('fmtPct: запятая и один знак', () => {
  assert.equal(fmtPct(6.4669), '6,5%');
});

test('rowMatches: поиск по названию позиции и по артикулу предложения', () => {
  assert.equal(rowMatches(byId('p04'), cs, 'процессор'), true);
  assert.equal(rowMatches(byId('p04'), cs, '5444946'), true);
  assert.equal(rowMatches(byId('p04'), cs, 'монитор'), false);
});

test('rowPassesFilter: spread / partial / active / noprice', () => {
  assert.equal(rowPassesFilter(byId('p04'), cs, 'spread'), true);
  assert.equal(rowPassesFilter(byId('p16'), cs, 'partial'), true);
  assert.equal(rowPassesFilter(byId('p13'), cs, 'active'), false);
  assert.equal(rowPassesFilter(byId('p13'), cs, 'noprice'), false);
});

test('visiblePositions: поиск и фильтр комбинируются', () => {
  const v = visiblePositions(s, { query: 'кулер', filter: 'partial' });
  assert.deepEqual(v.map((p) => p.id), ['p16']);
});

test('sortPositions: по расхождению убывает, по порядку растёт ord', () => {
  const bySpread = sortPositions(s.positions, cs, 'spread');
  assert.equal(bySpread[0].id, 'p20'); // клавиатура 1099 vs 580 = 89,5% — максимум
  const byOrd = sortPositions([...s.positions].reverse(), cs, 'ord');
  assert.equal(byOrd[0].id, 'p01');
});

test('groupBySection + minPrice', () => {
  const g = groupBySection(s.positions);
  assert.equal(g.get('components').length, 16);
  assert.equal(minPrice(byId('p04'), cs), 13900);
});