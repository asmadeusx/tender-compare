import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partitionGroups } from '../js/ui-logic.js';

const cs = [{ id: 'a' }, { id: 'b' }];
const off = (p) => ({ name: 'x', art: '', url: '', price: p });
const list = [
  { id: 'p1', section: 'components', name: 'БП1', qty: 1, group_id: 'g1', offers: { a: off(4000), b: off(4100) } },
  { id: 'p2', section: 'components', name: 'БП2', qty: 1, group_id: 'g1', offers: { a: off(4200), b: off(4000) } },
  { id: 'p3', section: 'components', name: 'Соло', qty: 1, offers: { a: off(100) } },
  { id: 'p4', section: 'components', name: 'Один в группе', qty: 1, group_id: 'g2', offers: { a: off(50) } }
];

test('partitionGroups: голова группы с минимумами и лучшим контрагентом', () => {
  const { heads, rows } = partitionGroups(list, cs, new Set());
  assert.equal(heads.size, 1); // g2 из одной позиции — не группа
  assert.equal(heads.get('g1').per.a, 4000);
  assert.equal(heads.get('g1').per.b, 4000);
  assert.equal(heads.get('g1').best, 'a');
  assert.equal(rows.length, 4);
});

test('partitionGroups: свёрнутая группа убирает участников из строк', () => {
  const { rows, collapsedIds } = partitionGroups(list, cs, new Set(['g1']));
  assert.deepEqual(rows.map((p) => p.id), ['p3', 'p4']);
  assert.ok(collapsedIds.has('g1'));
});

test('partitionGroups: контрагент без предложений в группе → null', () => {
  const l = list.map((p) => (p.id === 'p1' || p.id === 'p2') ? { ...p, offers: { b: p.offers.b } } : p);
  const { heads } = partitionGroups(l, cs, new Set());
  assert.equal(heads.get('g1').per.a, null);
});