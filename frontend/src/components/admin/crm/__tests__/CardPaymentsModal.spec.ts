import { describe, expect, it, vi, beforeEach } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { nextTick } from "vue";
import CardPaymentsModal from "@/components/admin/crm/CardPaymentsModal.vue";

const crmStoreMock = vi.hoisted(() => ({
  cardPaymentAdminSnapshot: null as Record<string, unknown> | null,
  loadingCardPaymentAdmin: false,
  fetchCardPaymentAdmin: vi.fn(async () => undefined),
  setCardMonthlyLimit: vi.fn(async () => undefined),
  increaseCardDailyLimit: vi.fn(async () => undefined),
  addManualCardPayment: vi.fn(async () => undefined),
  deleteManualCardPayment: vi.fn(async () => undefined),
  saveCardAccount: vi.fn(async () => undefined),
  updateCardAccount: vi.fn(async () => undefined),
  updateCardRequest: vi.fn(async () => undefined),
  saveCardTariff: vi.fn(async () => undefined),
  deleteCardTariff: vi.fn(async () => undefined),
  applyCardTariff: vi.fn(async () => undefined),
  approveCardRequest: vi.fn(async () => undefined),
  markCardRequestsAsSeen: vi.fn(() => undefined),
  unseenCardRequestCount: 0,
  searchCardProfile: vi.fn(async () => ({
    source: "linked",
    telegram_id: "100001",
    telegram_username: "alice",
    enabled: true,
    monthly_limit_minor: 25000,
    max_order_minor: 4500,
    tariff_id: "t1",
    tariff_title: "Максимум",
    cooldown_started_at: null,
    cooldown_until: null,
    cooldown_days_left: 0,
    last_issued_at: null,
  })),
}));

vi.mock("@/stores/crm", () => ({
  useCrmStore: () => crmStoreMock,
}));

const adminModalStubFactory = vi.hoisted(() => (vue: typeof import("vue")) =>
  vue.defineComponent({
    props: ["isOpen", "title", "description", "size", "showActions"],
    emits: ["close", "cancel"],
    setup(props: Record<string, unknown>, { slots }: { slots: Record<string, any> }) {
      return () =>
        vue.h("div", { "data-stub": "admin-modal" }, [
          vue.h("div", { class: "stub-description" }, String(props.description ?? "")),
          slots.default?.(),
        ]);
    },
  }),
);

vi.mock("@/components/AdminModal.vue", async () => {
  const vue = await import("vue");
  return { default: adminModalStubFactory(vue) };
});

const crmButtonStubFactory = vi.hoisted(() => (vue: typeof import("vue")) =>
  vue.defineComponent({
    props: ["variant", "size", "loading", "type", "block", "title", "disabled"],
    emits: ["click"],
    setup(props: Record<string, unknown>, { slots, emit }: { slots: Record<string, any>; emit: any }) {
      return () =>
        vue.h(
          "button",
          {
            type: (props.type as string) || "button",
            "data-variant": String(props.variant || ""),
            onClick: (event: MouseEvent) => emit("click", event),
          },
          slots.default?.(),
        );
    },
  }),
);

vi.mock("@/components/admin/crm/CrmButton.vue", async () => {
  const vue = await import("vue");
  return { default: crmButtonStubFactory(vue) };
});

