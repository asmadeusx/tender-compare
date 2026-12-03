import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  searchProducts,
  compareProducts,
  mergeOfferIntoCatalog,
  createProductFromPosition,
  findSimilarProducts
} from '../js/catalog.js';

const demoCatalog = [
  { id: 'p1', name: 'Блок питания Brand1 Model1', art: 'BP001', offers: {} },
  { id: 'p2', name: 'Корпус ZALMAN T8', art: '4738217', offers: {
    'c-dns': { name: 'Корпус ZALMAN T8', art: '4738217', url: 'https://dns/4738217/', lastPrice: 3099, lastSeen: '2026-12-01' }
  }}
];

test('searchProducts: поиск по названию (case-insensitive)', () => {
  const results = searchProducts(demoCatalog, 'блок');
  assert.equal(results.length, 1);
  assert.equal(results[0].id, 'p1');
});

test('searchProducts: поиск по артикулу', () => {
  const results = searchProducts(demoCatalog, '4738217');
  assert.equal(results.length, 1);
  assert.equal(results[0].id, 'p2');
});

test('searchProducts: пустой запрос возвращает все', () => {
  const results = searchProducts(demoCatalog, '');
  assert.equal(results.length, 2);
});

test('compareProducts: точное совпадение по name', () => {
  const a = { name: 'Блок питания', art: '' };
  const b = { name: 'Блок питания', art: 'BP001' };
  const match = compareProducts(a, b);
  assert.equal(match.exact, true);
  assert.equal(match.confidence, 1.0);
});

test('compareProducts: точное совпадение по art', () => {
  const a = { name: 'БП Brand1', art: 'BP001' };
  const b = { name: 'БП Brand2', art: 'BP001' };
  const match = compareProducts(a, b);
  assert.equal(match.exact, true);
  assert.equal(match.confidence, 0.9);
});

test('compareProducts: fuzzy match (одно название содержит другое)', () => {
  const a = { name: 'Блок питания 600W', art: '' };
  const b = { name: 'Блок питания', art: '' };
  const match = compareProducts(a, b);
  assert.equal(match.fuzzy, true);
  assert.ok(match.confidence > 0.5);
});

test('mergeOfferIntoCatalog: обновление существующего предложения', () => {
  const updated = mergeOfferIntoCatalog(demoCatalog, 'p2', 'c-dns', { price: 3200 });
  const p = updated.find((x) => x.id === 'p2');
  assert.equal(p.offers['c-dns'].lastPrice, 3200);
  assert.ok(p.updatedAt);
});

test('mergeOfferIntoCatalog: добавление нового предложения', () => {
  const updated = mergeOfferIntoCatalog(demoCatalog, 'p2', 'c-cit', { name: 'Корпус ZALMAN', price: 3100 });
  const p = updated.find((x) => x.id === 'p2');
  assert.ok(p.offers['c-cit']);
  assert.equal(p.offers['c-cit'].lastPrice, 3100);
});

test('createProductFromPosition: создаёт товар с предложениями', () => {
  const position = {
    id: 'pos1',
    name: 'Процессор Intel i3',
    offers: {
      'c-dns': { name: 'Intel i3-14100', art: '5444946', url: 'https://dns/5444946/', price: 14799 },
      'c-cit': { name: 'Intel i3 14100', art: '2003112', url: 'https://cit/2003112/', price: 13900 }
    }
  };
  const contractors = [{ id: 'c-dns' }, { id: 'c-cit' }];
  const product = createProductFromPosition(position, contractors);
  assert.ok(product.id);
  assert.equal(product.name, 'Процессор Intel i3');
  assert.ok(product.offers['c-dns']);
  assert.ok(product.offers['c-cit']);
  assert.equal(product.offers['c-dns'].lastPrice, 14799);
});

test('findSimilarProducts: находит похожие товары', () => {
  const position = { name: 'Корпус ZALMAN', offers: {} };
  const contractors = [{ id: 'c-dns' }];
  const candidates = findSimilarProducts(demoCatalog, position, contractors);
  assert.ok(candidates.length > 0);
  assert.equal(candidates[0].product.id, 'p2');
  assert.ok(candidates[0].match.confidence > 0.5);
});