import { describe, expect, it, beforeEach, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import CategoryQuickNav from "@/components/CategoryQuickNav.vue";
import { useCartStore } from "@/stores/cart";

vi.mock("vue-router", () => ({
  useRoute: () => ({ path: "/category/zhidkosti", params: { slug: "zhidkosti" } }),
  useRouter: () => ({ push: vi.fn() }),
}));

function makeProduct(id: string, price: number) {
  return {
    id, title: "Вкус", priceRub: price, stock: 10, hasVariants: false,
    groupId: "g-1", categoryId: "c-1", images: [],
  } as never;
}

/**
 * Три правки в нижней панели: иконки совпадают с колонками, точки
 * стоят в блоке 16px по центру, счётчик и сумма анимируются.
 */
describe("Правки в нижней панели", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("широкая иконка совпадает с колонкой кнопки", async () => {
    const fs = await import("node:fs/promises");
    const src = await fs.readFile("src/components/CategoryQuickNav.vue", "utf-8");
    const wide = src.match(/\[data-wide\] \.qnav__icon-pair \{([^}]*)\}/)?.[1] ?? "";
    const col = src.match(/\[data-wide\] \{([^}]*)\}/)?.[1] ?? "";
    console.log("иконка:", wide.match(/width:[^;]+/)?.[0], "| колонка:", col.match(/grid-template-columns:[^;]+/)?.[0]);
    // Иконка и колонка одной ширины: ореол встаёт по оси иконки.
    expect(wide).toContain("38px");
    expect(col).toContain("38px");
  });

  it("точки в блоке фиксированной высоты", async () => {
    const fs = await import("node:fs/promises");
    const src = await fs.readFile("src/components/CategoryQuickNav.vue", "utf-8");
    const dots = src.match(/\.qnav__dots \{([^}]*)\}/)?.[1] ?? "";
    console.log("высота:", dots.match(/height:[^;]+/)?.[0], "| центр:", dots.match(/align-items:[^;]+/)?.[0]);
    expect(dots).toContain("height: 16px");
    expect(dots).toContain("align-items: center");
    // Внешнего margin нет: отступ даёт сам блок.
    expect(dots).not.toContain("margin-top");
  });

  it("счётчик анимируется", async () => {
    const fs = await import("node:fs/promises");
    const src = await fs.readFile("src/components/CategoryQuickNav.vue", "utf-8");
    console.log("анимация:", src.match(/animation: qnav-count-pop[^;]*/)?.[0]);
    expect(src).toContain("animation: qnav-count-pop");
    expect(src).toContain("@keyframes qnav-count-pop");
  });

  it("сумма идёт через NumberFlow с прокруткой цифр", async () => {
    const fs = await import("node:fs/promises");
    const src = await fs.readFile("src/components/CategoryQuickNav.vue", "utf-8");
    console.log("NumberFlow:", src.includes("NumberFlow") ? "подключён" : "нет");
    console.log("тайминг:", src.match(/transform-timing[^}]*\}/)?.[0]?.slice(0, 60));
    expect(src).toContain("NumberFlow");
    // 550 мс — прокрутка цифр, как в задании.
    expect(src).toContain("duration: 550");
  });

  it("счётчик меняет число при добавлении", async () => {
    const w = mount(CategoryQuickNav);
    const cart = useCartStore();
    cart.addItem(makeProduct("p-1", 15), 3);
    await w.vm.$nextTick();
    console.log("счётчик:", w.find(".qnav__cart-count").text());
    expect(w.find(".qnav__cart-count").text()).toBe("3");
    w.unmount();
  });

  it("порядок: заказ выше категорий", () => {
    const w = mount(CategoryQuickNav);
    const names = [].slice.call(w.find(".qnav").element.children).map((el: Element) => el.className);
    console.log("порядок:", names.join(" | "));
    expect(names[0]).toContain("qnav__checkout");
    w.unmount();
  });
});
