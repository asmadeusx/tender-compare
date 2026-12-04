// Демо-набор: оцифровка листа «Сравнение цен.xlsx».
// Цены публичные (розница магазинов), чувствительных данных нет.

const DNS = 'c-dns';
const CIT = 'c-cit';
const OT = 'c-ot';

// Транслитерация кириллицы для slug
const CYR_MAP = {
  'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'e','ж':'zh','з':'z','и':'i','й':'y',
  'к':'k','л':'l','м':'m','н':'n','о':'o','п':'p','р':'r','с':'s','т':'t','у':'u','ф':'f',
  'х':'h','ц':'ts','ч':'ch','ш':'sh','щ':'sch','ъ':'','ы':'y','ь':'','э':'e','ю':'yu','я':'ya',
  ' ':'-','_':'-','.':'','/':'-','(':'',')' :'','[':'',']':'',',':'','"':'',"'":''
};

function slugify(str) {
  return str.toLowerCase().split('').map(c => CYR_MAP[c] || c).join('')
    .replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

// Citilink: /product/{slug-name}-{art}/
const cu = (name, art) => (name && art ? `https://www.citilink.ru/product/${slugify(name)}-${art}/` : '');
// DNS: /product/{art}/ (UUID детерминированно не генерируется, DNS редиректит)
const du = (name, art) => (art ? `https://www.dns-shop.ru/product/${art}/` : '');

// Online-Trade: /catalogue/{category}-c{catId}/{brand}/{slug_with_underscores}-{art}.html
// Категория и бренд НЕ выводятся из названия автоматически — передаются явно.
// Для позиций без известной категории ссылка остаётся ручной (осознанное ограничение).
const OT_MAP = { ...CYR_MAP, ' ': '_', '.': '.' };
const otSlug = (str) => str.toLowerCase().split('').map(c => OT_MAP[c] ?? c).join('')
  .replace(/[^a-z0-9._-]/g, '').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
const ot = (category, catId, brand, name, art) =>
  (art ? `https://www.onlinetrade.ru/catalogue/${category}-c${catId}/${brand}/${otSlug(name)}-${art}.html` : '');

const d = (name, art, price) => ({ name, art, url: du(name, art), price });
const c = (name, art, price) => ({ name, art, url: cu(name, art), price });
const t = (name, art, price, category, catId, brand) => ({ name, art, url: ot(category, catId, brand, name, art), price });
const ZERO = () => ({ [DNS]: { name: '', art: '', url: '', price: 0 }, [CIT]: { name: '', art: '', url: '', price: 0 } });

let ord = 0;
const P = (id, section, name, qty, unit, offers, extra = {}) =>
  ({ id, section, name, qty, unit, note: '', delivery: false, ord: ord++, offers, ...extra });

export function makeDemoState() {
  ord = 0;
  return {
    contractors: [
      { id: DNS, name: 'DNS-SHOP', color: '#FFB224', note: 'dns-shop.ru', ord: 0 },
      { id: CIT, name: 'CITILINK', color: '#4D8DFF', note: 'citilink.ru', ord: 1 }
    ],
    positions: [
      P('p01', 'components', 'Корпус', 1, 'шт', { [DNS]: d('Корпус ZALMAN T8 [T8] черный', '4738217', 3099), [CIT]: c('Корпус ATX Digma DCC-MD301, черный', '2018277', 2580) }),
      P('p02', 'components', 'Блок питания', 1, 'шт', { [DNS]: d('Блок питания Gigabyte GP-P450B, 450Вт, 80 PLUS BRONZE', '1684070', 4199), [CIT]: c('Блок питания DeepCool GamerStorm PF500X, 500Вт', '2159029', 3650) }),
      P('p03', 'components', 'Материнская плата', 1, 'шт', { [DNS]: d('Материнская плата GIGABYTE H610M H V3 DDR4', '5449158', 6799), [CIT]: c('Материнская плата Gigabyte B760M H DDR4, LGA 1700, Intel B760, mATX', '1924723', 7320) }),
      P('p04', 'components', 'Процессор', 1, 'шт', { [DNS]: d('Процессор Intel Core i3-14100 OEM', '5444946', 14799), [CIT]: c('Процессор Intel Core i3 14100, OEM', '2003112', 13900) }),
      P('p05', 'components', 'Оперативная память 1', 1, 'шт', { [DNS]: d('Оперативная память Netac Shadow [NTSDD4P32SP-08Y] 8 ГБ', '9906917', 7999), [CIT]: c('Оперативная память NETAC Shadow S NTSSD4P32SP-08W DDR4, 1x 8ГБ', '2044167', 6950) }),
      P('p06', 'components', 'Оперативная память 2', 1, 'шт', { [DNS]: d('Оперативная память Netac Shadow [NTSDD4P32SP-08Y] 8 ГБ', '9906917', 7999), [CIT]: c('Оперативная память NETAC Shadow S NTSSD4P32SP-08W DDR4, 1x 8ГБ', '2044167', 6950) }),
      P('p07', 'components', 'Оперативная память 3', 0, 'шт', ZERO()),
      P('p08', 'components', 'Оперативная память 4', 0, 'шт', ZERO()),
      P('p09', 'components', 'SSD 1', 1, 'шт', { [DNS]: d('SSD накопитель Kingston A400 SA400S37/480G 480ГБ, 2.5", SATA III', '5055478', 9999), [CIT]: c('SSD накопитель Kingston A400 SA400S37/480G 480ГБ, 2.5", SATA III', '420253', 9950) }),
      P('p10', 'components', 'SSD 2', 0, 'шт', ZERO()),
      P('p11', 'components', 'HDD 1', 0, 'шт', ZERO()),
      P('p12', 'components', 'HDD 2', 0, 'шт', ZERO()),
      P('p13', 'components', 'Видеокарта', 0, 'шт', ZERO()),
      P('p14', 'components', 'Кулер на ЦП', 1, 'шт', { [DNS]: d('Кулер для процессора ID-COOLING SE-903-XT черный', '4878171', 1050), [CIT]: c('Кулер ID-COOLING DK-07i Rainbow, 4-pin, RGB, черный', '1916931', 1100) }),
      P('p15', 'components', 'Кулер на корпус (120 мм)', 1, 'шт', { [DNS]: d('Вентилятор PCCooler FE120 [F1E120-BKNC112-GL] черный', '5653748', 399), [CIT]: c('Вентилятор ID-COOLING AS-120-K 120мм, 4-pin, черный', '2011981', 450) }),
      P('p16', 'components', 'Кулер на корпус (80 мм)', 1, 'шт', { [CIT]: c('Вентилятор EXEGATE EX283379RUS 80мм, 4-pin, черный', '1867123', 450) }),
      P('p17', 'software', 'MS Windows', 1, 'лиц.', { [DNS]: d('Операционная система Microsoft Windows 11 Pro, 64 bit, Eng, DVD, OEM', '1837420', 16890), [CIT]: c('Операционная система Microsoft Windows 11 Pro, 64 bit, Eng, DVD, OEM', '1837420', 16890) }),
      P('p18', 'software', 'MS Office', 0, 'лиц.', ZERO()),
      P('p19', 'peripherals', 'Монитор', 1, 'шт', { [DNS]: d('23.8" Монитор AOC 24B36X черный', '5626403', 8699), [CIT]: c('23.8" Монитор Dahua DHI-LM24-B221S, 1920x1080, IPS, 144Гц', '2128371', 8900) }),
      P('p20', 'peripherals', 'Клавиатура', 1, 'шт', { [DNS]: d('Клавиатура проводная Genius KB-118 II цвет черный', '9140223', 1099), [CIT]: c('Клавиатура Oklick 180M, USB, мембранная, черный', '943626', 580) }),
      P('p21', 'peripherals', 'Мышь', 1, 'шт', { [DNS]: d('Мышь проводная Acer OMW120 [ZL.MCEEE.00H] черный', '5015147', 750), [CIT]: c('Мышь проводная Acer OMW120, оптическая, USB, 2000dpi', '1545662', 699) }),
      P('p22', 'peripherals', 'ИБП', 1, 'шт', { [DNS]: d('ИБП FinePower CEE-E 1500VA', '5494290', 7799), [CIT]: c('ИБП POWERCOM Raptor RPT-800A EURO, 800ВA', '859784', 6460) }),
      P('p23', 'peripherals', 'IP телефон', 1, 'шт', { [DNS]: d('IP-телефон Fanvil X303G черный', '9983639', 4199), [CIT]: c('Проводной IP телефон Fanvil V60G', '2169196', 5090) }),
      P('p24', 'peripherals', 'Веб-камера', 1, 'шт', { [DNS]: d('Веб-камера Oklick OK-C35', '5474653', 2399), [CIT]: c('Web-камера Oklick OK-C35, черный', '1882483', 2420) }),
      P('p25', 'peripherals', 'Гарнитура', 1, 'шт', { [DNS]: d('Проводные наушники Creative HS-230 черный 2019', '5604577', 1450), [CIT]: c('Гарнитура A4TECH Fstyler FH150U, накладные, проводная', '2004921', 1439) }),
      P('p26', 'peripherals', 'Сетевой фильтр', 1, 'шт', { [DNS]: d('Сетевой фильтр Power Cube SPG5-В2 черный', '5088616', 950), [CIT]: c('Сетевой фильтр POWERCOM SP-06W 1.8М', '1928698', 900) }),
      P('p27', 'services', 'Сборка', 1, 'усл.', { [DNS]: d('Сборка ПК', '', 2150), [CIT]: c('Сборка ПК', '', 3200) }),
      P('p28', 'services', 'Доставка', 1, 'усл.', { [DNS]: d('Доставка (Стандарт)', '', 559), [CIT]: c('Доставка (Стандарт)', '', 650) }, { delivery: true }),
      P('p29', 'discounts', 'Скидка', 1, '—', { [DNS]: d('Скидка', '', 0), [CIT]: c('Скидка', '', 3200) })
    ]
  };
}

// Три контрагента: Online-Trade добавлен с предложениями по части позиций.
// Остальные позиции у OT отсутствуют — это exercising «частичных» позиций на трёх участниках.
export function makeThreeContractorState() {
  const s = makeDemoState();
  s.contractors.push({ id: OT, name: 'ONLINE-TRADE', color: '#3BDF8B', note: 'onlinetrade.ru', ord: 2 });
  const add = (pid, offer) => { s.positions.find((x) => x.id === pid).offers[OT] = offer; };
  add('p02', t('Блок питания DeepCool GamerStorm PF600D V2 600W', '5511795', 3500, 'bloki_pitaniya_dlya_kompyutera', 339, 'deepcool'));
  add('p04', t('Процессор Intel Core i3-14100 OEM', '4988123', 13500, 'processory', 123, 'intel'));
  add('p19', t('23.8" Монитор AOC 24B36X черный', '4771209', 8500, 'monitory', 210, 'aoc'));
  add('p20', t('Клавиатура Oklick 180M черный', '4650012', 550, 'klaviatury', 180, 'oklick'));
  return s;
}

// Детерминированный отпечаток демо-набора: позволяет отличить «демо как данные»
// от живых пользовательских данных (id/ord фиксированы, набор стабилен).
export function isDemoState(state) {
  if (!state || typeof state !== 'object') return false;
  try {
    return JSON.stringify(state) === JSON.stringify(makeDemoState());
  } catch {
    return false;
  }
}