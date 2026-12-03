// Чистая расчётная логика: без DOM, без сети, только математика по состоянию.

export const SECTIONS = [
  { id: 'components', name: 'Комплектующие' },
  { id: 'software', name: 'ПО' },
  { id: 'peripherals', name: 'Периферия' },
  { id: 'services', name: 'Услуги' },
  { id: 'discounts', name: 'Скидки' }
];

const round2 = (x) => Math.round(x * 100) / 100;

export function rowCalc(position, contractors) {
  const isDiscount = position.section === 'discounts';
  const active = (position.qty || 0) > 0;
  const entries = contractors
    .map((ctr) => ({ cid: ctr.id, offer: position.offers?.[ctr.id] }))
    .filter((e) => e.offer);
  // У скидки цена 0 валидна (скидки нет); у обычных позиций 0 = «цена не указана».
  const valid = entries.filter((e) => (isDiscount ? e.offer.price >= 0 : e.offer.price > 0));

  let min = Infinity;
  let max = -Infinity;
  for (const e of valid) {
    min = Math.min(min, e.offer.price);
    max = Math.max(max, e.offer.price);
  }
  const target = isDiscount ? max : min;
  const best = valid.length ? valid.filter((e) => e.offer.price === target).map((e) => e.cid) : [];

  return {
    active,
    isDiscount,
    missingOffer: entries.length < contractors.length,
    noPrice: active && !isDiscount && entries.some((e) => e.offer.price <= 0),
    validCount: valid.length,
    min: Number.isFinite(min) ? min : 0,
    max: Number.isFinite(max) ? max : 0,
    best,
    spreadPct: active && !isDiscount && valid.length > 1 && min !== max && min > 0
      ? ((max - min) / min) * 100
      : 0
  };
}

export function totals(state) {
  const contractors = state.contractors || [];
  const per = {};
  for (const ctr of contractors) per[ctr.id] = { total: 0, delivery: 0, discount: 0, wins: 0 };

  let mixedTotal = 0;
  const mixedSources = new Set();
  let activeRows = 0;

  for (const p of state.positions || []) {
    const rc = rowCalc(p, contractors);
    const sign = rc.isDiscount ? -1 : 1;
    if (rc.active && rc.validCount > 0) activeRows++;

    for (const ctr of contractors) {
      const o = p.offers?.[ctr.id];
      if (!o) continue;
      per[ctr.id].total += (p.qty || 0) * o.price * sign;
      if (p.delivery) per[ctr.id].delivery += (p.qty || 0) * o.price;
      if (rc.isDiscount) per[ctr.id].discount += (p.qty || 0) * o.price;
      // «Победа» в позиции — строго лучшее предложение; ничья не засчитывается.
      if (rc.active && rc.validCount > 1 && rc.min !== rc.max &&
          o.price === (rc.isDiscount ? rc.max : rc.min)) per[ctr.id].wins++;
    }

    // Смешанная корзина: лучшее предложение по каждой позиции; при ничьей — первый по порядку.
    if (rc.active && rc.best.length) {
      const cid = rc.best[0];
      mixedTotal += (p.qty || 0) * p.offers[cid].price * sign;
      mixedSources.add(cid);
    }
  }

  for (const ctr of contractors) {
    per[ctr.id].total = round2(per[ctr.id].total);
    per[ctr.id].delivery = round2(per[ctr.id].delivery);
    per[ctr.id].discount = round2(per[ctr.id].discount);
    per[ctr.id].noDel = round2(per[ctr.id].total - per[ctr.id].delivery);
  }

  const sorted = [...contractors].sort((a, b) => per[a.id].total - per[b.id].total);
  const leader = sorted[0] || null;
  const worst = sorted.length > 1 ? sorted[sorted.length - 1] : null;
  const savings = leader && worst ? round2(per[worst.id].total - per[leader.id].total) : 0;

  return {
    per,
    activeRows,
    mixed: { total: round2(mixedTotal), orders: mixedSources.size, sources: [...mixedSources] },
    leader,
    worst,
    savings,
    savingsPct: worst && per[worst.id].total > 0 ? (savings / per[worst.id].total) * 100 : 0,
    sortedIds: sorted.map((ctr) => ctr.id)
  };
}

export function sectionSum(state, section, cid) {
  const sign = section === 'discounts' ? -1 : 1;
  return round2((state.positions || [])
    .filter((p) => p.section === section)
    .reduce((s, p) => {
      const o = p.offers?.[cid];
      return s + (o ? (p.qty || 0) * o.price * sign : 0);
    }, 0));
}