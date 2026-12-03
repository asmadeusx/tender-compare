// Чистая логика каталога товаров: поиск, сравнение, merge.
// Без DOM, без сети, без БД — только математика над данными.

const r2 = (x) => Math.round(x * 100) / 100;

// Поиск товаров по name/art (case-insensitive, partial match)
export function searchProducts(catalog, query) {
  if (!query || !query.trim()) return catalog;
  const q = query.trim().toLowerCase();
  return catalog.filter((p) =>
    p.name.toLowerCase().includes(q) ||
    (p.art && p.art.toLowerCase().includes(q))
  );
}

// Сравнение двух товаров: насколько они похожи (для подтверждения перед сохранением)
export function compareProducts(a, b) {
  const nameMatch = a.name.toLowerCase() === b.name.toLowerCase();
  const artMatch = a.art && b.art && a.art === b.art;
  const fuzzyMatch = !artMatch && (
    a.name.toLowerCase().includes(b.name.toLowerCase()) ||
    b.name.toLowerCase().includes(a.name.toLowerCase())
  );
  return {
    exact: nameMatch || artMatch,
    fuzzy: fuzzyMatch,
    confidence: nameMatch ? 1.0 : (artMatch ? 0.9 : (fuzzyMatch ? 0.6 : 0))
  };
}

// Merge: объединяем новое предложение с существующим товаром в каталоге.
// Если у товара уже есть предложение от этого контрагента — обновляем last_price/last_seen.
// Если нет — добавляем новое предложение.
export function mergeOfferIntoCatalog(catalog, productId, contractorId, offer) {
  const updated = catalog.map((p) => {
    if (p.id !== productId) return p;
    const existingOffer = p.offers?.[contractorId];
    if (existingOffer) {
      // Обновляем существующее предложение
      return {
        ...p,
        offers: {
          ...p.offers,
          [contractorId]: {
            ...existingOffer,
            lastPrice: offer.price || existingOffer.lastPrice,
            lastSeen: new Date().toISOString()
          }
        },
        updatedAt: new Date().toISOString()
      };
    } else {
      // Добавляем новое предложение
      return {
        ...p,
        offers: {
          ...(p.offers || {}),
          [contractorId]: {
            name: offer.name || p.name,
            art: offer.art || '',
            url: offer.url || '',
            lastPrice: offer.price || 0,
            lastSeen: new Date().toISOString()
          }
        },
        updatedAt: new Date().toISOString()
      };
    }
  });
  return updated;
}

// Создание нового товара из позиции (для добавления в каталог с подтверждением)
export function createProductFromPosition(position, contractors) {
  const offers = {};
  for (const ctr of contractors) {
    const offer = position.offers?.[ctr.id];
    if (offer && offer.price > 0) {
      offers[ctr.id] = {
        name: offer.name || position.name,
        art: offer.art || '',
        url: offer.url || '',
        lastPrice: r2(offer.price),
        lastSeen: new Date().toISOString()
      };
    }
  }
  return {
    id: crypto.randomUUID ? crypto.randomUUID() : 'prod-' + Date.now(),
    name: position.name,
    art: '', // артикул позиции — это не артикул товара, пользователь введёт сам
    offers,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

// Автоподстановка: ищем в каталоге товары с похожим name/art, возвращаем кандидатов
export function findSimilarProducts(catalog, position, contractors) {
  const candidates = [];
  const q = position.name.toLowerCase();
  
  for (const product of catalog) {
    const match = compareProducts({ name: position.name, art: '' }, product);
    if (match.confidence > 0.5) {
      candidates.push({ product, match });
    }
  }
  
  return candidates.sort((a, b) => b.match.confidence - a.match.confidence);
}