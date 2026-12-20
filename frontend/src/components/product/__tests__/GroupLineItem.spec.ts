import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import GroupLineItem from "@/components/product/GroupLineItem.vue";
import type { Product } from "@/stores/catalog";

const fetchGroupReviewSummaryMock = vi.hoisted(() => vi.fn());

vi.mock("@/composables/useCustomerOrders", () => ({
  useCustomerOrders: () => ({
    fetchGroupReviewSummary: fetchGroupReviewSummaryMock,
  }),
}));

const makeProduct = (overrides: Partial<Product> = {}): Product => ({
  id: "p-1",
  categoryId: "c-1",
  title: "Base product",
  priceRub: 100,
  description: "",
  images: [],
  createdAt: "2025-01-01T00:00:00.000Z",
  ...overrides,
});

describe("GroupLineItem", () => {
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
    fetchGroupReviewSummaryMock.mockReset();
    fetchGroupReviewSummaryMock.mockResolvedValue({
      review_count: 0,
      average_rating: null,
    });
  });

  const baseNode = {
    slug: "line",
    order: 0,
    productCount: 1,
    totalProductCount: 1,
    depth: 0,
    parentId: null,
    metaLabel: null,
    metaValue: null,
    children: [] as Array<Record<string, unknown>>,
    products: [makeProduct()],
  };

  async function mountLine(node: Record<string, unknown>, expandedGroups: Record<string, boolean> = {}) {
    const wrapper = mount(GroupLineItem, {
      global: {
        plugins: [pinia],
        stubs: {
          Transition: false,
          GroupLineItemContent: true,
          FavoriteGroupHeart: true,
          GroupReviewsModal: true,
          ChevronDownIcon: true,
        },
      },
      props: {
        categoryImage: null,
        expandedGroups,
        node,
      },
    });
    await flushPromises();
    return wrapper;
  }

  it("places expanded child cards outside the parent card", async () => {
    const wrapper = await mountLine({
      ...baseNode,
      id: "parent",
      name: "Картриджи и испарители",
      products: [],
      children: [
        { ...baseNode, id: "cartridges", name: "Картриджи" },
        { ...baseNode, id: "coils", name: "Испарители" },
      ],
    }, { parent: true });

    const parentCard = wrapper.get(".group-line-card");
    const childCards = wrapper.findAll(".group-line-children > .group-line-item > .group-line-card");
    expect(childCards).toHaveLength(2);
    expect(parentCard.find("favorite-group-heart-stub").exists()).toBe(false);
    expect(childCards.map((card) => card.get("favorite-group-heart-stub").attributes("groupid"))).toEqual(["cartridges", "coils"]);
    expect(childCards.every((card) => !parentCard.element.contains(card.element))).toBe(true);
    expect(wrapper.get("#group-line-header-parent").attributes("aria-expanded")).toBe("true");
  });

  it("shows full significance mark block under the group header", async () => {
    const mark = {
      code: "social",
      title: "Социально значимый товар",
      description: null,
      icon: "data:image/png;base64,small",
      color: "#15803d",
      detailTitle: null,
      detailBody: false,
      detailButtonText: null,
      detailUrl: null,
    };
    const wrapper = await mountLine({ ...baseNode, mark });

    // Полный блок живёт под шапкой, вне кнопки-заголовка.
    const block = wrapper.find(".group-line-mark-wrapper");
    expect(block.exists()).toBe(true);
    // Блок отрисован компонентом SignificanceMark.
    expect(block.text()).toContain("Социально значимый товар");
    expect(block.find("img").attributes("src")).toBe(mark.icon);
    // Не внутри кликабельного заголовка: своя кнопка не сворачивает линейку.
    expect(block.element.closest(".group-line-header")).toBeNull();
    // Блок не дублируется внутри инфо-строки.
    expect(wrapper.find(".group-line-info .group-line-mark-wrapper").exists()).toBe(false);
  });

  it("у линейки с дочерними строки отзывов нет", async () => {
    const wrapper = await mountLine({
      ...baseNode,
      id: "brand",
      name: "PODONKI",
      children: [
        {
          ...baseNode,
          id: "line",
          name: "PODONKI PODGON",
          parentId: "brand",
          depth: 1,
        },
      ],
      products: [],
      productCount: 0,
      totalProductCount: 2,
    });

    expect(fetchGroupReviewSummaryMock).toHaveBeenCalledWith("brand");
    // У линейки с дочерними строки отзывов нет: отзывы живут на дочерних.
    expect(wrapper.find(".review-rating-row").exists()).toBe(false);
    expect(wrapper.text().toLowerCase()).not.toContain("нет отзывов");
  });

  it("shows rating and view-reviews action on leaf lines with reviews", async () => {
    fetchGroupReviewSummaryMock.mockResolvedValueOnce({
      review_count: 1,
      average_rating: 5,
    });

    const wrapper = await mountLine({
      ...baseNode,
      id: "blood",
      name: "PODONKI BLOOD",
    });

    expect(fetchGroupReviewSummaryMock).toHaveBeenCalledWith("blood");
    const reviewsButton = wrapper.get(".review-rating-row__score");
    expect(reviewsButton.text()).toContain("5");
    expect(reviewsButton.text()).toContain("1 отзыв");
    expect(reviewsButton.element.closest("button button")).toBeNull();
  });

  it("shows empty review state on leaf lines without reviews", async () => {
    const wrapper = await mountLine({
      ...baseNode,
      id: "critical",
      name: "PODONKI CRITICAL",
    });

    expect(wrapper.text().toLowerCase()).toContain("нет отзывов");
    expect(wrapper.text().toLowerCase()).not.toContain("посмотреть отзывы");
  });

  it("does not show group price even when nested child products have prices", () => {
    const wrapper = mount(GroupLineItem, {
      global: {
        plugins: [pinia],
        stubs: {
          Transition: false,
          GroupLineItemContent: true,
        },
      },
      props: {
        categoryImage: null,
        expandedGroups: {},
        node: {
          id: "g-root",
          name: "VAPORESSO XROS",
          slug: "vaporesso-xros",
          order: 0,
          productCount: 0,
          totalProductCount: 2,
          depth: 0,
          parentId: null,
          metaLabel: null,
          metaValue: null,
          children: [
            {
              id: "g-expensive",
              name: "XROS PRO 2",
              slug: "xros-pro-2",
              order: 0,
              productCount: 1,
              totalProductCount: 1,
              depth: 1,
              parentId: "g-root",
              metaLabel: null,
              metaValue: null,
              children: [],
              products: [
                makeProduct({
                  id: "p-expensive",
                  title: "XROS PRO 2",
                  priceRub: 115,
                  hasVariants: true,
                  variants: [
                    {
                      id: "v-expensive",
                      name: "Black",
                      priceRub: 115,
                      stock: 3,
                      images: [],
                    },
                  ],
                }),
              ],
            },
            {
              id: "g-cheap",
              name: "XROS 3 MINI",
              slug: "xros-3-mini",
              order: 1,
              productCount: 1,
              totalProductCount: 1,
              depth: 1,
              parentId: "g-root",
              metaLabel: null,
              metaValue: null,
              children: [],
              products: [
                makeProduct({
                  id: "p-cheap",
                  title: "XROS 3 MINI",
                  priceRub: 55,
                  hasVariants: true,
                  variants: [
                    {
                      id: "v-cheap",
                      name: "Silver",
                      priceRub: 55,
                      stock: 3,
                      images: [],
                    },
                  ],
                }),
              ],
            },
          ],
          products: [
            makeProduct({
              id: "p-root",
              title: "VAPORESSO XROS",
              priceRub: 80,
            }),
          ],
        },
      },
    });

    expect(wrapper.find(".group-line-price").exists()).toBe(false);
  });

  it("shows meta in info and price on the right on leaf lines", () => {
    const wrapper = mount(GroupLineItem, {
      global: {
        plugins: [pinia],
        stubs: {
          Transition: false,
          GroupLineItemContent: true,
        },
      },
      props: {
        categoryImage: null,
        expandedGroups: {},
        node: {
          id: "g-hotace",
          name: "Снюс ICEBERG HOTACE 150MG",
          slug: "iceberg-hotace-150",
          order: 0,
          productCount: 1,
          totalProductCount: 1,
          depth: 0,
          parentId: null,
          metaLabel: null,
          metaValue: "с капсулой внутри",
          children: [],
          products: [
            makeProduct({
              id: "p-hotace",
              title: "Снюс ICEBERG HOTACE 150MG",
              priceRub: 18,
            }),
          ],
        },
      },
    });

    expect(wrapper.find(".group-line-meta").text()).toBe("с капсулой внутри");
    expect(wrapper.find(".group-line-price__amount").text()).toBe("18");
    expect(wrapper.find(".group-line-side .group-line-price").exists()).toBe(true);
  });

  it("shows the direct group price when the group has its own products", () => {
    const wrapper = mount(GroupLineItem, {
      global: {
        plugins: [pinia],
        stubs: {
          Transition: false,
          GroupLineItemContent: true,
        },
      },
      props: {
        categoryImage: null,
        expandedGroups: {},
        node: {
          id: "g-leaf",
          name: "SMOANT PASITO MINI",
          slug: "smoant-pasito-mini",
          order: 0,
          productCount: 1,
          totalProductCount: 1,
          depth: 0,
          parentId: null,
          metaLabel: null,
          metaValue: null,
          children: [],
          products: [
            makeProduct({
              id: "p-leaf",
              title: "SMOANT PASITO MINI",
              priceRub: 90,
            }),
          ],
        },
      },
    });

    const priceWrapper = wrapper.find(".group-line-price");
    expect(priceWrapper.exists()).toBe(true);
    expect(wrapper.find(".group-line-price__amount").text()).toBe("90");
    expect(wrapper.find(".group-line-price__currency").text()).toBe("BYN");
  });
});
