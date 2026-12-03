import { test } from 'node:test';
import assert from 'node:assert/strict';
import { totals, groupCalc, collectLines } from '../js/calc.js';

const C = [{ id: 'c-dns', name: 'DNS' }, { id: 'c-cit', name: 'CIT' }];
const off = (price) => ({ name: 'x', art: '', url: '', price });

function stateWithGroups() {
  return {
    contractors: C,
    positions: [
      { id: 'a1', section: 'components', name: 'БП Brand1', qty: 1, unit: 'шт', delivery: false, group_id: 'g1',
        offers: { 'c-dns': off(4000), 'c-cit': off(4100) } },
      { id: 'a2', section: 'components', name: 'БП Brand2', qty: 1, unit: 'шт', delivery: false, group_id: 'g1',
        offers: { 'c-dns': off(4200), 'c-cit': off(4000) } },
      { id: 's1', section: 'services', name: 'Доставка', qty: 1, unit: 'усл.', delivery: true,
        offers: { 'c-dns': off(559), 'c-cit': off(650) } }
    ]
  };
}

test('collectLines: два аналога схлопываются в одну строку группы', () => {
  const lines = collectLines(stateWithGroups());
  assert.equal(lines.length, 2);
  const g = lines.find((l) => l.kind === 'group');
  assert.equal(g.positions.length, 2);
});

test('группа: итог контрагента = минимум по аналогам', () => {
  const T = totals(stateWithGroups());
  assert.equal(T.per['c-dns'].total, 4000 + 559);
  assert.equal(T.per['c-cit'].total, 4000 + 650);
});

test('группа: ничья в группе не даёт победы, доставка даёт', () => {
  const T = totals(stateWithGroups());
  assert.equal(T.per['c-dns'].wins, 1);   // доставка 559 < 650
  assert.equal(T.per['c-cit'].wins, 0);   // в группе ничья 4000 = 4000
});

test('группа: смешанная корзина берёт лучшую пару внутри группы', () => {
  const T = totals(stateWithGroups());
  assert.equal(T.mixed.total, 4000 + 559);
});

test('группа из одной позиции = обычная позиция', () => {
  const s = stateWithGroups();
  s.positions[1].group_id = 'g2';
  const T = totals(s);
  assert.equal(T.per['c-dns'].total, 4000 + 4200 + 559);
});

test('скидки не группируются даже при наличии group_id', () => {
  const s = stateWithGroups();
  s.positions.push({ id: 'd1', section: 'discounts', name: 'Скидка', qty: 1, unit: '—', group_id: 'g1',
    offers: { 'c-cit': off(1000) } });
  const g = collectLines(s).find((l) => l.kind === 'group');
  assert.equal(g.positions.length, 2);
  const T = totals(s);
  assert.equal(T.per['c-cit'].total, 4000 + 650 - 1000);
});

test('группа: qty учитывается через сумму строки (qty * price)', () => {
  const s = stateWithGroups();
  s.positions[0].qty = 2;
  s.positions[0].offers['c-dns'].price = 2000; // строка 4000
  s.positions[0].offers['c-cit'].price = 2500; // строка 5000
  const T = totals(s);
  assert.equal(T.per['c-dns'].total, 4000 + 559); // min(4000, 4200)
  assert.equal(T.per['c-cit'].total, 4000 + 650); // min(5000, 4000)
});

test('groupCalc: сводка для API', () => {
  const groups = groupCalc(stateWithGroups());
  assert.equal(groups.length, 1);
  assert.equal(groups[0].id, 'g1');
  assert.deepEqual(groups[0].positionIds, ['a1', 'a2']);
  assert.equal(groups[0].per['c-dns'], 4000);
  assert.equal(groups[0].per['c-cit'], 4000);
  assert.equal(groups[0].best.cid, 'c-dns'); // ничья → первый по порядку
});

test('контрагент без предложений во всей группе → null, а не 0', () => {
  const s = stateWithGroups();
  s.positions[0].offers = { 'c-cit': off(4100) };
  s.positions[1].offers = { 'c-cit': off(4000) };
  const groups = groupCalc(s);
  assert.equal(groups[0].per['c-dns'], null);
  const T = totals(s);
  assert.equal(T.per['c-dns'].total, 559); // осталась только доставка
});