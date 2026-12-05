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

describe("Порядок в доке", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("строка заказа стоит ВЫШЕ категорий в разметке", () => {
    const w = mount(CategoryQuickNav);
    const dock = w.find(".qnav");
    const order = dock.element.children;
    const names = [].slice.call(order).map((el: Element) => el.className);

    console.log("порядок:", names.join(" | "));
    // В референсе checkout-reveal идёт первым, панель категорий — после.
    expect(names[0]).toContain("qnav__checkout");
    expect(names[1]).toContain("qnav__viewport");
    w.unmount();
  });

  it("категории и свайп не сломаны перестановкой", () => {
    const w = mount(CategoryQuickNav);
    console.log("категорий:", w.findAll(".qnav__category").length);
    console.log("точек:", w.findAll(".qnav__dot").length);
    expect(w.findAll(".qnav__category")).toHaveLength(6);
    expect(w.findAll(".qnav__dot")).toHaveLength(2);
    w.unmount();
  });

  it("строка появляется с товаром и остаётся наверху", async () => {
    const w = mount(CategoryQuickNav);
    const cart = useCartStore();
    cart.addItem(makeProduct("p-1", 15));
    await w.vm.$nextTick();

    const dock = w.find(".qnav");
    const first = dock.element.children[0];
    console.log("первый элемент:", first.className);
    console.log("раскрыта:", w.find(".qnav__checkout").classes());
    expect(first.className).toContain("qnav__checkout");
    expect(w.find(".qnav__checkout").classes()).toContain("qnav__checkout--open");
    w.unmount();
  });
});
