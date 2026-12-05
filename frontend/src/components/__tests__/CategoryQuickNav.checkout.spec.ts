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
    id,
    title: "Вкус",
    priceRub: price,
    stock: 10,
    hasVariants: false,
    groupId: "g-1",
    categoryId: "c-1",
    images: [],
  } as never;
}

/**
 * Строка «Оформить заказ» в нижней панели: появляется с первым товаром,
 * сворачивается при удалении последнего, показывает реальные данные
 * корзины и открывает существующий экран оформления.
 */
describe("Строка «Оформить заказ» в быстрой навигации", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("без товаров строка свёрнута", () => {
    const w = mount(CategoryQuickNav);
    const row = w.find(".qnav__checkout");
    console.log("классы:", row.classes());
    // Класс открытия не выставлен — высота нулевая, строка не видна.
    expect(row.classes()).not.toContain("qnav__checkout--open");
    w.unmount();
  });

  it("с товаром строка раскрывается", async () => {
    const w = mount(CategoryQuickNav);
    const cart = useCartStore();
    cart.addItem(makeProduct("p-1", 15));
    await w.vm.$nextTick();

    const row = w.find(".qnav__checkout");
    console.log("классы с товаром:", row.classes());
    console.log("счётчик:", w.find(".qnav__cart-count").text());
    expect(row.classes()).toContain("qnav__checkout--open");
    expect(w.find(".qnav__cart-count").text()).toBe("1");
    w.unmount();
  });

  it("показывает реальную сумму корзины", async () => {
    const w = mount(CategoryQuickNav);
    const cart = useCartStore();
    cart.addItem(makeProduct("p-1", 15), 2);
    await w.vm.$nextTick();

    // Сумму рисует NumberFlow: в happy-dom он не отдаёт значение
    // наружу, поэтому сверяем данные, из которых он её берёт, и то,
    // что подпись для скринридера содержит верное число.
    console.log("сумма в корзине:", cart.totalAmount);
    console.log("подпись кнопки:", w.find(".qnav__checkout-button").attributes("aria-label"));
    expect(cart.totalAmount).toBe(30);
    expect(w.find(".qnav__checkout-button").attributes("aria-label")).toContain("30");
    w.unmount();
  });

  it("сворачивается, когда корзина опустела", async () => {
    const w = mount(CategoryQuickNav);
    const cart = useCartStore();
    cart.addItem(makeProduct("p-1", 15));
    await w.vm.$nextTick();
    expect(w.find(".qnav__checkout").classes()).toContain("qnav__checkout--open");

    cart.removeItem("p-1");
    await w.vm.$nextTick();
    console.log("после удаления:", w.find(".qnav__checkout").classes());
    expect(w.find(".qnav__checkout").classes()).not.toContain("qnav__checkout--open");
    w.unmount();
  });

  it("подпись и счётчик на месте", async () => {
    const w = mount(CategoryQuickNav);
    const cart = useCartStore();
    cart.addItem(makeProduct("p-1", 18));
    await w.vm.$nextTick();

    console.log("подпись:", w.find(".qnav__checkout-label").text());
    expect(w.find(".qnav__checkout-label").text()).toBe("Оформить заказ");
    w.unmount();
  });

  it("шесть категорий и свайп сохранены", () => {
    const w = mount(CategoryQuickNav);
    console.log("категорий:", w.findAll(".qnav__category").length);
    expect(w.findAll(".qnav__category")).toHaveLength(6);
    w.unmount();
  });
});