function snapshotFixture() {
  return {
    limits: {
      business_date: "2026-10-09",
      month_key: "2026-10",
      monthly_limit_minor: 300000,
      spent_month_minor: 120000,
      remaining_month_minor: 180000,
      base_daily_limit_minor: 9000,
      daily_increase_minor: 2000,
      daily_limit_minor: 11000,
      spent_today_minor: 4000,
      reserved_minor: 1500,
      committed_today_minor: 5500,
      remaining_today_minor: 5500,
      can_start_order: true,
    },
    accounts: [
      {
        telegram_id: "100001",
        telegram_username: "alice",
        enabled: 1,
        max_order_minor: 4500,
        monthly_limit_minor: 25000,
        cooldown_started_at: "2026-10-08T13:53:51.410Z",
        last_issued_at: "2026-10-08T13:53:51.410Z",
        tariff_id: "t1",
        tariff_title: "Максимум",
        tariff_monthly_limit_minor: 35000,
        tariff_per_order_limit_minor: 6000,
        tariff_transition_cost_text: "35 BYN",
      },
      {
        telegram_id: "100002",
        telegram_username: "bob",
        enabled: 0,
        max_order_minor: 3000,
        monthly_limit_minor: 25000,
        cooldown_started_at: null,
        last_issued_at: null,
        tariff_id: null,
        tariff_title: null,
        tariff_monthly_limit_minor: null,
        tariff_per_order_limit_minor: null,
        tariff_transition_cost_text: null,
      },
    ],
    pending_accounts: [
      { telegram_username: "carol", enabled: 1, max_order_minor: 4500, monthly_limit_minor: 25000 },
    ],
    tariffs: [
      { id: "t1", title: "Максимум", limit_minor: 13000, monthly_limit_minor: 35000, per_order_limit_minor: 6000, transition_cost_text: "35 BYN", position: 0, active: 1 },
      { id: "t2", title: "Архивный", limit_minor: 5000, monthly_limit_minor: 5000, per_order_limit_minor: 4500, transition_cost_text: null, position: 1, active: 0 },
    ],
    requests: [
      {
        id: "r1",
        telegram_id: "100001",
        telegram_username: "alice",
        tariff_id: "t1",
        tariff_title: "Максимум",
        current_limit_minor: 4500,
        requested_limit_minor: 13000,
        tariff_transition_cost_text: "35 BYN",
        tariff_monthly_limit_minor: 35000,
        tariff_per_order_limit_minor: 6000,
        status: "new",
        created_at: "2026-10-08T00:03:11Z",
        resolved_by: null,
        resolution_note: null,
      },
      {
        id: "r2",
        telegram_id: "100003",
        telegram_username: "dave",
        tariff_title: null,
        current_limit_minor: 4500,
        requested_limit_minor: 9000,
        status: "processed",
        created_at: "2026-10-07T22:25:43Z",
        resolved_by: "admin",
        resolution_note: null,
      },
    ],
    operations: [
      {
        id: "op1",
        operation_type: "manual",
        operation_status: "spent",
        order_id: null,
        order_number: null,
        customer_telegram_id: null,
        amount_minor: 1500,
        business_date: "2026-10-09",
        note: "проходящий",
        actor_username: "admin",
        created_at: "2026-10-09T10:00:00Z",
        issued_at: null,
        reversed_at: null,
      },
      {
        id: "op2",
        operation_type: "order",
        operation_status: "spent",
        order_id: "order-9",
        order_number: 9116,
        customer_telegram_id: "100001",
        amount_minor: 4000,
        business_date: "2026-10-09",
        note: null,
        actor_username: null,
        created_at: "2026-10-09T09:00:00Z",
        issued_at: "2026-10-09T09:05:00Z",
        reversed_at: null,
      },
    ],
  };
}

