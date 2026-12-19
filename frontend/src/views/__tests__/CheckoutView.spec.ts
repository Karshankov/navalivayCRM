import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount } from "@vue/test-utils";
import CheckoutView from "@/views/CheckoutView.vue";
import { useCartStore } from "@/stores/cart";
import { useCatalogStore } from "@/stores/catalog";
import { useSettingsStore } from "@/stores/settings";
import { useWholesaleStore } from "@/stores/wholesale";

const routerPush = vi.fn();

vi.mock("vue-router", () => ({
  useRouter: () => ({
    push: routerPush,
  }),
}));

/* happy-dom не даёт canvas 2D-контекст: lottie-web при импорте
   рисует тестовый пиксель и падает. Мокаем плеер пустышкой —
   анимацию в юнит-тестах не проверяем. */
vi.mock("lottie-web", () => ({
  default: {
    loadAnimation: () => ({
      setSpeed: () => undefined,
      goToAndStop: () => undefined,
      destroy: () => undefined,
      totalFrames: 0,
    }),
  },
}));

function createJsonResponse(data: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    headers: {
      get: () => "application/json",
    },
    json: async () => data,
  };
}

function buildActiveOrder() {
  return {
    found: true,
    id: "order-1",
    order_number: 101,
    status: "new",
    delivery_type: "pickup",
    delivery_address: null,
    phone: null,
    notes: null,
    total_amount: 15,
    discount_amount: 5,
    final_amount: 10,
    telegram_username: "checkout_user",
    created_at: "2026-03-24T10:00:00.000Z",
    updated_at: "2026-03-24T10:00:00.000Z",
    needs_manager_action: 0,
    manager_action_type: null,
    manager_action_note: null,
    can_edit: true,
    can_cancel: true,
    items: [
      {
        id: "oi-1",
        product_id: "p-1",
        product_title: "Liquid Cherry",
        base_product_title: "Liquid Cherry",
        quantity: 1,
        price_per_unit: 15,
        discount_amount: 0,
        total_price: 15,
        total_cost: 0,
        image: "/img/liquid.png",
        group_name: "Жидкости",
        variant_name: null,
        cart_item: {
          productId: "p-1",
          title: "Liquid Cherry",
          productTitle: "Liquid Cherry",
          groupName: "Жидкости",
          priceRub: 15,
          quantity: 1,
          image: "/img/liquid.png",
          variantId: null,
          variantName: null,
          groupId: "group-1",
          categoryId: "cat-1",
        },
      },
    ],
  };
}

function buildCashbackSummary(overrides: Record<string, unknown> = {}) {
  return {
    found: true,
    balanceMinor: 100000,
    yearSpentMinor: 0,
    level: 1,
    manualLevelOverride: null,
    rate: 3,
    frozen: false,
    nextLevelAt: 50000,
    minRedemptionMinor: 100,
    maxRedemptionPercent: 50,
    redeemableMinor: 100000,
    ...overrides,
  };
}

function buildLoyaltySnapshot() {
  return {
    found: true,
    customer_id: "customer-1",
    telegram_username: "checkout_user",
    has_available_bonus: true,
    categories: [
      {
        id: "loyalty-liquids",
        key: "liquids",
        title: "Liquids",
        description: null,
        threshold: 10,
        discount_amount: 10,
        balance: 10,
        available_bonus_count: 1,
        remaining_to_next: 0,
        active: 1,
      },
    ],
  };
}

function buildLoyaltyPreview(appliedUnits = 0) {
  return {
    customer_id: "customer-1",
    total_loyalty_discount: appliedUnits * 10,
    categories: [
      {
        category_id: "loyalty-liquids",
        category_key: "liquids",
        title: "Liquids",
        description: null,
        threshold: 10,
        discount_amount: 10,
        current_balance: 10,
        current_available_bonus_count: 1,
        items_in_cart: 1,
        eligible_purchase_units: 1,
        loyalty_units_applied: appliedUnits,
        spent_now: appliedUnits * 10,
        earned_after_fulfillment: Math.max(1 - appliedUnits, 0),
        projected_balance: appliedUnits > 0 ? 0 : 11,
        available_bonus_count: appliedUnits > 0 ? 0 : 1,
        remaining_to_next: appliedUnits > 0 ? 9 : 0,
        line_items: [
          {
            key: "p-1::",
            product_id: "p-1",
            variant_id: null,
            quantity: 1,
            loyalty_units_applied: appliedUnits,
            max_redeemable_units: 1,
            product_title: "Liquid Cherry",
          },
        ],
      },
    ],
  };
}

function buildMultiCategoryLoyaltyPreview() {
  return {
    customer_id: "customer-1",
    total_loyalty_discount: 0,
    categories: [
      {
        category_id: "loyalty-liquids",
        category_key: "liquids",
        title: "Жидкости и снюс",
        description: null,
        threshold: 10,
        discount_amount: 10,
        current_balance: 0,
        current_available_bonus_count: 0,
        items_in_cart: 2,
        eligible_purchase_units: 2,
        loyalty_units_applied: 0,
        spent_now: 0,
        earned_after_fulfillment: 2,
        projected_balance: 2,
        available_bonus_count: 0,
        remaining_to_next: 8,
        line_items: [
          {
            key: "p-1::",
            product_id: "p-1",
            variant_id: null,
            quantity: 1,
            loyalty_units_applied: 0,
            max_redeemable_units: 1,
            product_title: "Liquid Cherry",
          },
          {
            key: "p-2::",
            product_id: "p-2",
            variant_id: null,
            quantity: 1,
            loyalty_units_applied: 0,
            max_redeemable_units: 1,
            product_title: "Snus Mint",
          },
        ],
      },
      {
        category_id: "loyalty-disposables",
        category_key: "disposables",
        title: "Одноразки",
        description: null,
        threshold: 5,
        discount_amount: 15,
        current_balance: 0,
        current_available_bonus_count: 0,
        items_in_cart: 1,
        eligible_purchase_units: 1,
        loyalty_units_applied: 0,
        spent_now: 0,
        earned_after_fulfillment: 1,
        projected_balance: 1,
        available_bonus_count: 0,
        remaining_to_next: 4,
        line_items: [
          {
            key: "p-3::",
            product_id: "p-3",
            variant_id: null,
            quantity: 1,
            loyalty_units_applied: 0,
            max_redeemable_units: 1,
            product_title: "Disposable Mint",
          },
        ],
      },
      {
        category_id: "loyalty-devices",
        category_key: "devices",
        title: "Устройства",
        description: null,
        threshold: 4,
        discount_amount: 25,
        current_balance: 0,
        current_available_bonus_count: 0,
        items_in_cart: 1,
        eligible_purchase_units: 1,
        loyalty_units_applied: 0,
        spent_now: 0,
        earned_after_fulfillment: 1,
        projected_balance: 1,
        available_bonus_count: 0,
        remaining_to_next: 3,
        line_items: [
          {
            key: "p-4::",
            product_id: "p-4",
            variant_id: null,
            quantity: 1,
            loyalty_units_applied: 0,
            max_redeemable_units: 1,
            product_title: "Device X",
          },
        ],
      },
    ],
  };
}

