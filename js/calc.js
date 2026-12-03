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

// ---------- Строки расчёта: позиции и группы аналогов ----------
// Группа — позиции с одинаковым group_id. Скидки не группируются никогда.
// Группа из одной позиции вырождается в обычную позицию.
export function collectLines(state) {
  const byGroup = new Map();
  const lines = [];
  for (const p of state.positions || []) {
    const gid = p.group_id;
    if (gid && p.section !== 'discounts') {
      if (!byGroup.has(gid)) {
        const line = { kind: 'group', groupId: gid, positions: [] };
        byGroup.set(gid, line);
        lines.push(line);
      }
      byGroup.get(gid).positions.push(p);
    } else {
      lines.push({ kind: 'position', position: p });
    }
  }
  return lines.map((l) =>
    l.kind === 'group' && l.positions.length === 1 ? { kind: 'position', position: l.positions[0] } : l
  );
}

// Значение одной позиции для контрагента, со знаком:
// товары/услуги положительные, скидки отрицательные. null = нет валидного предложения.
function positionValue(p, cid) {
  const o = p.offers?.[cid];
  if (!o || (p.qty || 0) <= 0) return null;
  if (p.section === 'discounts') return o.price >= 0 ? -((p.qty || 0) * o.price) : null;
  return o.price > 0 ? (p.qty || 0) * o.price : null;
}

// Значение строки для контрагента: у группы — минимум по аналогам.
export function lineValue(line, cid) {
  if (line.kind === 'position') return positionValue(line.position, cid);
  let best = null;
  for (const p of line.positions) {
    const v = positionValue(p, cid);
    if (v !== null && (best === null || v < best)) best = v;
  }
  return best;
}

function lineDelivery(line) {
  if (line.kind === 'position') return !!line.position.delivery;
  return line.positions.every((p) => !!p.delivery);
}

export function totals(state) {
  const contractors = state.contractors || [];
  const per = {};
  for (const ctr of contractors) per[ctr.id] = { total: 0, delivery: 0, discount: 0, wins: 0 };

  let mixedTotal = 0;
  const mixedSources = new Set();
  let activeRows = 0;

  for (const line of collectLines(state)) {
    const vals = contractors
      .map((ctr) => ({ cid: ctr.id, v: lineValue(line, ctr.id) }))
      .filter((x) => x.v !== null);
    if (vals.length === 0) continue;
    activeRows++;

    const del = lineDelivery(line);
    for (const { cid, v } of vals) {
      per[cid].total += v;
      if (del && v > 0) per[cid].delivery += v;
      if (v < 0) per[cid].discount += -v; // храним скидку положительной
    }

    // Победа — строгий минимум строки; ничья не засчитывается.
    const min = Math.min(...vals.map((x) => x.v));
    const winners = vals.filter((x) => x.v === min);
    if (vals.length > 1 && winners.length === 1) per[winners[0].cid].wins++;

    // Смешанная корзина: минимум строки; при ничьей — первый по порядку контрагентов.
    const pick = vals.find((x) => x.v === min);
    mixedTotal += pick.v;
    mixedSources.add(pick.cid);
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

// Сводка по группам — для будущего API /api/groups и для UI.
export function groupCalc(state) {
  const contractors = state.contractors || [];
  const groups = [];
  for (const line of collectLines(state)) {
    if (line.kind !== 'group') continue;
    const perC = {};
    const vals = [];
    for (const ctr of contractors) {
      const v = lineValue(line, ctr.id);
      perC[ctr.id] = v;
      if (v !== null) vals.push({ cid: ctr.id, v });
    }
    let best = null;
    if (vals.length) {
      const min = Math.min(...vals.map((x) => x.v));
      const pick = vals.find((x) => x.v === min);
      best = { cid: pick.cid, total: pick.v };
    }
    groups.push({
      id: line.groupId,
      positionIds: line.positions.map((p) => p.id),
      names: line.positions.map((p) => p.name),
      per: perC,
      best
    });
  }
  return groups;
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

// Расширенное сравнение: общие vs частичные позиции (группы внутри считаются сами).
export function comparison(state) {
  const contractors = state.contractors || [];
  const common = [];
  const partial = [];

  for (const p of state.positions || []) {
    const rc = rowCalc(p, contractors);
    if (!rc.active || rc.validCount === 0) continue;
    if (rc.missingOffer) {
      partial.push({
        id: p.id,
        name: p.name,
        section: p.section,
        qty: p.qty,
        available: contractors.filter((ctr) => p.offers?.[ctr.id]).map((ctr) => ctr.id),
        missing: contractors.filter((ctr) => !p.offers?.[ctr.id]).map((ctr) => ctr.id)
      });
    } else {
      common.push(p);
    }
  }

  const commonTotals = totals({ contractors, positions: common });
  const fullTotals = totals(state);

  return {
    common: {
      positions: common,
      totals: commonTotals.per,
      leader: commonTotals.leader,
      worst: commonTotals.worst,
      savings: commonTotals.savings,
      savingsPct: commonTotals.savingsPct
    },
    partial,
    full: {
      totals: fullTotals.per,
      leader: fullTotals.leader,
      worst: fullTotals.worst,
      savings: fullTotals.savings,
      savingsPct: fullTotals.savingsPct
    }
  };
}