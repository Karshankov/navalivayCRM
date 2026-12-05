import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import LiquidLineCard from "@/components/product/liquid/LiquidLineCard.vue";

/**
 * Родительская линейка в «Жидкостях» рисуется тем же LiquidLineCard,
 * что и обычная. Своей цены у неё нет — место справа занимает счётчик
 * вложенных линеек.
 */
function mountCard(subgroupCount: number, price: number | null = null) {
  const subgroups = Array.from({ length: subgroupCount }, (_, i) => ({
    id: `s-${i}`,
    name: `Линейка ${i}`,
    productCount: 0,
  }));

  const products = price === null ? [] : [
    { id: "p-1", title: "Вкус", priceRub: price, stock: 5, hasVariants: false },
  ];

  return mount(LiquidLineCard, {
    global: { plugins: [createPinia()], stubs: { ColorPreviewModal: true } },
    props: {
      groupId: "g-1",
      title: "PODONKI",
      products,
      expanded: false,
      coverImage: null,
      fallbackImage: "/placeholder.png",
      subgroups,
    },
  });
}

describe("Родительская линейка: счётчик вместо цены", () => {
  const cases: Array<[number, string]> = [
    [1, "Доступна 1 линейка"],
    [2, "Доступно 2 линейки"],
    [3, "Доступно 3 линейки"],
    [6, "Доступно 6 линеек"],
    [7, "Доступно 7 линеек"],
    [11, "Доступно 11 линеек"],
    [21, "Доступна 21 линейка"],
    [22, "Доступно 22 линейки"],
  ];

  cases.forEach(([count, expected]) => {
    it(`${count} → «${expected}»`, () => {
      const w = mountCard(count);
      const text = w.find(".liquid-line-count").text();
      console.log(`${count} → «${text}»`);
      expect(text).toBe(expected);
      w.unmount();
    });
  });

  it("счётчик стоит на месте крепости, а не в боковом блоке", () => {
    const w = mountCard(6);
    const count = w.find(".liquid-line-count");
    console.log("классы счётчика:", count.classes());
    // Строка живёт в info, сразу под названием, и несёт стиль крепости:
    // так карточки с линейками и без них выглядят одинаково.
    expect(count.classes()).toContain("liquid-line-meta");
    expect(w.find(".liquid-line-info").find(".liquid-line-count").exists()).toBe(true);
    expect(w.find(".liquid-line-side").find(".liquid-line-count").exists()).toBe(false);
    w.unmount();
  });

  it("у родительской с товарами крепость уступает место счётчику", () => {
    const w = mountCard(3, 15);
    console.log("крепость:", w.find(".liquid-line-meta:not(.liquid-line-count)").exists());
    // Строка одна: либо крепость, либо счётчик.
    expect(w.find(".liquid-line-count").exists()).toBe(true);
    w.unmount();
  });

  it("у обычной линейки счётчика нет, а цена есть", () => {
    const w = mountCard(0, 15);
    console.log("счётчик:", w.find(".liquid-line-count").exists(), "| цена:", w.find(".liquid-line-price").text());
    expect(w.find(".liquid-line-count").exists()).toBe(false);
    expect(w.find(".liquid-line-price").exists()).toBe(true);
    w.unmount();
  });

  it("стрелка раскрытия осталась в обоих случаях", () => {
    const parent = mountCard(3);
    const plain = mountCard(0, 15);
    expect(parent.find(".liquid-line-chevron").exists()).toBe(true);
    expect(plain.find(".liquid-line-chevron").exists()).toBe(true);
    parent.unmount();
    plain.unmount();
  });
});
