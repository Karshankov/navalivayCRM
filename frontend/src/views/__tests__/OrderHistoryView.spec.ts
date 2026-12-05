import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import OrderHistoryView from "@/views/OrderHistoryView.vue";

const routerBack = vi.hoisted(() => vi.fn());
const routerReplace = vi.hoisted(() => vi.fn());
const fetchOrderHistoryMock = vi.hoisted(() => vi.fn());
const fetchOrderDetailMock = vi.hoisted(() => vi.fn());

vi.mock("vue-router", () => ({
  useRouter: () => ({ back: routerBack, replace: routerReplace }),
}));

vi.mock("@/composables/useCustomerOrders", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/composables/useCustomerOrders")>(),
  useCustomerOrders: () => ({
    fetchOrderHistory: fetchOrderHistoryMock,
    fetchOrderDetail: fetchOrderDetailMock,
  }),
}));

const order = (id: string, orderNumber: number, status: string) => ({
  id,
  order_number: orderNumber,
  status,
  created_at: "2026-11-30 22:39:00",
  final_amount: 42.55,
  review_hint: "Отзыв на эту линейку уже оставлен",
});

describe("OrderHistoryView", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    fetchOrderHistoryMock.mockResolvedValue({
      items: [order("issued", 101, "delivered"), order("cancelled", 102, "cancelled")],
      next_cursor: null,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requests and shows at most ten terminal orders without pagination", async () => {
    fetchOrderHistoryMock.mockResolvedValue({
      items: [
        order("active", 200, "in_progress"),
        ...Array.from({ length: 11 }, (_, i) => order(String(i), 110 - i, i ? "completed" : "cancelled")),
      ],
      next_cursor: "another-page",
    });

    const wrapper = mount(OrderHistoryView);
    await flushPromises();

    expect(fetchOrderHistoryMock).toHaveBeenCalledOnce();
    expect(fetchOrderHistoryMock).toHaveBeenCalledWith({ limit: 10 });
    expect(wrapper.findAll("details")).toHaveLength(10);
    expect(wrapper.text()).toContain("Сохраняются только последние 10 заказов");
    expect(wrapper.find("summary").text()).toContain("Заказ № 110");
    expect(wrapper.text()).not.toContain("Заказ № 200");
    expect(wrapper.text()).not.toContain("Показать ещё");
    expect(wrapper.text()).not.toContain("Отзыв");
    expect(fetchOrderDetailMock).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("loads composition once, handles closing during loading, and formats the Minsk date", async () => {
    let finish!: (value: unknown) => void;
    fetchOrderDetailMock.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const wrapper = mount(OrderHistoryView);
    await flushPromises();

    const card = wrapper.find<HTMLDetailsElement>("details");
    expect(card.find("summary").text()).toContain("1 декабря");
    expect(card.find("summary").text()).toContain("Выдан");
    expect(card.find("summary").text()).toContain("42,55 BYN");
    card.element.open = true;
    await card.trigger("toggle");
    card.element.open = false;
    await card.trigger("toggle");
    card.element.open = true;
    await card.trigger("toggle");
    card.element.open = false;
    await card.trigger("toggle");

    finish({
      status: "delivered",
      delivery_type: "pickup",
      final_amount: 42.55,
      items: [
        { id: "p1", title: "Товар без линейки", variant_name: null, quantity: 2, total_price: 22.55, image: "/uploads/test.webp" },
        { id: "p2", title: "FREEZE", variant_name: "Морковь", quantity: 1, total_price: 20, image: null },
      ],
      fulfillment_milestones: { submitted_at: "2026-11-30 22:39:00", ready_at: null, issued_at: "2026-11-30T22:41:00Z" },
    });
    await flushPromises();
    expect(card.element.open).toBe(false);
    card.element.open = true;
    await card.trigger("toggle");

    expect(fetchOrderDetailMock).toHaveBeenCalledOnce();
    expect(fetchOrderDetailMock).toHaveBeenCalledWith("issued");
    expect(card.findAll(".item")).toHaveLength(2);
    expect(card.find("img").attributes("src")).toBe("/uploads/test.webp");
    expect(card.text()).toContain("22,55 BYN");
    expect(card.text()).toContain("2 шт.");
    expect(card.text()).toContain("Морковь");
    expect(card.text()).toContain("Оформлен01:39");
    expect(card.text()).toContain("Выдан01:41");
    expect(card.text()).not.toContain("Собран");
    expect(card.text()).toContain("Самовывоз");
    expect(card.findAll(".extra-amount").slice(0, 2).map((row) => row.text())).toEqual(["—", "—"]);
    expect(routerReplace).not.toHaveBeenCalled();
    expect(routerBack).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("retries failure inside a cancelled card and shows recorded preparation and cancellation", async () => {
    fetchOrderDetailMock
      .mockRejectedValueOnce(new Error("Сеть недоступна"))
      .mockResolvedValueOnce({
        status: "cancelled",
        delivery_type: "pickup",
        final_amount: 42.55,
        items: [],
        fulfillment_milestones: {
          submitted_at: "2026-11-30 22:39:00",
          ready_at: "2026-11-30 22:42:00",
          issued_at: null,
          cancelled_at: "2026-11-30 22:45:00",
        },
      });
    const wrapper = mount(OrderHistoryView);
    await flushPromises();

    const card = wrapper.findAll<HTMLDetailsElement>("details")[1]!;
    card.element.open = true;
    await card.trigger("toggle");
    await flushPromises();

    expect(card.get("[role=alert]").text()).toBe("Сеть недоступна");
    await card.get("button").trigger("click");
    await flushPromises();

    expect(fetchOrderDetailMock).toHaveBeenCalledTimes(2);
    expect(card.text()).toContain("Собран01:42");
    expect(card.text()).toContain("Отменён01:45");
    expect(card.find(".order-extra").exists()).toBe(false);
    wrapper.unmount();
  });

  it("excludes a restored order and updates the summary when the terminal status changes", async () => {
    fetchOrderDetailMock
      .mockResolvedValueOnce({ status: "in_progress", items: [] })
      .mockResolvedValueOnce({
        status: "delivered",
        delivery_type: "delivery",
        final_amount: 17.5,
        items: [],
      });
    const wrapper = mount(OrderHistoryView);
    await flushPromises();

    const restored = wrapper.get<HTMLDetailsElement>("details");
    restored.element.open = true;
    await restored.trigger("toggle");
    await flushPromises();
    expect(wrapper.findAll("details")).toHaveLength(1);

    const fulfilled = wrapper.get<HTMLDetailsElement>("details");
    fulfilled.element.open = true;
    await fulfilled.trigger("toggle");
    await flushPromises();
    expect(fulfilled.get("summary").text()).toContain("Доставлен");
    expect(fulfilled.get("summary").text()).toContain("17,5 BYN");
    expect(fulfilled.text()).toContain("Доставка");
    wrapper.unmount();
  });

  it("retries a history error and keeps the archive notice in an empty state", async () => {
    fetchOrderHistoryMock
      .mockRejectedValueOnce(new Error("Сеть недоступна"))
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    const wrapper = mount(OrderHistoryView);
    await flushPromises();

    expect(wrapper.get("[role=alert]").text()).toBe("Сеть недоступна");
    await wrapper.get("button").trigger("click");
    await flushPromises();

    expect(wrapper.text()).toContain("История заказов");
    expect(wrapper.text()).toContain("Здесь появятся завершённые заказы");
    wrapper.unmount();
  });

  it("uses the Telegram back button and releases it on unmount", async () => {
    const backButton = { show: vi.fn(), hide: vi.fn(), onClick: vi.fn(), offClick: vi.fn() };
    vi.stubGlobal("Telegram", { WebApp: { initData: "present", BackButton: backButton } });
    vi.spyOn(window.history, "state", "get").mockReturnValueOnce({ back: "/profile" });
    const wrapper = mount(OrderHistoryView);
    await flushPromises();

    const goBack = backButton.onClick.mock.calls[0]![0];
    expect(backButton.show).toHaveBeenCalledOnce();
    goBack();
    expect(routerBack).toHaveBeenCalledOnce();
    goBack();
    expect(routerReplace).toHaveBeenCalledWith({ name: "profile" });
    wrapper.unmount();
    expect(backButton.offClick).toHaveBeenCalledWith(goBack);
    expect(backButton.hide).toHaveBeenCalledOnce();
    vi.restoreAllMocks();
  });
});
