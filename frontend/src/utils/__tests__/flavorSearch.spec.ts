import { describe, it, expect } from "vitest";
import {
  buildSearchStems,
  matchesQuery,
  productMatchesQuery,
  isProductInStock,
  searchFlavorGroups,
  stemWord,
  MIN_QUERY_LENGTH,
} from "@/utils/flavorSearch";

/**
 * Поиск по вкусам: корни слов, «малина» → «малиновый», фильтр по наличию,
 * плоский список конечных линеек в порядке каталога.
 */

type P = {
  id: string;
  title: string;
  variant?: string | null;
  groupId?: string | null;
  stock?: number | null;
  isAvailable?: boolean;
  hasVariants?: boolean;
};

function product(partial: Partial<P> & { id: string; title: string }): P {
  return { stock: 10, isAvailable: true, ...partial };
}

describe("flavorSearch: корни слов", () => {
  it("отсекает окончания и сводит слово к корню", () => {
    expect(stemWord("малина")).toBe("малин");
    expect(stemWord("малиновый")).toBe("малинов");
    expect(stemWord("клубника")).toBe("клубни");
    // «клубничный» → «клубничн»: содержит корень «клубни», поэтому
    // «клубника» и «клубничный» находят друг друга по подстроке.
    expect(stemWord("клубничный")).toBe("клубничн");
    expect(stemWord("мятная")).toBe("мятн");
  });

  it("ё и регистр не мешают", () => {
    expect(buildSearchStems("МЁД")).toEqual(["мед"]);
    expect(buildSearchStems("Лимон")).toEqual(["лимон"]);
  });

  it("короткие слова не калечатся отсечением", () => {
    // «оса» (3 буквы) не должна превратиться в «ос» — после отсечения
    // остаётся меньше трёх букв.
    expect(stemWord("оса")).toBe("оса");
  });
});

describe("flavorSearch: совпадение", () => {
  it("«малина» находит «малиновый лимонад»", () => {
    expect(matchesQuery("Малиновый лимонад", buildSearchStems("малина"))).toBe(true);
    expect(matchesQuery("Клубника", buildSearchStems("малина"))).toBe(false);
  });

  it("все слова запроса должны найтись, порядок не важен", () => {
    const stems = buildSearchStems("клубника мята");
    expect(matchesQuery("Клубника киви мята", stems)).toBe(true);
    expect(matchesQuery("Мята с клубникой", stems)).toBe(true);
    expect(matchesQuery("Клубника киви", stems)).toBe(false);
  });

  it("ищет и по полю variant (вкус иногда лежит там)", () => {
    const p = product({ id: "1", title: "PODONKI PODGON", variant: "Малина" });
    expect(productMatchesQuery(p, buildSearchStems("малина"))).toBe(true);
  });

  it("пустой запрос ничего не находит", () => {
    expect(matchesQuery("Малина", buildSearchStems(""))).toBe(false);
  });
});

describe("flavorSearch: наличие", () => {
  it("товар без остатка не показывается", () => {
    expect(isProductInStock(product({ id: "1", title: "Малина", stock: 0 }))).toBe(false);
    expect(isProductInStock(product({ id: "2", title: "Малина", stock: 3 }))).toBe(true);
  });

  it("isAvailable=false — нет в наличии", () => {
    expect(isProductInStock(product({ id: "1", title: "Малина", isAvailable: false }))).toBe(false);
  });

  it("товар с вариантами в наличии, если есть хоть один вариант с остатком", () => {
    const p = product({
      id: "1",
      title: "Xros",
      hasVariants: true,
      variants: [{ stock: 0 }, { stock: 2 }] as never,
    });
    expect(isProductInStock(p)).toBe(true);
  });
});

describe("flavorSearch: выдача по категории", () => {
  // Дерево: две корневые линейки, у первой есть подлинейка.
  const groups = [
    {
      id: "g-podgon",
      slug: "podgon",
      order: 2,
      parentId: null,
      children: [] as unknown[],
    },
    {
      id: "g-parent",
      slug: "parent",
      order: 1,
      parentId: null,
      // У родителя есть ребёнок — значимым считается ребёнок.
      children: [
        { id: "g-child", slug: "child", order: 1, parentId: "g-parent", children: [] },
      ],
    },
    {
      id: "g-empty",
      slug: "empty",
      order: 3,
      parentId: null,
      children: [],
    },
  ] as never[];

  const products = [
    product({ id: "p1", title: "Малина", groupId: "g-podgon" }),
    product({ id: "p2", title: "Малиновый лимонад", groupId: "g-child" }),
    product({ id: "p3", title: "Клубника", groupId: "g-podgon" }),
    product({ id: "p4", title: "Малина", groupId: "g-podgon", stock: 0 }), // не в наличии
    product({ id: "p5", title: "Малина", groupId: "g-empty" }), // совпадает, но линейку проверим ниже
    product({ id: "p6", title: "Малина", groupId: null }), // без линейки
  ] as never[];

  it("оставляет только конечные линейки с совпавшими вкусами, в порядке каталога", () => {
    const results = searchFlavorGroups(groups, products, "малина");
    const ids = results.map((r) => r.group.id);
    // parent -> child (order 1), затем podgon (order 2); «empty» тоже попадает.
    expect(ids).toEqual(["g-child", "g-podgon", "g-empty"]);
    // Родитель не выводится отдельно.
    expect(ids).not.toContain("g-parent");
  });

  it("вкусы внутри линейки отфильтрованы по запросу и наличию", () => {
    const results = searchFlavorGroups(groups, products, "малина");
    const podgon = results.find((r) => r.group.id === "g-podgon")!;
    // «Клубника» и нулевой остаток отсеяны, остаётся p1.
    expect(podgon.products.map((p) => p.id)).toEqual(["p1"]);
  });

  it("товар без линейки в выдачу не попадает", () => {
    const results = searchFlavorGroups(groups, products, "малина");
    const all = results.flatMap((r) => r.products.map((p) => p.id));
    expect(all).not.toContain("p6");
  });

  it("пустой/короткий запрос — пустая выдача", () => {
    expect(searchFlavorGroups(groups, products, "")).toEqual([]);
    expect(searchFlavorGroups(groups, products, "м")).toEqual([]);
  });

  it("MIN_QUERY_LENGTH = 2", () => {
    expect(MIN_QUERY_LENGTH).toBe(2);
  });
});
