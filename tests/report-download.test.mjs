import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReportHTML } from '../js/report.js';
import { totals } from '../js/calc.js';

const demoState = {
  title: 'Тестовый тендер',
  contractors: [
    { id: 'c-dns', name: 'DNS' },
    { id: 'c-cit', name: 'CITILINK' }
  ],
  positions: [
    {
      id: 'p1',
      name: 'Корпус',
      qty: 1,
      unit: 'шт',
      section: 'components',
      offers: {
        'c-dns': { price: 3099 },
        'c-cit': { price: 2580 }
      }
    }
  ]
};

test('buildReportHTML: содержит заголовок и секции', () => {
  const html = buildReportHTML(demoState, totals(demoState));
  assert.match(html, /Тестовый тендер/);
  assert.match(html, /DNS/);
  assert.match(html, /CITILINK/);
  assert.match(html, /Корпус/);
});

test('buildReportHTML: CSS инлайнится в <style>', () => {
  const html = buildReportHTML(demoState, totals(demoState));
  assert.match(html, /<style>/);
  assert.match(html, /@media print/);
  assert.match(html, /font-family/);
});

test('buildReportHTML: пустое состояние не падает', () => {
  const empty = { contractors: [], positions: [] };
  const html = buildReportHTML(empty, totals(empty));
  assert.match(html, /<!DOCTYPE html>/);
  assert.match(html, /<\/html>/);
});