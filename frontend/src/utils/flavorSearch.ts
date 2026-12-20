/**
 * Поиск по вкусам.
 *
 * Ищет по названиям вкусов (товаров), а не по названиям линеек. Совпадение —
 * по корню слова: «малина» находит «малиновый лимонад», «с малиной», «малинка».
 * Сами товары и дерево линеек сюда приходят уже в виде набора данных, поэтому
 * модуль чистый и не зависит ни от стора, ни от компонентов.
 */

/** Минимальная длина запроса, с которой начинаем искать. */
export const MIN_QUERY_LENGTH = 2;

/**
 * Окончания, которые отсекаем, чтобы свести слово к корню. Порядок важен:
 * длинные проверяются раньше коротких. Отсекаем, только если после отсечения
 * остаётся не меньше трёх букв (иначе «оса» превратилась бы в «ос»).
 */
const SUFFIXES = [
  "ями", "ами", "ами", "ов", "ев", "ый", "ий", "ой", "ая", "яя", "ое", "ее",
  "ую", "юю", "ам", "ям", "ах", "ях", "ия", "ию", "ей",
  "а", "я", "ы", "и", "о", "е", "у", "ю", "ь",
];

/**
 * Беглая согласная: у прилагательных на -ный/-ная корень кончается на к/ц,
 * а форма без окончания — на ч/… («клубника» → «клубни», «клубничный» →
 * «клубничн»). Отсечение одной конечной согласной сближает оба корня.
 * Набор узкий: г/х/ж/ш здесь давали ложные срабатывания («манго» → «ман»).
 */
const FLEETING = "кц";

/** Приведение к нижнему регистру, ё→е, всё лишнее — в пробелы. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^0-9a-zа-я]+/gi, " ")
    .trim();
}

/** Корень одного слова: без окончания и без беглой согласной. */
export function stemWord(word: string): string {
  let w = normalize(word).replace(/\s+/g, "");
  if (!w) return "";
  const min = 3;

  for (const suffix of SUFFIXES) {
    if (w.endsWith(suffix) && w.length - suffix.length >= min) {
      w = w.slice(0, -suffix.length);
      break;
    }
  }

  if (w.length - 1 >= min && FLEETING.includes(w[w.length - 1])) {
    w = w.slice(0, -1);
  }

  return w;
}

/** Корни всех слов запроса. Пустые отбрасываются. */
export function buildSearchStems(query: string): string[] {
  return normalize(query)
    .split(" ")
    .filter(Boolean)
    .map(stemWord)
    .filter(Boolean);
}

/**
 * Совпадает ли строка со всеми корнями запроса (в любом порядке).
 * Пустой список корней считаем «не ищем» и возвращаем false — решать,
 * показывать ли что-то при пустом запросе, должен вызывающий код.
 */
export function matchesQuery(text: string, stems: string[]): boolean {
  if (!stems.length) return false;
  const haystack = normalize(text);
  return stems.every((stem) => haystack.includes(stem));
}

/** Минимальный набор полей товара, нужный поиску. */
export interface SearchableProduct {
  id: string;
  /** Название вкуса. */
  title: string;
  /** Второе поле вкуса (у части товаров вкус лежит здесь). */
  variant?: string | null;
  /** В наличии ли товар. */
  isAvailable?: boolean;
  /** Остаток. */
  stock?: number | null;
  hasVariants?: boolean;
  variants?: Array<{ stock?: number | null; isAvailable?: boolean }> | null;
}

/** Показываем только то, что реально есть в наличии. */
export function isProductInStock(product: SearchableProduct): boolean {
  if (product.isAvailable === false) return false;

  if (product.hasVariants && Array.isArray(product.variants)) {
    // Вариант (цвет/крепление) — это и есть позиция. Если все варианты
    // кончились, показывать нечего.
    return product.variants.some(
      (variant) => variant.isAvailable !== false && !(typeof variant.stock === "number" && variant.stock <= 0),
    );
  }

  if (typeof product.stock === "number") {
    return product.stock > 0;
  }
  return true;
}