function mountModal() {
  return mount(CardPaymentsModal, {
    props: { isOpen: true },
    global: {
      stubs: {
        teleport: true,
        transition: false,
      },
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  crmStoreMock.cardPaymentAdminSnapshot = snapshotFixture();
  crmStoreMock.loadingCardPaymentAdmin = false;
});

const defaultSearchProfile = crmStoreMock.searchCardProfile;

describe("CardPaymentsModal — единый экран без заявок и тарифов", () => {
  it("объединяет лимиты и аккаунты на одном экране, без вкладок, заявок и тарифов", () => {
    const wrapper = mountModal();
    expect(wrapper.find('[data-stub="admin-modal"]').attributes("reference-design")).toBeDefined();
    expect(wrapper.find(".crm-card-payments").exists()).toBe(true);
    expect(wrapper.find("nav").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Заявки");
    expect(wrapper.text()).not.toContain("Тарифы");
    expect(wrapper.findAll(".cp-stat-card")).toHaveLength(2);
    const bars = wrapper.findAll('[role="progressbar"]');
    expect(bars).toHaveLength(2);
    expect(bars[0].attributes("aria-valuenow")).toBe("50");
    expect(bars[1].attributes("aria-valuenow")).toBe("40");
    expect(wrapper.text()).toContain("Сегодня");
    expect(wrapper.text()).toContain("55.00 BYN");
    expect(wrapper.text()).toContain("из 110.00 BYN");
    expect(wrapper.text()).toContain("55.00 BYN свободно");
    expect(wrapper.text()).toContain("Аккаунты и доступ");
  });

  it("показывает предупреждение и значок при превышении дневного лимита", () => {
    const snapshot = snapshotFixture();
    Object.assign(snapshot.limits, { exceeded_today_minor: 1500 });
    crmStoreMock.cardPaymentAdminSnapshot = snapshot;
    const wrapper = mountModal();
    expect(wrapper.find('[role="alert"]').text()).toContain("Дневной лимит превышен на 15.00 BYN");
    expect(wrapper.find('[role="alert"] svg').exists()).toBe(true);
  });

  it("ручное пробитие сохраняет исходные сумму и комментарий", async () => {
    const wrapper = mountModal();
    await wrapper.find("#card-manual-input").setValue(12.5);
    await wrapper.find('input[aria-label="Комментарий к пробитию"]').setValue("Проходящий клиент");
    await wrapper.find("#card-manual-input").element.closest("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await nextTick();
    expect(crmStoreMock.addManualCardPayment).toHaveBeenCalledWith(12.5, "Проходящий клиент");
  });

  it("показывает разбивку дня: выдано, резервы и добавку", () => {
    const wrapper = mountModal();
    expect(wrapper.text()).toContain("Выдано: 40.00 BYN");
    expect(wrapper.text()).toContain("Резервы: 15.00 BYN");
    expect(wrapper.text()).toContain("Корректировка: +20.00 BYN");
  });

  it("в операциях за сегодня видны и заказы, и ручные пробития, а ручное можно удалить с подтверждением", async () => {
    const wrapper = mountModal();
    expect(wrapper.text()).toContain("Заказ №9116");
    expect(wrapper.text()).toContain("Ручное пробитие");
    expect(wrapper.text()).toContain("проходящий");
    expect(wrapper.text()).toContain("55 BYN за день");

    const delButtons = wrapper.findAll(".cp-op-delete");
    expect(delButtons).toHaveLength(1);
    await delButtons[0].trigger("click");
    expect(crmStoreMock.deleteManualCardPayment).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("Удалить ручное пробитие?");

    const confirmBtn = wrapper.findAll("button").find((b) => b.text() === "Удалить");
    expect(confirmBtn).toBeTruthy();
    await confirmBtn!.trigger("click");
    await flushPromises();
    expect(crmStoreMock.deleteManualCardPayment).toHaveBeenCalledWith("op1");
  });
});

describe("CardPaymentsModal — аккаунты (без тарифов)", () => {
  function submitAccountSearch(wrapper: ReturnType<typeof mountModal>) {
    const input = wrapper.find('input[aria-label="Telegram username без собаки"]');
    return input.element.closest("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  }

  it("показывает последние изменения как быстрые ссылки, клик открывает карточку", async () => {
    const wrapper = mountModal();
    expect(wrapper.text()).toContain("Последние изменения");
    const recent = wrapper
      .findAll("button")
      .find((b) => b.attributes("aria-label") === "Открыть карточку @alice");
    expect(recent).toBeTruthy();
    await recent!.trigger("click");
    expect(crmStoreMock.searchCardProfile).toHaveBeenCalledWith("alice");
  });

  it("новый клиент: 404 от поиска превращается в карточку с доступом по умолчанию и кнопкой запрета", async () => {
    crmStoreMock.searchCardProfile = vi.fn(async () => {
      const error = new Error("not found") as Error & { status?: number };
      error.status = 404;
      throw error;
    });
    const wrapper = mountModal();
    await wrapper.find('input[aria-label="Telegram username без собаки"]').setValue("@newbie");
    submitAccountSearch(wrapper);
    await flushPromises();
    expect(wrapper.text()).toContain("Новый клиент");
    expect(wrapper.text()).toContain("карта разрешена");
    const forbid = wrapper.findAll("button").find((b) => b.text() === "Запретить карту");
    expect(forbid).toBeTruthy();
    await forbid!.trigger("click");
    expect(crmStoreMock.saveCardAccount).toHaveBeenCalledWith({
      telegram_username: "newbie",
      enabled: false,
    });
    wrapper.unmount();
    crmStoreMock.searchCardProfile = defaultSearchProfile;
  });

  it("focusAccount сразу загружает карточку клиента без переключения вкладок", async () => {
    const wrapper = mount(CardPaymentsModal, {
      props: { isOpen: true, focusAccount: "@alice" },
      global: { stubs: { teleport: true, transition: false } },
    });
    await flushPromises();
    expect(crmStoreMock.searchCardProfile).toHaveBeenCalledWith("alice");
    expect(
      (wrapper.find('input[aria-label="Telegram username без собаки"]').element as HTMLInputElement).value,
    ).toBe("alice");
    expect(wrapper.text()).toContain("@alice");
    expect(wrapper.find('select[aria-label="Тариф для alice"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it("поиск по @username загружает карточку и переключает доступ без личных лимитов", async () => {
    const wrapper = mountModal();
    submitAccountSearch(wrapper);
    await flushPromises();
    expect(crmStoreMock.searchCardProfile).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("Введите @username клиента.");

    await wrapper.find('input[aria-label="Telegram username без собаки"]').setValue("@alice");
    submitAccountSearch(wrapper);
    await flushPromises();
    expect(crmStoreMock.searchCardProfile).toHaveBeenCalledWith("alice");

    const toggle = wrapper.findAll("button").find((b) => b.text() === "Запретить карту");
    expect(toggle).toBeTruthy();
    await toggle!.trigger("click");
    expect(crmStoreMock.updateCardAccount).toHaveBeenCalledWith("100001", { enabled: false });

    expect(wrapper.find('input[aria-label="Лимит заказа для alice"]').exists()).toBe(false);
    expect(wrapper.find('input[data-test="card-global-max-order-input"]').exists()).toBe(true);
    expect(wrapper.find('input[data-test="card-global-cooldown-hours-input"]').exists()).toBe(true);
  });

  it("серверная ошибка поиска показывает понятное сообщение", async () => {
    crmStoreMock.searchCardProfile = vi.fn(async () => {
      throw new Error("Network failure");
    });
    const wrapper = mountModal();
    await wrapper.find('input[aria-label="Telegram username без собаки"]').setValue("@ghost");
    submitAccountSearch(wrapper);
    await flushPromises();
    expect(wrapper.text()).toContain("Network failure");
    wrapper.unmount();
    crmStoreMock.searchCardProfile = defaultSearchProfile;
  });
});