function buildSingleBonusChoicePreview() {
  return {
    customer_id: "customer-1",
    total_loyalty_discount: 0,
    categories: [
      {
        category_id: "loyalty-liquids",
        category_key: "liquids",
        title: "Жидкости и снюс",
        description: null,
        threshold: 10,
        discount_amount: 10,
        current_balance: 10,
        current_available_bonus_count: 1,
        items_in_cart: 2,
        eligible_purchase_units: 2,
        loyalty_units_applied: 0,
        spent_now: 0,
        earned_after_fulfillment: 1,
        projected_balance: 1,
        available_bonus_count: 0,
        remaining_to_next: 9,
        line_items: [
          {
            key: "p-1::",
            product_id: "p-1",
            variant_id: null,
            quantity: 1,
            loyalty_units_applied: 0,
            max_redeemable_units: 1,
            product_title: "Liquid Cherry",
          },
          {
            key: "p-2::",
            product_id: "p-2",
            variant_id: null,
            quantity: 1,
            loyalty_units_applied: 0,
            max_redeemable_units: 1,
            product_title: "Snus Mint",
          },
        ],
      },
      {
        category_id: "loyalty-devices",
        category_key: "devices",
        title: "Устройства",
        description: null,
        threshold: 4,
        discount_amount: 25,
        current_balance: 0,
        current_available_bonus_count: 0,
        items_in_cart: 1,
        eligible_purchase_units: 1,
        loyalty_units_applied: 0,
        spent_now: 0,
        earned_after_fulfillment: 1,
        projected_balance: 1,
        available_bonus_count: 0,
        remaining_to_next: 3,
        line_items: [
          {
            key: "p-3::",
            product_id: "p-3",
            variant_id: null,
            quantity: 1,
            loyalty_units_applied: 0,
            max_redeemable_units: 1,
            product_title: "Device X",
          },
        ],
      },
    ],
  };
}

function buildCrossCategoryMultiBonusPreview() {
  return {
    customer_id: "customer-1",
    total_loyalty_discount: 0,
    categories: [
      {
        category_id: "loyalty-liquids",
        category_key: "liquids",
        title: "Жидкости и снюс",
        description: null,
        threshold: 10,
        discount_amount: 10,
        current_balance: 20,
        current_available_bonus_count: 1,
        items_in_cart: 2,
        eligible_purchase_units: 2,
        loyalty_units_applied: 0,
        spent_now: 0,
        earned_after_fulfillment: 2,
        projected_balance: 22,
        available_bonus_count: 2,
        remaining_to_next: 8,
        line_items: [
          {
            key: "p-1::",
            product_id: "p-1",
            variant_id: null,
            quantity: 1,
            loyalty_units_applied: 0,
            max_redeemable_units: 1,
            product_title: "Liquid Cherry",
          },
          {
            key: "p-2::",
            product_id: "p-2",
            variant_id: null,
            quantity: 1,
            loyalty_units_applied: 0,
            max_redeemable_units: 1,
            product_title: "Snus Mint",
          },
        ],
      },
      {
        category_id: "loyalty-devices",
        category_key: "devices",
        title: "Устройства",
        description: null,
        threshold: 4,
        discount_amount: 25,
        current_balance: 8,
        current_available_bonus_count: 1,
        items_in_cart: 1,
        eligible_purchase_units: 1,
        loyalty_units_applied: 0,
        spent_now: 0,
        earned_after_fulfillment: 1,
        projected_balance: 9,
        available_bonus_count: 2,
        remaining_to_next: 3,
        line_items: [
          {
            key: "p-3::",
            product_id: "p-3",
            variant_id: null,
            quantity: 1,
            loyalty_units_applied: 0,
            max_redeemable_units: 1,
            product_title: "Device X",
          },
        ],
      },
    ],
  };
}

function buildVariantChoicePreview() {
  return {
    customer_id: "customer-1",
    total_loyalty_discount: 0,
    categories: [
      {
        category_id: "loyalty-devices",
        category_key: "devices",
        title: "Устройства",
        description: null,
        threshold: 4,
        discount_amount: 25,
        current_balance: 4,
        current_available_bonus_count: 1,
        items_in_cart: 2,
        eligible_purchase_units: 2,
        loyalty_units_applied: 0,
        spent_now: 0,
        earned_after_fulfillment: 2,
        projected_balance: 6,
        available_bonus_count: 1,
        remaining_to_next: 2,
        line_items: [
          {
            key: "pasito::variant-black",
            product_id: "pasito",
            variant_id: "variant-black",
            quantity: 1,
            loyalty_units_applied: 0,
            max_redeemable_units: 1,
            product_title: "PASITO 2",
          },
          {
            key: "pasito::variant-silver",
            product_id: "pasito",
            variant_id: "variant-silver",
            quantity: 1,
            loyalty_units_applied: 0,
            max_redeemable_units: 1,
            product_title: "PASITO 2",
          },
        ],
      },
    ],
  };
}

