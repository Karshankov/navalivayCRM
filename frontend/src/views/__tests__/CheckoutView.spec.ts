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
    promo_code_text: "SAVE10",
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
    promo_blocked: false,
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
    promo_blocked: false,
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
    promo_blocked: false,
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
    promo_blocked: false,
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
    promo_blocked: false,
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
      if (url.startsWith("/api/loyalty/me")) return createJsonResponse(buildLoyaltySnapshot());
      if (url === "/api/loyalty/checkout-preview") return createJsonResponse(buildLoyaltyPreview(0));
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

  it("показывает демонстрационный кэшбэк без данных API", async () => {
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
      if (url.startsWith("/api/loyalty/me")) {
        return createJsonResponse({ found: false, categories: [] });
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
      if (url.startsWith("/api/loyalty/me")) return createJsonResponse(buildLoyaltySnapshot());
      if (url === "/api/loyalty/checkout-preview") return createJsonResponse(buildLoyaltyPreview(0));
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
      if (url.startsWith("/api/loyalty/me")) return createJsonResponse(buildLoyaltySnapshot());
      if (url === "/api/loyalty/checkout-preview") return createJsonResponse(buildLoyaltyPreview(0));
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
      if (url.startsWith("/api/loyalty/me")) return createJsonResponse(buildLoyaltySnapshot());
      if (url === "/api/loyalty/checkout-preview") return createJsonResponse(buildLoyaltyPreview(0));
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
      if (url.startsWith("/api/loyalty/me")) return createJsonResponse(buildLoyaltySnapshot());
      if (url === "/api/loyalty/checkout-preview") return createJsonResponse(buildLoyaltyPreview(0));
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
      if (url.startsWith("/api/loyalty/me")) return createJsonResponse(buildLoyaltySnapshot());
      if (url === "/api/loyalty/checkout-preview") return createJsonResponse(buildLoyaltyPreview(0));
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
      if (url.startsWith("/api/loyalty/me")) return createJsonResponse(buildLoyaltySnapshot());
      if (url === "/api/loyalty/checkout-preview") return createJsonResponse(buildLoyaltyPreview(0));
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
    expect(wrapper.get(".rz-payment").classes()).toContain("rz-payment--card-only");
    expect(wrapper.get(".rz-payment button[aria-label=Картой]").attributes("aria-pressed")).toBe("true");
    await wrapper.get(".rz-back").trigger("click");
    await wrapper.get(".rz-review .rz-action").trigger("click");
    expect(wrapper.get(".rz-yandex .rz-choice").attributes("aria-pressed")).toBe("true");
    expect(wrapper.get(".rz-total").text()).toContain("15 BYN");
        await wrapper.get(".rz-method > .rz-action").trigger("click");
    expect(submittedBody).toBeUndefined();
    await wrapper.get("input[autocomplete=street-address]").setValue("Тестовая улица, 1");
    await wrapper.get("input[autocomplete=tel]").setValue("+375291234567");
    await wrapper.get(".rz-redeem").trigger("click");
    expect(wrapper.get(".rz-method > .rz-action").attributes("disabled")).toBeDefined();
    await wrapper.get(".rz-redeem").trigger("click");
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    await flushPromises();
    expect(submittedBody).toMatchObject({
      delivery_type: "delivery",
      delivery_address: "Тестовая улица, 1",
      phone: "+375291234567",
      payment_method: "card",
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
      if (url.startsWith("/api/loyalty/me")) return createJsonResponse(buildLoyaltySnapshot());
      if (url === "/api/loyalty/checkout-preview") return createJsonResponse(buildLoyaltyPreview(0));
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
      if (url.startsWith("/api/loyalty/me")) return createJsonResponse(buildLoyaltySnapshot());
      if (url === "/api/loyalty/checkout-preview") return createJsonResponse(buildLoyaltyPreview(0));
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

  it("renders configured agreement texts on the confirmation screen and auto-accepts active agreements", async () => {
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
      if (url.startsWith("/api/loyalty/me")) return createJsonResponse(buildLoyaltySnapshot());
      if (url === "/api/loyalty/checkout-preview") return createJsonResponse(buildLoyaltyPreview(0));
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

    const confirmation = wrapper.find(".rezonance-agreement");
    expect(confirmation.exists()).toBe(true);
    expect(confirmation.find(".order-confirmation__title").exists()).toBe(false);
    expect(confirmation.find(".order-confirmation__small-text").exists()).toBe(false);
    expect(wrapper.get(".rz-method > .rz-action").text()).toBe("Оформить заказ");

    await confirmation.get('input[type="checkbox"]').setValue(true);
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    await flushPromises();
    expect(submittedBody.accepted_agreement_ids).toEqual([7]);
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
      if (url.startsWith("/api/loyalty/me")) return createJsonResponse(buildLoyaltySnapshot());
      if (url === "/api/loyalty/checkout-preview") return createJsonResponse(buildLoyaltyPreview(0));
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
    let promoValidateBody: any = null;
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
    cartStore.startOrderEdit("order-1", { promoCode: "SAVE10" });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) {
        return createJsonResponse({ id: "p-1", hasVariants: false, stock: 10 });
      }
      if (url.startsWith("/api/orders/my-active")) {
        return createJsonResponse(buildActiveOrder());
      }
      if (url.startsWith("/api/loyalty/me")) {
        return createJsonResponse(buildLoyaltySnapshot());
      }
      if (url === "/api/loyalty/checkout-preview") {
        const body = JSON.parse(String(init?.body || "{}"));
        const applied = Number(body?.items?.[0]?.loyalty_units_applied || 0);
        return createJsonResponse(buildLoyaltyPreview(applied));
      }
      if (url === "/api/promo/validate") {
        promoValidateBody = JSON.parse(String(init?.body || "{}"));
        return createJsonResponse({
          valid: true,
          discount_type: "fixed",
          discount_value: 10,
          calculated_discount: 5,
          description: "Promo",
        });
      }
      if (url === "/api/orders/order-1/modify-by-customer" && init?.method === "PUT") {
        return createJsonResponse({ success: true });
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
    expect(wrapper.text()).toContain("Редактирование заказа");
    expect(wrapper.text()).toContain("Вы меняете оформленный заказ");
    expect(wrapper.text()).toContain("После сохранения мы обновим состав заказа.");
    expect(wrapper.text()).not.toContain("Заказ №101");
    expect(wrapper.text()).not.toContain("№101");

    await wrapper.find(".submit-button").trigger("click");
    await flushPromises();

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/orders/order-1/modify-by-customer",
      expect.objectContaining({
        method: "PUT",
      }),
    );
    expect(promoValidateBody?.editing_order_id).toBe("order-1");
    expect(cartStore.editingOrderId).toBeNull();
    expect(routerPush).toHaveBeenCalledWith("/my-order");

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
    expect(wrapper.find(".rezonance-agreement").exists()).toBe(true);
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

  it("checks the card limit against the order after real loyalty discounts", async () => {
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
        return createJsonResponse({ enabled: true, max_order_minor: 1000, card_available: true });
      }
      if (url.startsWith("/api/loyalty/me")) {
        return createJsonResponse(buildLoyaltySnapshot());
      }
      if (url === "/api/loyalty/checkout-preview") {
        const body = JSON.parse(String(init?.body || "{}"));
        const applied = Number(body?.items?.[0]?.loyalty_units_applied || 0);
        return createJsonResponse(buildLoyaltyPreview(applied));
      }
      if (url === "/api/orders" && init?.method === "POST") {
        submittedBody = JSON.parse(String(init.body || "{}"));
        return createJsonResponse({ success: true, order_id: "order-loyalty" });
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

    await wrapper.get(".rz-review .rz-action").trigger("click");
    expect(wrapper.get(".rz-payment .rz-choice--unavailable").text()).toContain("Недоступно");
    await wrapper.get(".rz-details-link").trigger("click");
    await wrapper.get(".loyalty-line-button").trigger("click");
    await flushPromises();
    await flushPromises();
    await wrapper.get(".rz-payment button[aria-label=Картой]").trigger("click");
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    await flushPromises();
    expect(submittedBody.payment_method).toBe("card");
    expect(submittedBody.items[0].loyalty_units_applied).toBe(1);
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
      if (url.startsWith("/api/loyalty/me")) return createJsonResponse(buildLoyaltySnapshot());
      if (url === "/api/loyalty/checkout-preview") return createJsonResponse(buildLoyaltyPreview(0));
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
      if (url.startsWith("/api/loyalty/me")) return createJsonResponse(buildLoyaltySnapshot());
      if (url === "/api/loyalty/checkout-preview") return createJsonResponse(buildLoyaltyPreview(0));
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
      if (url.startsWith("/api/loyalty/me")) return createJsonResponse(buildLoyaltySnapshot());
      if (url === "/api/loyalty/checkout-preview") return createJsonResponse(buildLoyaltyPreview(0));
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
    expect(wrapper.find(".rezonance-agreement").exists()).toBe(true);
    await wrapper.get(".rz-method > .rz-action").trigger("click");
    await flushPromises();
    expect(gateRequired).toHaveBeenCalledTimes(1);
    expect(routerPush).not.toHaveBeenCalledWith("/my-order");
    window.removeEventListener("referral-authorization-required", gateRequired);
    wrapper.unmount();
  });

  it("shows browser loyalty options and reopens invalid Telegram username", async () => {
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
    let resolvePromo!: (value: ReturnType<typeof createJsonResponse>) => void;
    const promoResponse = new Promise<ReturnType<typeof createJsonResponse>>((resolve) => {
      resolvePromo = resolve;
    });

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
      if (url === "/api/promo/validate") {
        return promoResponse;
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
    expect(wrapper.find(".loyalty-card").exists()).toBe(true);
    expect(wrapper.findAll(".loyalty-tab")).toHaveLength(0);
    expect(wrapper.find(".loyalty-card-title-main").text()).toBe(
      "Доступны скидки по бонусной карте",
    );
    expect(wrapper.find(".loyalty-available-title").text()).toBe("На жидкость");
    expect(wrapper.find(".loyalty-progress-value").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("До скидки");
    expect(wrapper.find(".user-info-input").exists()).toBe(true);

    // Триггер ввода промокода удалён из клиентского checkout.
    expect(wrapper.find(".promo-open-link").exists()).toBe(false);
    expect(wrapper.find(".promo-open-btn").exists()).toBe(false);
    expect(wrapper.find(".loyalty-card").exists()).toBe(true);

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

  it("shows product types instead of flavors and allows only one bonus in the earned category", async () => {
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
        title: "Device X",
        productTitle: "Device X",
        groupName: "Устройства",
        priceRub: 55,
        quantity: 1,
        image: "/img/device.png",
        variantId: null,
        variantName: null,
        groupId: "group-3",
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
        return createJsonResponse(buildSingleBonusChoicePreview());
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

    const loyaltySection = wrapper.find(".loyalty-section");
    expect(loyaltySection.findAll(".loyalty-available-title").map((item) => item.text())).toEqual([
      "На жидкость",
      "На снюс",
    ]);
    expect(loyaltySection.text()).not.toContain("Liquid Cherry");
    expect(loyaltySection.text()).not.toContain("Snus Mint");
    expect(loyaltySection.text()).not.toContain("Device X");

    const buttons = wrapper.findAll(".loyalty-line-button");
    expect(buttons).toHaveLength(2);
    expect(buttons.map((button) => button.text())).toEqual(["Применить", "Применить"]);

    await buttons[0].trigger("click");
    await flushPromises();
    await flushPromises();

    const refreshedButtons = wrapper.findAll(".loyalty-line-button");
    expect(refreshedButtons).toHaveLength(1);
    expect(refreshedButtons[0].text()).toBe("Применено");
    expect(wrapper.findAll(".loyalty-line-state").map((item) => item.text())).toContain("Бонус уже выбран");

    expect(wrapper.findAll(".loyalty-available-category")).toHaveLength(2);
    expect(wrapper.text()).not.toContain("На устройство");
    expect(wrapper.find(".loyalty-progress-value").exists()).toBe(false);

    wrapper.unmount();
  });

  it("allows bonus selection in different categories within one order", async () => {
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
        title: "Device X",
        productTitle: "Device X",
        groupName: "Устройства",
        priceRub: 55,
        quantity: 1,
        image: "/img/device.png",
        variantId: null,
        variantName: null,
        groupId: "group-3",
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
        return createJsonResponse(buildCrossCategoryMultiBonusPreview());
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

    await wrapper.findAll(".loyalty-line-button")[0].trigger("click");
    await flushPromises();
    await flushPromises();

    const categoryCards = wrapper.findAll(".loyalty-available-category");
    expect(categoryCards).toHaveLength(3);
    const deviceCard = categoryCards.find(
      (card) => card.find(".loyalty-available-title").text() === "На устройство",
    );
    expect(deviceCard).toBeDefined();

    const deviceButton = deviceCard!.find(".loyalty-line-button");
    expect(deviceButton.text()).toBe("Применить");
    await deviceButton.trigger("click");
    await flushPromises();
    expect(cartStore.items.find((item) => item.productId === "p-3")?.loyaltyUnitsApplied).toBe(1);

    wrapper.unmount();
  });

  it("hides variants and internally applies the bonus to the highest-priced eligible line", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([
      {
        productId: "pasito",
        title: "PASITO 2",
        productTitle: "PASITO 2",
        groupName: "Устройства",
        priceRub: 75,
        quantity: 1,
        image: null,
        variantId: "variant-black",
        variantName: "Black",
        groupId: "devices",
        categoryId: "c_devices",
      },
      {
        productId: "pasito",
        title: "PASITO 2",
        productTitle: "PASITO 2",
        groupName: "Устройства",
        priceRub: 85,
        quantity: 1,
        image: null,
        variantId: "variant-silver",
        variantName: "Silver",
        groupId: "devices",
        categoryId: "c_devices",
      },
    ]);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith("/api/product/")) {
          return createJsonResponse({ id: "pasito", hasVariants: true, stock: 10 });
        }
        if (url.startsWith("/api/loyalty/me")) {
          return createJsonResponse(buildLoyaltySnapshot());
        }
        if (url === "/api/loyalty/checkout-preview") {
          return createJsonResponse(buildVariantChoicePreview());
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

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

    const loyaltySection = wrapper.find(".loyalty-section");
    expect(loyaltySection.findAll(".loyalty-available-title").map((item) => item.text())).toEqual([
      "На устройство",
    ]);
    expect(loyaltySection.text()).not.toContain("PASITO 2");
    expect(loyaltySection.text()).not.toContain("Black");
    expect(loyaltySection.text()).not.toContain("Silver");

    await loyaltySection.find(".loyalty-line-button").trigger("click");
    await flushPromises();
    expect(cartStore.items.find((item) => item.variantId === "variant-black")?.loyaltyUnitsApplied || 0).toBe(0);
    expect(cartStore.items.find((item) => item.variantId === "variant-silver")?.loyaltyUnitsApplied).toBe(1);

    wrapper.unmount();
  });

  it("does not show a promo entry point in wholesale checkout", async () => {
    const cartStore = useCartStore();
    const wholesaleStore = useWholesaleStore();
    wholesaleStore.applyOrderWholesaleContext({
      code: "500",
      secret: "wholesale-secret",
      label: "Опт от 500 BYN",
      minOrderAmount: 500,
    });
    cartStore.replaceItemsFromOrder([
      {
        productId: "p-wholesale",
        title: "Wholesale Liquid",
        productTitle: "Wholesale Liquid",
        groupName: "Жидкости",
        priceRub: 9.5,
        quantity: 60,
        image: "/img/liquid.png",
        variantId: null,
        variantName: null,
        groupId: "group-wholesale",
        categoryId: "cat-wholesale",
      },
    ]);

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) {
        return createJsonResponse({ id: "p-wholesale", hasVariants: false, stock: 100 });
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
    expect(wrapper.find(".promo-open-link").exists()).toBe(false);
    expect(wrapper.find(".promo-open-btn").exists()).toBe(false);

    wrapper.unmount();
  });

  it("restores a gift promo when editing a wholesale order", async () => {
    const cartStore = useCartStore();
    const wholesaleStore = useWholesaleStore();
    const cartItem = {
      productId: "p-wholesale-edit",
      title: "Wholesale Liquid",
      productTitle: "Wholesale Liquid",
      groupName: "Жидкости",
      priceRub: 9.5,
      quantity: 60,
      image: "/img/liquid.png",
      variantId: null,
      variantName: null,
      groupId: "group-wholesale",
      categoryId: "cat-wholesale",
    };
    cartStore.replaceItemsFromOrder([cartItem]);
    cartStore.startOrderEdit("order-wholesale-edit", { promoCode: "WHOLESALEGIFT" });
    wholesaleStore.applyOrderWholesaleContext({
      code: "500",
      secret: "wholesale-secret",
      label: "Опт от 500 BYN",
      minOrderAmount: 500,
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/product/")) {
        return createJsonResponse({ id: "p-wholesale-edit", hasVariants: false, stock: 100 });
      }
      if (url.startsWith("/api/orders/my-active")) {
        return createJsonResponse({
          ...buildActiveOrder(),
          id: "order-wholesale-edit",
          total_amount: 570,
          discount_amount: 0,
          final_amount: 570,
          promo_code_text: "WHOLESALEGIFT",
          is_wholesale: true,
          wholesale_code: "500",
          wholesale_secret: "wholesale-secret",
          wholesale_tier_label: "Опт от 500 BYN",
          wholesale_min_amount: 500,
          items: [{
            ...buildActiveOrder().items[0],
            product_id: "p-wholesale-edit",
            quantity: 60,
            price_per_unit: 9.5,
            total_price: 570,
            cart_item: cartItem,
          }],
        });
      }
      if (url === "/api/promo/validate") {
        return createJsonResponse({
          valid: true,
          discount_type: "fixed",
          discount_value: 25,
          calculated_discount: 0,
          customer_description: "Подарок из рулетки",
          has_gift: 1,
        });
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
    expect(wrapper.find(".promo-open-link").exists()).toBe(false);
    expect(wrapper.find(".promo-code-text").exists()).toBe(false);
    expect(wrapper.find(".promo-open-link").exists()).toBe(false);

    wrapper.unmount();
  });

  it("открывает промокод из панели данных заказа", async () => {
    const cartStore = useCartStore();
    cartStore.replaceItemsFromOrder([{
      productId: "p-row", title: "Row item", productTitle: "Row item",
      groupName: "Liquids", priceRub: 30, quantity: 1, image: "/img/item.png",
      variantId: null, variantName: null, groupId: "group-1", categoryId: "c_liquids_salt",
    }]);

    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/card-payment/status")) {
        return createJsonResponse({ enabled: false });
      }
      if (url.startsWith("/api/loyalty/me")) {
        return createJsonResponse({ found: false, categories: [] });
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
    expect(wrapper.get(".rz-method > .rz-action").text()).toBe("Оформить заказ");
    await wrapper.get(".rz-details-link").trigger("click");
    expect(wrapper.get(".rezonance-details-button").text()).toBe("Ввести промокод");
    wrapper.unmount();
  });
});

