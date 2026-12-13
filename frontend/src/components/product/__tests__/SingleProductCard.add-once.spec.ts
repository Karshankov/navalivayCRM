import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount } from "@vue/test-utils";
import SingleProductCard from "@/components/product/SingleProductCard.vue";

import CategoryView from "@/views/CategoryView.vue";
import { useCartStore } from "@/stores/cart";
import { useCatalogStore, type Product } from "@/stores/catalog";

const routerPush = vi.fn();

vi.mock("vue-router", () => ({
  useRouter: () => ({ push: routerPush }),
  useRoute: () => ({ name: "category", params: { slug: "liquids" }, query: {} }),
}));

vi.mock("@/components/LottiePlayer.vue", () => ({
  default: { template: "<span />" },
}));

function makeProduct(): Product {
  return {
    id: "p-1",
    categoryId: "cat-1",
    groupId: null,
    title: "Обычный товар",
    priceRub: 25,
    description: "",
    images: ["/img/p1.png"],
    createdAt: "2026-06-04T00:00:00.000Z",
    isAvailable: true,
    stock: 5,
  };
}

function installCatalogData(displayMode: "liquid" | "visual" = "visual") {
  const catalogStore = useCatalogStore();
  catalogStore.categories = [
    {
      id: "cat-1",
      slug: "liquids",
      name: "Жидкости",
      order: 1,
      productCount: 1,
      groups: [],
      displayMode,
    },
  ];
  catalogStore.products = [makeProduct()];
  catalogStore.allProducts = [...catalogStore.products];

  vi.spyOn(catalogStore, "setActiveCategory").mockImplementation(async (slug) => {
    catalogStore.activeCategory = slug;
  });
  vi.spyOn(catalogStore, "fetchCrossSell").mockResolvedValue([]);
  vi.spyOn(catalogStore, "loadCategoryImages").mockResolvedValue(undefined);
  vi.spyOn(catalogStore, "loadGroupImagesForCategory").mockResolvedValue(undefined);

  return catalogStore;
}

describe("SingleProductCard → CategoryView: один клик = один товар", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    sessionStorage.clear();
    routerPush.mockClear();
    vi.restoreAllMocks();
  });

  it("кнопка «+» карточки эмитит событие и не мутирует корзину сама", async () => {
    installCatalogData();
    const onAdd = vi.fn();
    const wrapper = mount(SingleProductCard, {
      props: { product: makeProduct(), quantity: 0 },
      attrs: { onAdd },
    });

    await wrapper.find(".single-qty-btn-add").trigger("click");

    // Карточка только эмитит — корзину не трогает.
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(useCartStore().totalItems).toBe(0);

    wrapper.unmount();
  });

  it.each(["liquid", "visual"] as const)("фильтрует товары и сохраняет счётчик в режиме %s", async (mode) => {
    const catalogStore = installCatalogData(mode);
    const discounted = { ...makeProduct(), id: "p-2", title: "Товар со скидкой", hasDiscount: true };
    catalogStore.allProducts.push(discounted);

    const wrapper = mount(CategoryView, {
      props: { slug: "liquids" },
      global: {
        stubs: {
          SmokeParticles: { template: "<div />" },
          LiquidLineTree: { template: "<div />" },
          GroupLineItem: { template: "<div />" },
          ToastNotification: { template: "<div />" },
          PhotoIcon: { template: "<span />" },
          ExclamationTriangleIcon: { template: "<span />" },
        },
      },
    });
    await flushPromises();

    const tile = wrapper.get<HTMLInputElement>('input[aria-label="Скидки"]');
    const cardTitles = () => mode === "liquid"
      ? wrapper.findAllComponents(SingleProductCard).map((card) => card.props("product").title)
      : wrapper.findAll(".category-product-card-title").map((card) => card.text());
    const ordinaryTitles = mode === "liquid"
      ? ["Обычный товар", "Товар со скидкой"]
      : ["Обычный товар"];

    expect(wrapper.get(".discount-count").text()).toBe("1");
    expect(tile.element.checked).toBe(false);
    expect(cardTitles()).toEqual(ordinaryTitles);

    await tile.setValue(!tile.element.checked);
    expect(tile.element.checked).toBe(true);
    expect(wrapper.get(".discount-count").text()).toBe("1");
    expect(cardTitles()).toEqual(["Товар со скидкой"]);

    await tile.setValue(!tile.element.checked);
    expect(tile.element.checked).toBe(false);
    expect(cardTitles()).toEqual(ordinaryTitles);

    await tile.setValue(!tile.element.checked);
    catalogStore.allProducts = [makeProduct()];
    await flushPromises();
    expect(wrapper.get(".qnav").attributes("data-discounts")).toBe("false");
    expect(tile.element.checked).toBe(false);
    expect(cardTitles()).toEqual(["Обычный товар"]);

    wrapper.unmount();
  });
});
