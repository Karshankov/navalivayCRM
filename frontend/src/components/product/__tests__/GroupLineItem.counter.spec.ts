import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import GroupLineItem from "@/components/product/GroupLineItem.vue";

/**
 * Счётчик вложенных линеек у родительской карточки: «Доступно 5 линеек».
 * Склонение по правилам русского, включая редкие формы.
 */
function mountParent(childCount: number) {
  const children = Array.from({ length: childCount }, (_, i) => ({
    id: `ch-${i}`,
    name: `Линейка ${i}`,
    slug: `line-${i}`,
    order: i,
    productCount: 0,
    totalProductCount: 0,
    products: [],
    children: [],
    parentId: "g-1",
    depth: 1,
  }));

  return mount(GroupLineItem, {
    global: { plugins: [createPinia()] },
    props: {
      node: {
        id: "g-1",
        name: "PODONKI",
        slug: "podonki",
        order: 0,
        productCount: 0,
        totalProductCount: 0,
        products: [],
        children,
      },
      expandedGroups: {},
      topRank: null,
      fallbackImage: "/placeholder.png",
    },
  });
}

describe("Счётчик линеек у родительской карточки", () => {
  const cases: Array<[number, string]> = [
    [1, "Доступна 1 линейка"],
    [2, "Доступно 2 линейки"],
    [3, "Доступно 3 линейки"],
    [4, "Доступно 4 линейки"],
    [5, "Доступно 5 линеек"],
    [7, "Доступно 7 линеек"],
    [11, "Доступно 11 линеек"],
    [12, "Доступно 12 линеек"],
    [14, "Доступно 14 линеек"],
    [21, "Доступна 21 линейка"],
    [22, "Доступно 22 линейки"],
    [25, "Доступно 25 линеек"],
  ];

  cases.forEach(([count, expected]) => {
    it(`${count} → «${expected}»`, () => {
      const w = mountParent(count);
      const text = w.find(".group-line-count").text();
      console.log(`${count} → «${text}»`);
      expect(text).toBe(expected);
      w.unmount();
    });
  });

  it("без дочерних счётчика нет", () => {
    const w = mountParent(0);
    console.log("0 дочерних, счётчик:", w.find(".group-line-count").exists());
    expect(w.find(".group-line-count").exists()).toBe(false);
    w.unmount();
  });

  it("круглая стрелка перехода осталась", () => {
    const w = mountParent(5);
    console.log("стрелка:", w.find(".group-line-toggle").exists());
    expect(w.find(".group-line-toggle").exists()).toBe(true);
    w.unmount();
  });
});
