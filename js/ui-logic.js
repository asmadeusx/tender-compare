// Чистые помощники UI: формат, поиск, фильтры, сортировка, группировка по секциям.
import { rowCalc, SECTIONS } from './calc.js';

export const fmtMoney = (n) => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 }).replace(/[\u00A0\u202F]/g, ' ') + ' ₽';
export const fmtPct = (n) => (Number(n) || 0).toFixed(1).replace('.', ',') + '%';
export const sectionName = (id) => (SECTIONS.find((s) => s.id === id) || { name: id }).name;

export const minPrice = (p, contractors) => {
  let m = Infinity;
  for (const c of contractors) { const o = p.offers?.[c.id]; if (o && o.price > 0) m = Math.min(m, o.price); }
  return m;
};

export function rowMatches(p, contractors, q) {
  if (!q) return true;
  const s = q.toLowerCase();
  if (p.name.toLowerCase().includes(s)) return true;
  return contractors.some((c) => {
    const o = p.offers?.[c.id];
    return o && ((o.name || '').toLowerCase().includes(s) || (o.art || '').toLowerCase().includes(s));
  });
}

export function rowPassesFilter(p, contractors, filter) {
  const rc = rowCalc(p, contractors);
  switch (filter) {
    case 'spread': return rc.active && rc.spreadPct > 0;
    case 'noprice': return rc.noPrice;
    case 'partial': return rc.active && rc.missingOffer;
    case 'active': return rc.active;
    default: return true;
  }
}

export function visiblePositions(state, view) {
  return (state.positions || []).filter((p) =>
    rowMatches(p, state.contractors, view.query) && rowPassesFilter(p, state.contractors, view.filter));
}

export function sortPositions(list, contractors, sort) {
  const arr = [...list];
  if (sort === 'name') arr.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  else if (sort === 'spread') arr.sort((a, b) => rowCalc(b, contractors).spreadPct - rowCalc(a, contractors).spreadPct);
  else if (sort === 'price') arr.sort((a, b) => minPrice(a, contractors) - minPrice(b, contractors));
  else arr.sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0));
  return arr;
}

export function groupBySection(list) {
  const map = new Map();
  for (const p of list) {
    if (!map.has(p.section)) map.set(p.section, []);
    map.get(p.section).push(p);
  }
  return map;
}