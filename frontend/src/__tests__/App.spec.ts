import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { ref } from "vue";
import App from "@/App.vue";

const routePath = vi.hoisted(() => ({ value: "/" }));

vi.mock("vue-router", () => ({
  useRouter: () => ({ isReady: () => Promise.resolve() }),
  RouterView: { template: "<div class='router-view-stub' />" },
  useRoute: () => ({
    matched: [{}],
    path: routePath.value,
    name: undefined,
    params: {},
    fullPath: routePath.value,
  }),
}));

vi.mock("@/composables/useCustomerBlock", () => ({
  useCustomerBlock: () => ({
    currentBlock: ref(null),
    isBlocked: ref(false),
    clearBlock: vi.fn(),
    applyBlockFromResponse: vi.fn(),
  }),
}));

vi.mock("@/stores/user", () => ({
  CustomerProfileHttpError: class extends Error {}, useUserStore: () => ({ fetchProfile: vi.fn().mockResolvedValue(undefined) }),
}));

const catalogState = vi.hoisted(() => ({
  offline: { value: false },
  categories: { value: [] as Array<{ id: string }> },
}));

vi.mock("@/stores/catalog", () => ({
  useCatalogStore: () => ({
    offline: catalogState.offline.value,
    categories: catalogState.categories.value,
    initialize: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock("@/stores/settings", () => ({ useSettingsStore: () => ({ fetchSettings: vi.fn().mockResolvedValue({ telegram_bot_username: "test_bot" }), settings: { telegram_bot_username: "" } }) }));
vi.mock("@/utils/loadTelegramWebAppSdk", () => ({ loadTelegramWebAppSdk: () => Promise.resolve() }));
vi.mock("@/utils/telegramAuth", () => ({ getTelegramInitData: () => "signed", withTelegramAuthHeaders: (v = {}) => v }));
vi.mock("@/utils/startupAccess", () => ({ releaseStartupAccess: vi.fn() }));
describe("App shell visibility", () => {
  beforeEach(() => {
    routePath.value = "/";
    catalogState.offline.value = false;
    catalogState.categories.value = [];
  });

  function mountApp(unlockCustomerContent = true) {
    vi.stubGlobal("fetch", vi.fn((url: string) => unlockCustomerContent ? Promise.resolve(new Response(JSON.stringify(url.includes("/api/categories") ? [] : url.includes("username-status") ? { status: "confirmed", hasUsername: true, username: "client" } : { enabled: true, required: false, authorized: true, blocked: false }), { status: 200 })) : new Promise(() => {})));
    return mount(App, {
      global: {
        stubs: {
          VapeSmoke: true,
          RezonanceLaunch: { props: ["screen"], template: "<div class='launch-stub' />" },
          ReviewPromptModal: true,
          BlockedScreen: true,
          ReferralAuthorizationGate: unlockCustomerContent
            ? {
                emits: ["gate-active"],
                template: "<div class='referral-gate-stub' />",
                mounted() {
                  this.$emit("gate-active", false);
                },
              }
            : { template: "<div class='referral-gate-stub' />" },
        },
      },
    });
  }

  it("does not mount the catalog or prices before authorization", async () => {
    const wrapper = mountApp(false);
    await flushPromises();

    expect(wrapper.find(".launch-stub").exists()).toBe(true);
    expect(wrapper.find(".router-view-stub").exists()).toBe(false);
    expect(wrapper.find("bottom-tab-bar-stub").exists()).toBe(false);

    wrapper.unmount();
  });

  it("не показывает старую модалку «Оцените заказ» — её заменяет строка на главной", async () => {
    const wrapper = mountApp();
    await flushPromises();

    // Полноэкранная модалка убрана: приглашение к отзыву живёт
    // строкой «Как вам …?» под «Нам доверяют».
    expect(wrapper.find("review-prompt-modal-stub").exists()).toBe(false);

    wrapper.unmount();
  });

  it("не рендерит плавающий виджет рулетки ни на одном экране", async () => {
    for (const path of ["/", "/catalog", "/profile", "/profile/orders"]) {
      routePath.value = path;
      const wrapper = mountApp();
      await flushPromises();

      expect(wrapper.find(".wheel-home-widget").exists()).toBe(false);
      wrapper.unmount();
    }
  });

  it("нижний футер удалён: не рендерится ни на одном экране", async () => {
    for (const path of ["/", "/checkout", "/profile"]) {
      routePath.value = path;
      const wrapper = mountApp();
      await flushPromises();

      expect(wrapper.find("bottom-tab-bar-stub").exists()).toBe(false);
      wrapper.unmount();
    }
  });

  it("hides review prompt modal host on checkout, my-order and admin routes", async () => {
    for (const hiddenPath of ["/checkout", "/my-order", "/admin/crm/orders"]) {
      routePath.value = hiddenPath;
      const wrapper = mountApp();
      await flushPromises();

      expect(wrapper.find("review-prompt-modal-stub").exists()).toBe(false);
      wrapper.unmount();
    }
  });



  it("uses the desktop admin shell only on admin routes", async () => {
    for (const path of ["/admin", "/admin/crm/orders", "/admin/crm/orders/order-1"]) {
      routePath.value = path;
      const wrapper = mountApp();
      await flushPromises();
      expect(wrapper.get(".app-shell").classes()).toContain("app-shell--admin");
      wrapper.unmount();
    }
    routePath.value = "/";
    const wrapper = mountApp();
    await flushPromises();
    expect(wrapper.get(".app-shell").classes()).not.toContain("app-shell--admin");
    wrapper.unmount();
  });



});