/**
 * Совпадает ли вкус с запросом. Смотрим и название, и поле variant: у части
 * товаров вкус записан именно туда.
 */
export function productMatchesQuery(product: SearchableProduct, stems: string[]): boolean {
  if (!stems.length) return false;
  return (
    matchesQuery(product.title || "", stems) ||
    matchesQuery(product.variant || "", stems)
  );
}

/** Линейка, в которой лежит товар (минимально нужные поля). */
export interface SearchableGroup {
  id: string;
  slug: string;
  order: number;
}

/** Результат поиска по одной линейке: сама линейка и её совпавшие вкусы. */
export interface FlavorGroupResult<G extends SearchableGroup, P extends SearchableProduct> {
  group: G;
  products: P[];
}

/**
 * Разбирает дерево линеек категории на плоский список результатов.
 *
 * - Внутренние (родительские) линейки не выводятся: у них нет своих вкусов,
 *   только подлинейки. Берём конечные линейки, где реально лежат товары.
 * - Вкусы фильтруются по запросу и наличию. Пустые линейки не попадают
 *   в выдачу.
 * - Порядок — строго как в каталоге: по полю `order`, затем по слагу/id.
 * - В результат возвращается исходный объект линейки (со всеми полями
 *   обложки/меты), чтобы вызывающий код мог отрисовать её теми же
 *   компонентами, что и каталог.
 *
 * @param groups          полное дерево линеек категории (с children и products)
 * @param categoryProducts товары этой категории (плоский список)
 * @param query           запрос покупателя
 */
export function searchFlavorGroups<
  P extends SearchableProduct & { groupId?: string | null },
  G extends SearchableGroup & { parentId?: string | null; products?: P[]; children?: G[] },
>(groups: G[], categoryProducts: P[], query: string): FlavorGroupResult<G, P>[] {
  // Короткий запрос не ищем: одна буква даёт почти весь каталог.
  if (query.trim().length < MIN_QUERY_LENGTH) return [];

  const stems = buildSearchStems(query);
  if (!stems.length) return [];

  // Товары по линейкам собираем из полного списка категории: в дереве
  // products иногда пустые у конечных линеек, а плоский список — источник истины.
  const byGroup = new Map<string, P[]>();
  for (const product of categoryProducts) {
    const groupId = product.groupId ? String(product.groupId) : "";
    if (!groupId) continue;
    if (!isProductInStock(product)) continue;
    if (!productMatchesQuery(product, stems)) continue;
    const list = byGroup.get(groupId);
    if (list) list.push(product);
    else byGroup.set(groupId, [product]);
  }

  // Конечные линейки в порядке каталога. Внутренние (у кого есть дети)
  // пропускаем — их вкусы достаются детям.
  const leaves = collectLeafGroups(groups);

  const results: FlavorGroupResult<G, P>[] = [];
  for (const group of leaves) {
    const products = byGroup.get(group.id);
    if (!products || !products.length) continue;
    results.push({ group, products });
  }

  results.sort(compareGroups);
  return results;
}

/** Рекурсивно собирает линейки без вложенных подлинеек. */
function collectLeafGroups<G extends SearchableGroup & { children?: G[] }>(groups: G[]): G[] {
  const out: G[] = [];
  const walk = (list: G[]) => {
    for (const group of list) {
      const children = Array.isArray(group.children) ? group.children : [];
      if (children.length) walk(children);
      else out.push(group);
    }
  };
  walk(groups);
  return out;
}

/** Порядок каталога: по order, затем по слагу и id — детерминированно. */
function compareGroups<G extends SearchableGroup, P extends SearchableProduct>(
  a: FlavorGroupResult<G, P>,
  b: FlavorGroupResult<G, P>,
): number {
  if (a.group.order !== b.group.order) return a.group.order - b.group.order;
  const bySlug = a.group.slug.localeCompare(b.group.slug);
  if (bySlug !== 0) return bySlug;
  return a.group.id.localeCompare(b.group.id);
}