describe("CheckoutView order flows", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true })));
    setActivePinia(createPinia());
    localStorage.clear();
    sessionStorage.clear();
    routerPush.mockReset();

    (window as any).Telegram = {
      WebApp: {
        initData: "signed_init_data",
        initDataUnsafe: {
          user: {
            id: 1,
            username: "checkout_user",
            first_name: "Checkout",
            last_name: "User",
          },
        },
      },
    };

    const settingsStore = useSettingsStore();
    settingsStore.fetchSettings = vi.fn(async () => undefined);
    settingsStore.settings = {
      manager_telegram: "manager",
      min_delivery_amount: "0",
      min_delivery_banner_image: "",
      min_delivery_banner_button_text: "Ок",
      min_delivery_banner_button_color: "#ffffff",
      delivery_conditions_image: "",
      order_redirect_telegram: "",
      order_redirect_text_template: "",
    };

    const catalogStore = useCatalogStore();
    catalogStore.fetchCategories = vi.fn(async () => undefined);
    catalogStore.categories = [];
  });

  it("shows cash by default and animates the selected method without changing the total", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([
      {
        productId: "p-1",
        title: "Liquid Cherry",
        productTitle: "Liquid Cherry",
        groupName: "Liquids",
        priceRub: 15,
        quantity: 1,
        image: "/img/liquid.png",
        variantId: null,
        variantName: null,
        groupId: "group-1",
        categoryId: "c_liquids_salt",
      },
    ]);

    let submittedBody: any = null;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) {
        return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      }
      if (url === "/api/card-payment/status") {
        return createJsonResponse({ enabled: true, max_order_minor: 50000, card_available: true });
      }
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      if (url === "/api/agreements") return createJsonResponse({ items: [] });
      if (url === "/api/orders" && init?.method === "POST") {
        submittedBody = JSON.parse(String(init.body || "{}"));
        return createJsonResponse({ success: true, order_id: "selected-card" });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const wrapper = mount(CheckoutView, {
      global: {
        stubs: {
          MinDeliveryBanner: { template: "<div />" },
          DeliveryConditionsBanner: { template: "<div />" },
          CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
          LoyaltyBonusPopup: { template: "<div />" },
        },
      },
    });

    await flushPromises();
    await wrapper.get(".rz-review .rz-action").trigger("click");
    const totalBefore = wrapper.get(".rz-total").text();
    expect(wrapper.get(".rz-payment button:first-child").attributes("aria-pressed")).toBe("true");
    await wrapper.get(".rz-payment button[aria-label=Картой]").trigger("click");
    expect(wrapper.get(".rz-payment button[aria-label=Картой]").attributes("aria-pressed")).toBe("true");
    expect(wrapper.get(".rz-total").text()).toBe(totalBefore);
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    await flushPromises();
    expect(submittedBody.payment_method).toBe("card");
    expect(wrapper.get(".rz-accepted").text()).toContain("Заказ принят");
    wrapper.unmount();
  });

  it("показывает реальный кэшбэк клиента и списание", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([{
      productId: "p-cashback", title: "Cashback item", productTitle: "Cashback item",
      groupName: "Liquids", priceRub: 79.8, quantity: 1, image: "/img/item.png",
      variantId: null, variantName: null, groupId: "group-1", categoryId: "c_liquids_salt",
    }]);

    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/card-payment/status")) {
        return createJsonResponse({ enabled: false });
      }
      if (url.startsWith("/api/cashback/me")) {
        return createJsonResponse(buildCashbackSummary());
      }
      if (url.startsWith("/api/product/")) {
        return createJsonResponse({ id: "p-cashback", hasVariants: false, stock: 10 });
      }
      if (url.startsWith("/api/reviews/prompt")) {
        return createJsonResponse({ show: false, reason: "nothing_to_review" });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }));

    const wrapper = mount(CheckoutView, {
      global: {
        stubs: {
          MinDeliveryBanner: { template: "<div />" },
          DeliveryConditionsBanner: { template: "<div />" },
          CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
          LoyaltyBonusPopup: { template: "<div />" },
        },
      },
    });

    await flushPromises();

    await wrapper.get(".rz-review .rz-action").trigger("click");
    expect(wrapper.find(".rz-redeem").exists()).toBe(true);
    expect(wrapper.get(".rz-totals").text()).toContain("Кэшбэк");
    expect(wrapper.get(".rz-total").text()).toMatch(/79[,.]8 BYN/);
    // Списание: целые рубли, не больше лимита процента от суммы заказа
    // (50% от 79,8 = 39,9 → 39 целых рублей).
    await wrapper.get(".rz-redeem").trigger("click");
    expect(wrapper.get(".rz-total").text()).toMatch(/40[,.]8 BYN/);
    wrapper.unmount();
  });

  it("falls back to cash if card permission is removed before final confirmation", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([{
      productId: "p-card-race", title: "Card item", productTitle: "Card item", groupName: "Liquids",
      priceRub: 20, quantity: 1, image: "/img/item.png", variantId: null, variantName: null,
      groupId: "group-1", categoryId: "c_liquids_salt",
    }]);
    let statusCalls = 0;
    let submittedBody: any = null;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) return createJsonResponse({ id: "p-card-race", hasVariants: false, stock: 10 });
      if (url === "/api/card-payment/status") {
        statusCalls += 1;
        return createJsonResponse({
          enabled: statusCalls <= 1,
          max_order_minor: 50000,
          card_available: statusCalls <= 1,
        });
      }
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      if (url === "/api/agreements") return createJsonResponse({ items: [] });
      if (url === "/api/orders" && init?.method === "POST") {
        submittedBody = JSON.parse(String(init.body || "{}"));
        return createJsonResponse({ success: true, order_id: "fallback-cash" });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const wrapper = mount(CheckoutView, { global: { stubs: {
      MinDeliveryBanner: { template: "<div />" },
      DeliveryConditionsBanner: { template: "<div />" },
      CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
      LoyaltyBonusPopup: { template: "<div />" },
    } } });
    await flushPromises();
    await wrapper.get(".rz-review .rz-action").trigger("click");
    await wrapper.get(".rz-payment button[aria-label=Картой]").trigger("click");
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    await flushPromises();
    expect(submittedBody).toBeNull();
    expect(wrapper.get(".rz-payment button:first-child").attributes("aria-pressed")).toBe("true");
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    await flushPromises();
    expect(submittedBody.payment_method).toBe("cash");
    wrapper.unmount();
  });
  it("shows inline payment choices for permitted users and keeps cash when card limits block it", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([
      {
        productId: "p-1",
        title: "Liquid Cherry",
        productTitle: "Liquid Cherry",
        groupName: "Жидкости",
        priceRub: 45,
        quantity: 1,
        image: "/img/liquid.png",
        variantId: null,
        variantName: null,
        groupId: "group-1",
        categoryId: "cat-1",
      },
    ]);

    let submittedBody: any = null;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      if (url === "/api/card-payment/status") return createJsonResponse({
        enabled: true,
        max_order_minor: 4500,
        card_available: true,
        monthly_limit_minor: 25000,
        monthly_used_minor: 14500,
        monthly_remaining_minor: 10500,
        limits: { daily_limit_minor: 25000, spent_today_minor: 23500, reserved_minor: 0 },
      });
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      if (url === "/api/agreements") return createJsonResponse({ items: [] });
      if (url === "/api/orders" && init?.method === "POST") {
        submittedBody = JSON.parse(String(init.body || "{}"));
        return createJsonResponse({ success: true, order_id: "payment-cash" });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const wrapper = mount(CheckoutView, {
      global: {
        stubs: {
          MinDeliveryBanner: { template: "<div />" },
          DeliveryConditionsBanner: { template: "<div />" },
          CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
          LoyaltyBonusPopup: { template: "<div />" },
        },
      },
    });

    await flushPromises();
    await wrapper.get(".rz-review .rz-action").trigger("click");
    const unavailable = wrapper.get(".rz-payment .rz-choice--unavailable");
    expect(unavailable.attributes("aria-pressed")).toBe("false");
    await unavailable.trigger("click");
    expect(wrapper.text()).toContain("дневного остатка");
    expect(wrapper.text()).toContain("15.00");
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    await flushPromises();
    expect(submittedBody.payment_method).toBe("cash");
    wrapper.unmount();
  });

  it("marks card unavailable when card payment is not enabled for the customer", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([{
      productId: "p-1", title: "Liquid Cherry", productTitle: "Liquid Cherry", groupName: "Жидкости",
      priceRub: 15, quantity: 1, image: "/img/liquid.png", variantId: null, variantName: null,
      groupId: "group-1", categoryId: "cat-1",
    }]);

    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      if (url === "/api/card-payment/status") return createJsonResponse({ enabled: false });
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      if (url === "/api/agreements") return createJsonResponse({ items: [] });
      throw new Error(`Unexpected fetch: ${url}`);
    }));

    const wrapper = mount(CheckoutView, {
      global: { stubs: {
        MinDeliveryBanner: { template: "<div />" },
        DeliveryConditionsBanner: { template: "<div />" },
        CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
        LoyaltyBonusPopup: { template: "<div />" },
      } },
    });
    await flushPromises();

    await wrapper.get(".rz-review .rz-action").trigger("click");
    expect(wrapper.get(".rz-payment .rz-choice--unavailable").text()).toContain("Недоступно");
    expect(wrapper.get(".rz-payment button:first-child").attributes("aria-pressed")).toBe("true");
    wrapper.unmount();
  });

  it.each([1, 5, 8, 12])("opens a review gallery for %i real cart items", async (count) => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder(Array.from({ length: count }, (_, index) => ({
      productId: `p-${index + 1}`, title: "Liquid Cherry", productTitle: "Liquid Cherry", groupName: "Жидкости",
      priceRub: 15, quantity: 1, image: "/img/liquid.png", variantId: null, variantName: null,
      groupId: "group-1", categoryId: "c_liquids_salt",
    })));

    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      if (url === "/api/card-payment/status") return createJsonResponse({ enabled: true, max_order_minor: 50000, card_available: true });
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      if (url === "/api/agreements") return createJsonResponse({ items: [] });
      if (url.endsWith(".json")) return createJsonResponse({});
      throw new Error(`Unexpected fetch: ${url}`);
    }));

    const wrapper = mount(CheckoutView, {
      global: { stubs: {
        MinDeliveryBanner: { template: "<div />" },
        DeliveryConditionsBanner: { template: "<div />" },
        CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
        LoyaltyBonusPopup: { template: "<div />" },
      } },
    });
    await flushPromises();

    expect(wrapper.get(".rz-gallery").attributes("aria-haspopup")).toBe("dialog");
    expect(wrapper.get(".rz-thumb img").attributes("src")).toBe("/img/liquid.png");
    expect(wrapper.findAll(".rz-thumb")).toHaveLength(Math.min(count, 5));
    if (count > 5) expect(wrapper.get(".rz-overflow").text()).toBe(`+${count - 4}`);
    await wrapper.get(".rz-gallery").trigger("click");
    expect(wrapper.findAll(".rz-item")).toHaveLength(count);
    expect(wrapper.get(".rz-item-copy").text()).toContain("Liquid Cherry");
    await wrapper.findAll(".rz-counter button:last-child")[0].trigger("click");
    expect(cartStore.items[0].quantity).toBe(2);
    wrapper.unmount();
  });

  it("exposes the selected payment method as an accessible button", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([{
      productId: "p-1", title: "Liquid Cherry", productTitle: "Liquid Cherry", groupName: "Жидкости",
      priceRub: 15, quantity: 1, image: "/img/liquid.png", variantId: null, variantName: null,
      groupId: "group-1", categoryId: "c_liquids_salt",
    }]);

    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      if (url === "/api/card-payment/status") return createJsonResponse({ enabled: true, max_order_minor: 50000, card_available: true });
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      if (url === "/api/agreements") return createJsonResponse({ items: [] });
      throw new Error(`Unexpected fetch: ${url}`);
    }));

    const wrapper = mount(CheckoutView, {
      global: { stubs: {
        MinDeliveryBanner: { template: "<div />" },
        DeliveryConditionsBanner: { template: "<div />" },
        CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
        LoyaltyBonusPopup: { template: "<div />" },
      } },
    });
    await flushPromises();

    await wrapper.get(".rz-review .rz-action").trigger("click");
    const cash = wrapper.get(".rz-payment button:first-child");
    expect(cash.attributes("aria-pressed")).toBe("true");
    await wrapper.get(".rz-payment button[aria-label=Картой]").trigger("click");
    expect(wrapper.get(".rz-payment button[aria-label=Картой]").attributes("aria-pressed")).toBe("true");
    expect(cash.attributes("aria-pressed")).toBe("false");
    await cash.trigger("click");
    expect(cash.attributes("aria-pressed")).toBe("true");
    wrapper.unmount();
  });

  it("сохраняет доставку при возврате на проверку и держит сумму заказа", async () => {
    const cartStore = useCartStore();
    useSettingsStore().settings.min_delivery_amount = "999";
    cartStore.replaceItemsFromOrder([{
      productId: "p-1", title: "Liquid Cherry", productTitle: "Liquid Cherry", groupName: "Жидкости",
      priceRub: 15, quantity: 1, image: "/img/liquid.png", variantId: null, variantName: null,
      groupId: "group-1", categoryId: "c_liquids_salt",
    }]);

    let submittedBody: Record<string, unknown> | undefined;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      if (url === "/api/card-payment/status") return createJsonResponse({ enabled: true, card_available: true, max_order_minor: 50000 });
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      if (url === "/api/agreements") return createJsonResponse({ items: [] });
      if (url === "/api/orders" && init?.method === "POST") {
        submittedBody = JSON.parse(String(init.body));
        return createJsonResponse({ success: true, order_id: "delivery-order" });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }));

    const wrapper = mount(CheckoutView, {
      global: { stubs: {
        MinDeliveryBanner: { template: "<div />" },
        DeliveryConditionsBanner: { template: "<div />" },
        CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
        LoyaltyBonusPopup: { template: "<div />" },
      } },
    });
    await flushPromises();

    await wrapper.get(".rz-review .rz-action").trigger("click");
    await wrapper.get(".rz-yandex .rz-choice").trigger("click");
    await flushPromises();
    expect(wrapper.get(".rz-payment").classes()).toContain("rz-payment--card-only");
    expect(wrapper.get(".rz-payment button[aria-label=Картой]").attributes("aria-pressed")).toBe("true");
    await wrapper.get(".rz-back").trigger("click");
    await wrapper.get(".rz-review .rz-action").trigger("click");
    expect(wrapper.get(".rz-yandex .rz-choice").attributes("aria-pressed")).toBe("true");
    expect(wrapper.get(".rz-total").text()).toContain("15 BYN");
    await wrapper.get(".rz-redeem").trigger("click");
    // Кэшбэк: списание ограничено 50% от 15 BYN → 7 целых рублей.
    expect(wrapper.get(".rz-total").text()).toContain("8 BYN");
    expect(wrapper.get(".rz-method > .rz-action").attributes("disabled")).toBeDefined();
    await wrapper.get('[data-test="delivery-address-input"]').setValue("ул. Советская, 12");
    expect(wrapper.get(".rz-method > .rz-action").attributes("disabled")).toBeUndefined();
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    await flushPromises();
    expect(submittedBody).toMatchObject({
      delivery_type: "delivery",
      delivery_address: "ул. Советская, 12",
      payment_method: "bank_transfer",
    });
    expect(submittedBody).not.toHaveProperty("cashback");
    expect(submittedBody).not.toHaveProperty("discount_amount");
    wrapper.unmount();
  });

  it("ignores a second tap on final confirmation while the order is being sent", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([{
      productId: "p-1", title: "Liquid Cherry", productTitle: "Liquid Cherry", groupName: "Жидкости",
      priceRub: 15, quantity: 1, image: "/img/liquid.png", variantId: null, variantName: null,
      groupId: "group-1", categoryId: "c_liquids_salt",
    }]);

    let orderPosts = 0;
    let releaseOrder: (() => void) | null = null;
    const orderGate = new Promise<void>((resolve) => { releaseOrder = resolve; });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      if (url === "/api/card-payment/status") return createJsonResponse({ enabled: false });
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      if (url === "/api/agreements") return createJsonResponse({ items: [] });
      if (url === "/api/orders" && init?.method === "POST") {
        orderPosts += 1;
        await orderGate;
        return createJsonResponse({ success: true, order_id: "single" });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }));

    const wrapper = mount(CheckoutView, {
      global: { stubs: {
        MinDeliveryBanner: { template: "<div />" },
        DeliveryConditionsBanner: { template: "<div />" },
        CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
        LoyaltyBonusPopup: { template: "<div />" },
      } },
    });
    await flushPromises();

    await wrapper.get(".rz-review .rz-action").trigger("click");
    const confirmation = wrapper.get(".rz-method > .rz-action");
    await confirmation.trigger("click");
    await confirmation.trigger("click");
    await flushPromises();
    expect(confirmation.attributes("disabled")).toBeDefined();
    expect(wrapper.find(".rz-accepted").exists()).toBe(false);
    releaseOrder?.();
    await flushPromises();
    expect(orderPosts).toBe(1);
    expect(wrapper.get(".rz-accepted").text()).toContain("Заказ принят");
    wrapper.unmount();
  });

  it("rechecks card status on submission before it sends the order", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([{
      productId: "p-1", title: "Liquid Cherry", productTitle: "Liquid Cherry", groupName: "Жидкости",
      priceRub: 15, quantity: 1, image: "/img/liquid.png", variantId: null, variantName: null,
      groupId: "group-1", categoryId: "c_liquids_salt",
    }]);

    // Статус карты при первичной загрузке отдаём сразу, а на повторный
    // запрос (он уходит при выборе способа оплаты) отвечаем вручную:
    // именно в этом окне кнопка «Оформить заказ» раньше гасла и мигала.
    let statusCalls = 0;
    let releaseStatus: (() => void) | null = null;
    let gate: Promise<void> | null = null;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      if (url === "/api/card-payment/status") {
        statusCalls += 1;
        if (gate) await gate;
        return createJsonResponse({ enabled: true, max_order_minor: 50000, card_available: true });
      }
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      if (url === "/api/agreements") return createJsonResponse({ items: [] });
      if (url === "/api/orders" && init?.method === "POST") {
        return createJsonResponse({ message: "Товар закончился" }, false, 409);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const wrapper = mount(CheckoutView, {
      global: { stubs: {
        MinDeliveryBanner: { template: "<div />" },
        DeliveryConditionsBanner: { template: "<div />" },
        CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
        LoyaltyBonusPopup: { template: "<div />" },
      } },
    });
    await flushPromises();
    await wrapper.get(".rz-review .rz-action").trigger("click");
    expect(statusCalls).toBe(1);
    await wrapper.get(".rz-payment button[aria-label=Картой]").trigger("click");
    expect(statusCalls).toBe(1);
    gate = new Promise<void>((resolve) => { releaseStatus = resolve; });
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    expect(statusCalls).toBe(2);
    expect(wrapper.get(".rz-method > .rz-action").attributes("disabled")).toBeDefined();
    releaseStatus?.();
    await flushPromises();
    wrapper.unmount();
  });

  it("does not show agreements even when the server has configured agreements", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([{
      productId: "p-1", title: "Liquid Cherry", productTitle: "Liquid Cherry", groupName: "Жидкости",
      priceRub: 15, quantity: 1, image: "/img/liquid.png", variantId: null, variantName: null,
      groupId: "group-1", categoryId: "cat-1",
    }]);

    const settingsStore = useSettingsStore();
    settingsStore.settings = {
      ...settingsStore.settings,
      order_agreement_main_text: "Основной текст соглашения из CRM.",
      order_agreement_small_text: "Мелкий текст из CRM.",
    };

    let submittedBody: any = null;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      if (url === "/api/card-payment/status") return createJsonResponse({ enabled: false });
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      if (url === "/api/agreements") {
        return createJsonResponse({
          items: [{ id: 7, title: "Условия оформления", modal_title: "Условия", body: "Текст." }],
        });
      }
      if (url === "/api/orders" && init?.method === "POST") {
        submittedBody = JSON.parse(String(init.body || "{}"));
        return createJsonResponse({ success: true, order_id: "confirm-1" });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }));

    const wrapper = mount(CheckoutView, {
      global: { stubs: {
        MinDeliveryBanner: { template: "<div />" },
        DeliveryConditionsBanner: { template: "<div />" },
        CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
        LoyaltyBonusPopup: { template: "<div />" },
      } },
    });
    await flushPromises();

    await wrapper.get(".rz-review .rz-action").trigger("click");
    await flushPromises();

    expect(wrapper.find(".rezonance-agreement").exists()).toBe(false);
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    await flushPromises();
    expect(submittedBody).not.toHaveProperty("accepted_agreement_ids");
    wrapper.unmount();
  });

  it("falls back to the configured confirmation text when the main agreement text is empty", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([{
      productId: "p-1", title: "Liquid Cherry", productTitle: "Liquid Cherry", groupName: "Жидкости",
      priceRub: 15, quantity: 1, image: "/img/liquid.png", variantId: null, variantName: null,
      groupId: "group-1", categoryId: "cat-1",
    }]);

    const settingsStore = useSettingsStore();
    settingsStore.settings = {
      ...settingsStore.settings,
      order_agreement_main_text: "",
      order_confirmation_text: "Текст подтверждения из настроек.",
      order_agreement_small_text: "",
    };

    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      if (url === "/api/card-payment/status") return createJsonResponse({ enabled: false });
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      if (url === "/api/agreements") return createJsonResponse({ items: [] });
      throw new Error(`Unexpected fetch: ${url}`);
    }));

    const wrapper = mount(CheckoutView, {
      global: { stubs: {
        MinDeliveryBanner: { template: "<div />" },
        DeliveryConditionsBanner: { template: "<div />" },
        CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
        LoyaltyBonusPopup: { template: "<div />" },
      } },
    });
    await flushPromises();

    await wrapper.get(".rz-review .rz-action").trigger("click");
    await flushPromises();

    expect(wrapper.find(".order-confirmation__title").exists()).toBe(false);
    expect(wrapper.find(".order-confirmation__small-text").exists()).toBe(false);
    wrapper.unmount();
  });





  it("uses modify endpoint in edit mode", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([
      {
        productId: "p-1",
        title: "Liquid Cherry",
        productTitle: "Liquid Cherry",
        groupName: "Жидкости",
        priceRub: 15,
        quantity: 1,
        image: "/img/liquid.png",
        variantId: null,
        variantName: null,
        groupId: "group-1",
        categoryId: "cat-1",
      },
    ]);
    cartStore.startOrderEdit("order-1", { revision: 0, originalItems: buildActiveOrder().items as any, options: { deliveryType: "pickup", paymentMethod: "card", redeem: false } });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) {
        return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      }
      if (url.startsWith("/api/orders/my-active")) {
        return createJsonResponse({ ...buildActiveOrder(), payment_type: "card", card_amount_minor: 1500, audit_revision: 0, additional_cost: 10 });
      }
      if (url === "/api/card-payment/status") return createJsonResponse({ enabled: false });
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      if (url === "/api/orders/order-1/modify-by-customer" && init?.method === "PUT") {
        return createJsonResponse({ success: true, order_id: "order-1" });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const wrapper = mount(CheckoutView, {
      global: {
        stubs: {
          MinDeliveryBanner: { template: "<div />" },
          DeliveryConditionsBanner: { template: "<div />" },
          AdminModal: { template: "<div><slot /></div>" },
          CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
          LoyaltyBonusPopup: { template: "<div />" },
        },
      },
    });

    await flushPromises();
    expect(wrapper.text()).toContain("Проверьте изменения");
    expect(wrapper.text()).toContain("Продолжить редактирование");
    await wrapper.get(".rz-review .rz-action").trigger("click");
    expect(wrapper.get(".rz-method > .rz-action").text()).toContain("Сохранить изменения");
    // Сумма неизменённого заказа берётся из сервера как есть.
    expect(wrapper.get(".rz-total").text()).toContain("10 BYN");
    await wrapper.get(".rz-yandex .rz-choice").trigger("click");
    await wrapper.get(".rz-redeem").trigger("click");
    expect(cartStore.editingOptions).toMatchObject({ deliveryType: "delivery", paymentMethod: "card", redeem: true });
    await wrapper.get(".rz-delivery > .rz-choice").trigger("click");
    expect(cartStore.editingOptions).toMatchObject({ deliveryType: "pickup", paymentMethod: "card", redeem: true });
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    await flushPromises();

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/orders/order-1/modify-by-customer",
      expect.objectContaining({
        method: "PUT",
      }),
    );
    const modifyCall = fetchMock.mock.calls.find(([url]) => String(url).includes("modify-by-customer"));
    const body = JSON.parse(String(modifyCall?.[1]?.body));
    expect(body.updated_payment_method).toBe("card");
    expect(body.expected_audit_revision).toBe(0);
    expect(cartStore.editingOrderId).toBeNull();
    expect(routerPush).toHaveBeenCalledWith(expect.objectContaining({ path: "/my-order" }));

    wrapper.unmount();
  });

  it("keeps original unit prices and uses the catalog price only for added units", () => {
    const cart = useCartStore();
    const original = buildActiveOrder().items.map(item => ({ ...item, price_per_unit: 12, cart_item: { ...item.cart_item, priceRub: 12 } }));
    cart.replaceItemsFromOrder(original as any);
    cart.startOrderEdit("order-1", { revision: 0, originalItems: original as any, options: { deliveryType: "pickup", paymentMethod: "cash", redeem: false } });
    cart.items[0].priceRub = 15;
    cart.updateQuantity("p-1", 2);
    expect(cart.itemTotal(cart.items[0])).toBe(27);
    expect(cart.totalAmount).toBe(27);
    cart.updateQuantity("p-1", 1);
    expect(cart.totalAmount).toBe(12);
  });

  it.each([[false, false], [true, false], [true, true]])("edits a fully redeemed pickup order, reapply = %s, frozen = %s", async (reapply, frozen) => {
    const cart = useCartStore();
    const order = { ...buildActiveOrder(), payment_type: "cash", audit_revision: 0, final_amount: 0, cashback_redeemed_minor: 1000 };
    cart.replaceItemsFromOrder(order.items);
    cart.startOrderEdit(order.id, { revision: 0, originalItems: order.items as any,
      options: { deliveryType: "pickup", paymentMethod: "cash", redeem: true } });
    let submitted;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/orders/my-active")) return createJsonResponse(order);
      if (url.startsWith("/api/product/")) return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      if (url === "/api/card-payment/status") return createJsonResponse({ enabled: false });
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary({ balanceMinor: 200, maxRedemptionPercent: 100, frozen }));
      if (url === "/api/orders/order-1/modify-by-customer" && init?.method === "PUT") {
        submitted = JSON.parse(String(init.body));
        return createJsonResponse({ success: true, order_id: order.id });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }));
    const wrapper = mount(CheckoutView);
    await flushPromises();
    await wrapper.get(".rz-review .rz-action").trigger("click");
    expect(wrapper.get(".rz-redeem").attributes("aria-checked")).toBe("true");
    expect(wrapper.get(".rz-total strong").text()).toBe("0 BYN");
    await wrapper.get(".rz-redeem").trigger("click");
    expect(wrapper.get(".rz-redeem").attributes("aria-checked")).toBe("false");
    expect(wrapper.get(".rz-total strong").text()).toBe("10 BYN");
    if (reapply) await wrapper.get(".rz-redeem").trigger("click");
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    await flushPromises();
    expect(submitted).toMatchObject({ cashback_redeem_byn: reapply ? 10 : 0, expected_final_amount: reapply ? 0 : 10 });
    wrapper.unmount();
  });

  it("blocks editing until the existing order and its chosen delivery are loaded", async () => {
    const cart = useCartStore();
    cart.replaceItemsFromOrder([{ productId: "p-1", title: "Товар", priceRub: 15, quantity: 1 }]);
    cart.startOrderEdit("order-1", { revision: 0, originalItems: buildActiveOrder().items as any, options: { deliveryType: "delivery", paymentMethod: "cash", redeem: true } });
    let resolveOrder!: (response: any) => void;
    const pending = new Promise(resolve => { resolveOrder = resolve; });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/orders/my-active")) return pending;
      if (url.startsWith("/api/product/")) return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      if (url === "/api/card-payment/status") return createJsonResponse({ enabled: false });
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      throw new Error(`Unexpected fetch: ${url}`);
    }));
    const wrapper = mount(CheckoutView, { global: { stubs: { CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" }, MinDeliveryBanner: true, DeliveryConditionsBanner: true, LoyaltyBonusPopup: true } } });
    await flushPromises();
    expect(wrapper.get(".rz-review .rz-action").attributes("disabled")).toBeDefined();
    const oldOrder = buildActiveOrder();
    resolveOrder(createJsonResponse({ ...oldOrder, audit_revision: 0, payment_type: "cash", additional_cost: 10, manual_order_discount_amount: 2, manual_order_discount_percent: 10, final_amount: 19, items: oldOrder.items.map(item => ({ ...item, manual_discount_amount: 3, total_price: 12 })) }));
    await flushPromises();
    expect(wrapper.get(".rz-review .rz-action").attributes("disabled")).toBeUndefined();
    await wrapper.get(".rz-review .rz-action").trigger("click");
    expect(wrapper.get(".rz-yandex .rz-choice").attributes("aria-pressed")).toBe("true");
    expect(wrapper.get(".rz-redeem").attributes("aria-checked")).toBe("true");
    await wrapper.get(".rz-delivery > .rz-choice").trigger("click");
    await wrapper.get(".rz-redeem").trigger("click");
    expect(wrapper.get(".rz-total").text()).toContain("19 BYN");
    await wrapper.get(".rz-back").trigger("click");
    await wrapper.get(".rz-gallery").trigger("click");
    await wrapper.get('.rz-counter button[aria-label^="Увеличить"]').trigger("click");
    await wrapper.get(".rz-review .rz-action").trigger("click");
    expect(wrapper.get(".rz-total").text()).toContain("32,5 BYN");
    wrapper.unmount();
  });

  it("redirects to my-order when create is blocked by active order", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([
      {
        productId: "p-1",
        title: "Liquid Cherry",
        productTitle: "Liquid Cherry",
        groupName: "Жидкости",
        priceRub: 15,
        quantity: 1,
        image: "/img/liquid.png",
        variantId: null,
        variantName: null,
        groupId: "group-1",
        categoryId: "cat-1",
      },
    ]);

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) {
        return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      }
      if (url === "/api/orders" && init?.method === "POST") {
        return createJsonResponse(
          {
            error: "active_order_exists",
            order_id: "order-1",
            order_number: 101,
          },
          false,
          409,
        );
      }
      if (url.startsWith("/api/loyalty/me")) {
        return createJsonResponse(buildLoyaltySnapshot());
      }
      if (url === "/api/loyalty/checkout-preview") {
        return createJsonResponse(buildLoyaltyPreview(0));
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const wrapper = mount(CheckoutView, {
      global: {
        stubs: {
          MinDeliveryBanner: { template: "<div />" },
          DeliveryConditionsBanner: { template: "<div />" },
          AdminModal: { template: "<div><slot /></div>" },
          CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
          LoyaltyBonusPopup: { template: "<div />" },
        },
      },
    });

    await flushPromises();
    await wrapper.get(".rz-review .rz-action").trigger("click");
    await flushPromises();
    expect(wrapper.find(".rezonance-agreement").exists()).toBe(false);
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    await flushPromises();

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/orders",
      expect.objectContaining({
        method: "POST",
      }),
    );
    expect(routerPush).toHaveBeenCalledWith("/my-order");

    wrapper.unmount();
  });

  it("does not pop the username modal on entry and shows the inline warning instead", async () => {
    // Клиент в Mini App без username: Telegram-контекст есть, username пуст.
    (window as any).Telegram = {
      WebApp: {
        initData: "signed_init_data",
        initDataUnsafe: { user: { id: 42, first_name: "NoName" } },
      },
    };

    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([{
      productId: "p-1", title: "Liquid Cherry", productTitle: "Liquid Cherry", groupName: "Жидкости",
      priceRub: 15, quantity: 1, image: "/img/liquid.png", variantId: null, variantName: null,
      groupId: "group-1", categoryId: "c_liquids_salt",
    }]);

    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      if (url === "/api/card-payment/status") return createJsonResponse({ enabled: false });
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      if (url === "/api/agreements") return createJsonResponse({ items: [] });
      throw new Error(`Unexpected fetch: ${url}`);
    }));

    const wrapper = mount(CheckoutView, {
      global: { stubs: {
        MinDeliveryBanner: { template: "<div />" },
        DeliveryConditionsBanner: { template: "<div />" },
        // Модалка видна только при open=true — как в реальной оболочке.
        CustomerModalShell: {
          props: ["open"],
          template: "<div v-if='open' class='modal-shell'><slot /><slot name='footer' /></div>",
        },
        LoyaltyBonusPopup: { template: "<div />" },
      } },
    });
    await flushPromises();

    await wrapper.get(".rz-review .rz-action").trigger("click");
    await wrapper.get(".rz-details-link").trigger("click");
    // Окно не всплывает само: при входе видна встроенная карточка-предупреждение.
    expect(wrapper.text()).not.toContain("Без username оформление заказа недоступно");
    expect(wrapper.find(".user-info-card-warning").exists()).toBe(true);
    expect(wrapper.text()).toContain("Как поставить username");

    // Модалка открывается только по явному действию клиента.
    const openButton = wrapper.findAll("button").find((b) => b.text() === "Как поставить username");
    expect(openButton).toBeTruthy();
    await openButton!.trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Без username оформление заказа недоступно");
    wrapper.unmount();
  });

  it("never flashes the username warning before Telegram data is synced", async () => {
    (window as any).Telegram = {
      WebApp: {
        initData: "signed_init_data",
        initDataUnsafe: { user: { id: 42, first_name: "NoName" } },
      },
    };

    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([{
      productId: "p-1", title: "Liquid Cherry", productTitle: "Liquid Cherry", groupName: "Жидкости",
      priceRub: 15, quantity: 1, image: "/img/liquid.png", variantId: null, variantName: null,
      groupId: "group-1", categoryId: "c_liquids_salt",
    }]);

    // Первый ответ по статусу карты «висит»: это гарантированно держит
    // компонент в состоянии до завершения синхронизации Telegram.
    let release: (() => void) | null = null;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      if (url === "/api/card-payment/status") {
        await gate;
        return createJsonResponse({ enabled: false });
      }
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      if (url === "/api/agreements") return createJsonResponse({ items: [] });
      throw new Error(`Unexpected fetch: ${url}`);
    }));

    const wrapper = mount(CheckoutView, {
      global: { stubs: {
        MinDeliveryBanner: { template: "<div />" },
        DeliveryConditionsBanner: { template: "<div />" },
        CustomerModalShell: {
          props: ["open"],
          template: "<div v-if='open' class='modal-shell'><slot /><slot name='footer' /></div>",
        },
        LoyaltyBonusPopup: { template: "<div />" },
      } },
    });

    // До синхронизации ни окна, ни предупреждения в карточке быть не должно.
    expect(wrapper.find(".modal-shell").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Нужен Telegram username");

    release?.();
    await flushPromises();

    await wrapper.get(".rz-review .rz-action").trigger("click");
    await wrapper.get(".rz-details-link").trigger("click");
    // После синхронизации предупреждение появляется — и остаётся на месте.
    expect(wrapper.text()).toContain("Нужен Telegram username");
    expect(wrapper.find(".user-info-card-warning").exists()).toBe(true);
    wrapper.unmount();
  });

  it("reopens the global authorization gate if the server starts requiring it", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([{
      productId: "p-referral",
      title: "Liquid",
      productTitle: "Liquid",
      groupName: "Liquids",
      priceRub: 15,
      quantity: 1,
      image: "/img/liquid.png",
      variantId: null,
      variantName: null,
      groupId: "group-1",
      categoryId: "c_liquids_salt",
    }]);

    let submittedBody: any = null;
    const gateRequired = vi.fn();
    window.addEventListener("referral-authorization-required", gateRequired);
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) {
        return createJsonResponse({ id: "p-referral", hasVariants: false, stock: 10 });
      }
      if (url.startsWith("/api/cashback/me")) return createJsonResponse(buildCashbackSummary());
      if (url === "/api/orders" && init?.method === "POST") {
        submittedBody = JSON.parse(String(init.body || "{}"));
        return createJsonResponse({
          error: "referral_authorization_required",
          message: "Укажите username пригласившего",
          attempts_used: 0,
          attempts_remaining: 3,
        }, false, 428);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const wrapper = mount(CheckoutView, {
      global: { stubs: {
        MinDeliveryBanner: { template: "<div />" },
        DeliveryConditionsBanner: { template: "<div />" },
        CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
        LoyaltyBonusPopup: { template: "<div />" },
      } },
    });

    await flushPromises();
    await wrapper.get(".rz-review .rz-action").trigger("click");
    await flushPromises();
    expect(wrapper.find(".rezonance-agreement").exists()).toBe(false);
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    await flushPromises();
    expect(gateRequired).toHaveBeenCalledTimes(1);
    expect(routerPush).not.toHaveBeenCalledWith("/my-order");
    window.removeEventListener("referral-authorization-required", gateRequired);
    wrapper.unmount();
  });

  it("does not show loyalty options and reopens invalid Telegram username", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([
      {
        productId: "p-1",
        title: "Liquid Cherry",
        productTitle: "Liquid Cherry",
        groupName: "Liquids",
        priceRub: 15,
        quantity: 1,
        image: "/img/liquid.png",
        variantId: null,
        variantName: null,
        groupId: "group-1",
        categoryId: "c_liquids_salt",
      },
    ]);

    (window as any).Telegram = undefined;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) {
        return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      }
      if (url.startsWith("/api/loyalty/me")) {
        return createJsonResponse(buildLoyaltySnapshot());
      }
      if (url === "/api/loyalty/checkout-preview") {
        return createJsonResponse(buildLoyaltyPreview(0));
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const wrapper = mount(CheckoutView, {
      global: {
        stubs: {
          MinDeliveryBanner: { template: "<div />" },
          DeliveryConditionsBanner: { template: "<div />" },
          AdminModal: { template: "<div><slot /></div>" },
          CustomerModalShell: { props: ["open"], template: "<div v-if='open'><slot /><slot name='footer' /></div>" },
          LoyaltyBonusPopup: { template: "<div />" },
        },
      },
    });

    await flushPromises();
    await flushPromises();

    await wrapper.get(".rz-review .rz-action").trigger("click");
    await wrapper.get(".rz-details-link").trigger("click");
    expect(wrapper.find(".loyalty-card").exists()).toBe(false);
    expect(wrapper.find(".user-info-input").exists()).toBe(true);

    await wrapper.get('input[aria-label="Telegram username"]').setValue("bad");
    await wrapper.findAll("button").find((button) => button.text() === "Готово")!.trigger("click");
    expect(wrapper.find('input[aria-label="Telegram username"]').exists()).toBe(false);
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    expect(wrapper.get('input[aria-label="Telegram username"]').attributes("aria-invalid")).toBe("true");
    expect(wrapper.get("#checkout-username-error").text()).toContain("от 5 до 32");
    wrapper.unmount();
  });

  it("hides the loyalty widget when no discount is available", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([
      {
        productId: "p-1",
        title: "Liquid Cherry",
        productTitle: "Liquid Cherry",
        groupName: "Жидкости",
        priceRub: 15,
        quantity: 1,
        image: "/img/liquid.png",
        variantId: null,
        variantName: null,
        groupId: "group-1",
        categoryId: "c_liquids_salt",
      },
      {
        productId: "p-2",
        title: "Snus Mint",
        productTitle: "Snus Mint",
        groupName: "Снюс",
        priceRub: 8,
        quantity: 1,
        image: "/img/snus.png",
        variantId: null,
        variantName: null,
        groupId: "group-2",
        categoryId: "c_1762276690872_0lxz",
      },
      {
        productId: "p-3",
        title: "Disposable Mint",
        productTitle: "Disposable Mint",
        groupName: "Одноразки",
        priceRub: 25,
        quantity: 1,
        image: "/img/disposable.png",
        variantId: null,
        variantName: null,
        groupId: "group-3",
        categoryId: "c_disposables",
      },
      {
        productId: "p-4",
        title: "Device X",
        productTitle: "Device X",
        groupName: "Устройства",
        priceRub: 55,
        quantity: 1,
        image: "/img/device.png",
        variantId: null,
        variantName: null,
        groupId: "group-4",
        categoryId: "c_devices",
      },
    ]);

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) {
        return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      }
      if (url.startsWith("/api/loyalty/me")) {
        return createJsonResponse(buildLoyaltySnapshot());
      }
      if (url === "/api/loyalty/checkout-preview") {
        return createJsonResponse(buildMultiCategoryLoyaltyPreview());
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const wrapper = mount(CheckoutView, {
      global: {
        stubs: {
          MinDeliveryBanner: { template: "<div />" },
          DeliveryConditionsBanner: { template: "<div />" },
          AdminModal: { template: "<div><slot /></div>" },
          CustomerModalShell: { template: "<div><slot /><slot name='footer' /></div>" },
          LoyaltyBonusPopup: { template: "<div />" },
        },
      },
    });

    await flushPromises();
    await flushPromises();

    expect(wrapper.find(".loyalty-card").exists()).toBe(false);
    expect(wrapper.find(".loyalty-progress-value").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("До скидки");

    wrapper.unmount();
  });

});

