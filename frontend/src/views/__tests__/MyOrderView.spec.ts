import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount } from "@vue/test-utils";
import { useCartStore } from "@/stores/cart";
import { useCatalogStore } from "@/stores/catalog";
import MyOrderView from "@/views/MyOrderView.vue";

const routerPush = vi.fn();

vi.mock("vue-router", () => ({
  useRouter: () => ({
    push: routerPush,
  }),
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

function buildOrder(
  status: "new" | "in_progress",
  pickupCellNumber: number | null = null,
) {
  return {
    found: true,
    id: "order-1",
    order_number: 101,
    status,
    pickup_cell_number: pickupCellNumber,
    delivery_type: "pickup",
    delivery_address: null,
    phone: null,
    notes: null,
    total_amount: 30,
    discount_amount: 0,
    final_amount: 30,
    telegram_username: "customer_one",
    client_number: "0042",
    pickup_barcode: "123456789012",
    expected_cashback_minor: 90,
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
        quantity: 2,
        price_per_unit: 15,
        discount_amount: 0,
        total_price: 30,
        total_cost: 0,
        image: "/img/liquid.png",
        group_name: "Жидкости",
        variant_name: null,
        cart_item: {
          productId: "p-1",
          title: "Liquid Cherry",
          priceRub: 15,
          quantity: 2,
        },
      },
    ],
  };
}

function mountOrder() {
  return mount(MyOrderView, { global: { stubs: { Teleport: true } } });
}

const cancelledResponse = { success: true, order_id: "order-1", status: "cancelled" };

describe("MyOrderView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.spyOn(useCatalogStore(), "fetchAllProducts").mockResolvedValue();
    localStorage.clear();
    routerPush.mockReset();
    vi.stubGlobal("fetch", vi.fn(async () => createJsonResponse(buildOrder("new"))));
    (window as any).Telegram = {
      WebApp: {
        initData: "signed_init_data",
        initDataUnsafe: {
          user: {
            id: 1,
            username: "customer_one",
          },
        },
      },
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("shows the assembled state only after the server changes status", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-24T10:01:59Z"));
    let payload = buildOrder("new", 4);
    vi.stubGlobal("fetch", vi.fn(async () => createJsonResponse(payload)));
    const wrapper = mountOrder();
    await flushPromises();

    expect(wrapper.get(".assembling-slot").text()).toContain("Обычно занимает 2–3 минуты");
    expect(wrapper.find('[role="timer"]').exists()).toBe(false);
    expect(wrapper.find(".ready-slot").exists()).toBe(false);
    expect(wrapper.find(".pickup").exists()).toBe(false);

    await vi.advanceTimersByTimeAsync(120_000);
    expect(wrapper.find(".ready-slot").exists()).toBe(false);
    expect(wrapper.find(".pickup").exists()).toBe(false);

    payload = buildOrder("in_progress", 4);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(wrapper.find(".assembling-slot").exists()).toBe(false);
    expect(wrapper.get(".ready-slot").text()).toContain("Заказ собран");
    expect(wrapper.find(".pickup-number").exists()).toBe(false);
    expect(wrapper.get(".pickup").text()).toBe("Штрих-код для получения");
    expect(wrapper.get(".barcode").attributes("aria-label")).toBe("Штрихкод для получения заказа");
    expect(wrapper.get(".order-facts").text()).toContain("+0,90 BYN");
    expect(wrapper.text()).not.toContain("0042");
    wrapper.unmount();
  });

  it("shows delivery instructions without a pickup code for delivery", async () => {
    const payload = { ...buildOrder("in_progress"), delivery_type: "delivery" };
    vi.stubGlobal("fetch", vi.fn(async () => createJsonResponse(payload)));
    const wrapper = mountOrder();
    await flushPromises();

    expect(wrapper.get(".ready-slot").text()).toContain("Дождитесь сообщения в Telegram");
    expect(wrapper.find(".barcode").exists()).toBe(false);
    wrapper.unmount();
  });

  it("does not invent a number for an assembled order without a cell", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => createJsonResponse(buildOrder("in_progress"))));
    const wrapper = mountOrder();
    await flushPromises();
    expect(wrapper.find(".ready-slot").exists()).toBe(true);
    expect(wrapper.find(".pickup-number").exists()).toBe(false);
    // Когда у клиента ещё нет номера — показываем заглушку без штрихкода.
    const noNumberPayload = { ...buildOrder("in_progress"), client_number: null, pickup_barcode: null };
    vi.stubGlobal("fetch", vi.fn(async () => createJsonResponse(noNumberPayload)));
    const wrapperNoNumber = mountOrder();
    await flushPromises();
    expect(wrapperNoNumber.get(".pickup").text()).toContain("Код для получения пока недоступен");
    wrapperNoNumber.unmount();

    wrapper.unmount();
  });

  it("shows four photos, the overflow count and all actual rows in a sheet", async () => {
    const payload = buildOrder("new");
    payload.items = Array.from({ length: 12 }, (_, index) => ({
      ...payload.items[0],
      id: `item-${index}`,
      product_id: `product-${index}`,
    }));
    payload.final_amount = 359.75;
    vi.stubGlobal("fetch", vi.fn(async () => createJsonResponse(payload)));
    const wrapper = mountOrder();
    await flushPromises();
    const toggle = wrapper.get(".composition-toggle");
    expect(toggle.attributes("aria-expanded")).toBe("false");
    expect(toggle.text()).toContain("24 товара");
    expect(wrapper.findAll(".mini-thumb")).toHaveLength(4);
    expect(wrapper.get(".more-thumbs").text()).toBe("+8");
    expect(wrapper.get(".order-due").text()).toContain("359,75");
    await toggle.trigger("click");
    expect(toggle.attributes("aria-expanded")).toBe("true");
    expect(wrapper.findAll(".item")).toHaveLength(12);
    expect(wrapper.get(".item").text()).toContain("Liquid Cherry");
    expect(wrapper.get(".item").text()).toContain("2 шт.");
    await wrapper.get(".sheet-action").trigger("click");
    expect(toggle.attributes("aria-expanded")).toBe("false");
    wrapper.unmount();
  });

  it("opens the existing cart editing flow", async () => {
    const wrapper = mountOrder();
    await flushPromises();
    await wrapper.get(".actions .primary").trigger("click");
    expect(useCartStore().editingOrderId).toBe("order-1");
    expect(useCartStore().items).toHaveLength(1);
    expect(routerPush).toHaveBeenCalledWith({ name: "category", params: { slug: "zhidkosti" } });
    wrapper.unmount();
  });

  it("cancels the order through the authenticated existing endpoint", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(createJsonResponse(buildOrder("new")))
      .mockResolvedValueOnce(createJsonResponse(cancelledResponse));
    vi.stubGlobal("fetch", request);
    const wrapper = mountOrder();
    await flushPromises();
    const cartStore = useCartStore();
    cartStore.items = [{ productId: "p1", quantity: 1, title: "T", priceRub: 10 }] as any;
    await wrapper.get(".actions .secondary").trigger("click");
    await wrapper.get(".sheet-danger").trigger("click");
    await flushPromises();
    expect(request).toHaveBeenLastCalledWith("/api/orders/order-1/cancel-by-customer", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ telegram_id: "1", telegram_username: "customer_one" }),
    }));
    expect(cartStore.items).toHaveLength(0);
    expect(wrapper.text()).toContain("Заказ отменён");
    wrapper.unmount();
  });

  it("keeps the order and displays the server error when cancellation fails", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(createJsonResponse(buildOrder("new")))
      .mockResolvedValueOnce(createJsonResponse({ message: "Заказ уже выдан" }, false, 409));
    vi.stubGlobal("fetch", request);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const wrapper = mountOrder();
    await flushPromises();

    await wrapper.get(".actions .secondary").trigger("click");
    expect(request).toHaveBeenCalledTimes(1);
    await wrapper.get(".sheet-danger").trigger("click");
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe("Заказ уже выдан");
    expect(wrapper.find(".hero").exists()).toBe(true);
    expect(wrapper.find(".ao-reason-form").exists()).toBe(false);
    wrapper.unmount();
  });

  it("sends cancellation feedback and validates the other reason before showing thanks", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(createJsonResponse(buildOrder("new")))
      .mockResolvedValueOnce(createJsonResponse(cancelledResponse))
      .mockResolvedValueOnce(createJsonResponse({ success: true }));
    vi.stubGlobal("fetch", request);
    const wrapper = mountOrder();
    await flushPromises();
    await wrapper.get(".actions .secondary").trigger("click");
    await wrapper.get(".sheet-danger").trigger("click");
    await flushPromises();

    const send = wrapper.get(".ao-reason-send");
    expect(send.attributes("disabled")).toBeDefined();
    for (const reason of ["cheaper", "today", "other"]) {
      await wrapper.get(`input[value="${reason}"]`).setValue(true);
      expect(send.attributes("disabled") === undefined).toBe(reason !== "other");
    }
    await wrapper.get("textarea").setValue("   ");
    expect(send.attributes("disabled")).toBeDefined();
    await wrapper.get("textarea").setValue("Изменились планы");
    expect(send.attributes("disabled")).toBeUndefined();
    const toastSpy = vi.fn();
    window.addEventListener("app-toast", toastSpy);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    window.removeEventListener("app-toast", toastSpy);
    expect(wrapper.find(".ao-reason-thanks").exists()).toBe(false);
    expect(request).toHaveBeenCalledTimes(3);
    expect(request.mock.calls[2][0]).toContain('/cancellation-feedback');
    expect(toastSpy).toHaveBeenCalledTimes(1);
    expect((toastSpy.mock.calls[0][0] as CustomEvent).detail).toEqual({
      message: "Спасибо за обратную связь!",
      type: "success",
    });
    expect(routerPush).toHaveBeenCalledWith("/");
    wrapper.unmount();
  });

  it("distinguishes a load error from no active order and allows retry", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(createJsonResponse({}, false, 503))
      .mockResolvedValueOnce(createJsonResponse(buildOrder("new")));
    vi.stubGlobal("fetch", request);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const wrapper = mountOrder();
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe("Не удалось загрузить активный заказ");
    await wrapper.get(".state-card button").trigger("click");
    await flushPromises();
    expect(wrapper.find(".assembling-slot").exists()).toBe(true);
    wrapper.unmount();
  });
  it("waits for a slow request before polling again", async () => {
    vi.useFakeTimers();
    let finishRequest!: (response: ReturnType<typeof createJsonResponse>) => void;
    const pending = new Promise<ReturnType<typeof createJsonResponse>>((resolve) => { finishRequest = resolve; });
    const request = vi.fn().mockReturnValueOnce(pending);
    vi.stubGlobal("fetch", request);
    const wrapper = mountOrder();
    await vi.advanceTimersByTimeAsync(25000);
    expect(request).toHaveBeenCalledTimes(1);

    finishRequest(createJsonResponse(buildOrder("new")));
    await flushPromises();
    expect(wrapper.find(".assembling-slot").exists()).toBe(true);
    wrapper.unmount();
  });

  it("keeps the previous data visible and allows retry after a failed poll", async () => {
    vi.useFakeTimers();
    const request = vi.fn()
      .mockResolvedValueOnce(createJsonResponse(buildOrder("new")))
      .mockResolvedValueOnce(createJsonResponse({}, false, 503))
      .mockResolvedValueOnce(createJsonResponse(buildOrder("in_progress")));
    vi.stubGlobal("fetch", request);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const wrapper = mountOrder();
    await flushPromises();

    await vi.advanceTimersByTimeAsync(12000);
    expect(wrapper.get('[role="alert"]').text()).toContain("Не удалось загрузить активный заказ");
    expect(wrapper.find(".assembling-slot").exists()).toBe(true);
    await wrapper.get(".state-card button").trigger("click");
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.find(".ready-slot").exists()).toBe(true);
    wrapper.unmount();
  });

  it("ignores an older response after cancellation", async () => {
    vi.useFakeTimers();
    let finishPoll!: (response: ReturnType<typeof createJsonResponse>) => void;
    const pending = new Promise<ReturnType<typeof createJsonResponse>>((resolve) => { finishPoll = resolve; });
    const request = vi.fn()
      .mockResolvedValueOnce(createJsonResponse(buildOrder("new")))
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce(createJsonResponse(cancelledResponse));
    vi.stubGlobal("fetch", request);
    const wrapper = mountOrder();
    await flushPromises();
    await vi.advanceTimersByTimeAsync(12000);

    await wrapper.get(".actions .secondary").trigger("click");
    await wrapper.get(".sheet-danger").trigger("click");
    await flushPromises();
    finishPoll(createJsonResponse(buildOrder("new")));
    await flushPromises();
    expect(wrapper.text()).toContain("Заказ отменён");
    expect(wrapper.find(".hero").exists()).toBe(false);
    wrapper.unmount();
  });

});
