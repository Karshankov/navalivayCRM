/**
 * Пересборка верхнего экрана при навигации.
 *
 * Тест держит настоящий роутер, а не заглушку: проверяется именно связка
 * App.vue + vue-router, из-за которой админка пересобиралась целиком на каждый
 * клик по разделу. Побочный эффект той пересборки был виден глазом — старый
 * экземпляр во время ухода успевал перерисоваться под новый маршрут, и
 * содержимое подменялось до начала анимации.
 *
 * Считаем монтирования компонентов: это то, что происходит на самом деле, а не
 * пересказ разметки. Если ключ верхнего <RouterView> снова начнёт зависеть от
 * строки запроса или от вложенного маршрута, счётчик вырастет и тест упадёт.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import { defineComponent, ref } from "vue";
import App from "@/App.vue";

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

vi.mock("@/stores/catalog", () => ({
  useCatalogStore: () => ({
    offline: false,
    categories: [{ id: "c1" }],
    initialize: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock("@/stores/settings", () => ({ useSettingsStore: () => ({ fetchSettings: vi.fn().mockResolvedValue({ telegram_bot_username: "test_bot" }), settings: { telegram_bot_username: "" } }) }));
vi.mock("@/stores/activeOrder", () => ({ useActiveOrderStore: () => ({ order: null, status: "idle", checkedAt: 0, refresh: vi.fn().mockResolvedValue(null), setOrder: vi.fn(), clearOrder: vi.fn() }) }));
vi.mock("@/stores/favorites", () => ({ useFavoritesStore: () => ({ hydrateFromBootstrap: vi.fn() }) }));
vi.mock("@/utils/loadTelegramWebAppSdk", () => ({ loadTelegramWebAppSdk: () => Promise.resolve() }));
vi.mock("@/utils/telegramAuth", () => ({ getTelegramInitData: () => "signed", withTelegramAuthHeaders: (v = {}) => v }));
vi.mock("@/utils/startupAccess", () => ({ releaseStartupAccess: vi.fn() }));
const mounted = { shell: 0, product: 0 };

/** Двойник AdminView: тот же приём — вложенный <RouterView> внутри экрана. */
const AdminShell = defineComponent({
  name: "AdminShell",
  mounted() {
    mounted.shell += 1;
  },
  template: `<div class="admin-shell"><RouterView /></div>`,
});

const ProductScreen = defineComponent({
  name: "ProductScreen",
  mounted() {
    mounted.product += 1;
  },
  template: `<div class="product-screen">{{ $route.params.id }}</div>`,
});

const section = (name: string) =>
  defineComponent({ template: `<div class="crm-section">${name}</div>` });

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: { template: "<div class='home' />" } },
      { path: "/p/:id", component: ProductScreen },
      {
        path: "/admin",
        component: AdminShell,
        children: [
          { path: "crm/orders", component: section("orders") },
          { path: "crm/procurements", component: section("procurements") },
        ],
      },
    ],
  });
}

async function mountApp(router: Router, startAt: string) {
  await router.push(startAt);
  await router.isReady();
  vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(new Response(JSON.stringify(
    url.includes("/api/categories")
      ? []
      : url.includes("/api/bootstrap")
        ? { access: { enabled: true, required: false, authorized: true, blocked: false }, username: { status: "confirmed", hasUsername: true, username: "client" } }
        : url.includes("username-status")
          ? { status: "confirmed", hasUsername: true, username: "client" }
          : { enabled: true, required: false, authorized: true, blocked: false }
  ), { status: 200 }))));
  const wrapper = mount(App, {
    global: {
      plugins: [router],
      stubs: {
        VapeSmoke: true,
        BottomTabBar: true,
        ReviewPromptModal: true,
        BlockedScreen: true,
        // Гейт авторизации закрывает витрину до ответа сервера. Открываем его,
        // иначе экраны покупателя вообще не смонтируются.
        ReferralAuthorizationGate: {
          emits: ["gate-active"],
          template: "<div class='referral-gate-stub' />",
          mounted() {
            this.$emit("gate-active", false);
          },
        },
      },
    },
  });
  await flushPromises();
  return wrapper;
}

describe("App: пересборка верхнего экрана", () => {
  beforeEach(() => {
    mounted.shell = 0;
    mounted.product = 0;
  });

  it("не пересобирает админку при переключении вкладок", async () => {
    const router = makeRouter();
    const wrapper = await mountApp(router, "/admin?tab=products");
    expect(mounted.shell).toBe(1);

    await router.push("/admin?tab=settings");
    await flushPromises();

    expect(mounted.shell).toBe(1);
    wrapper.unmount();
  });

  it("не пересобирает админку при переходе между разделами CRM", async () => {
    const router = makeRouter();
    const wrapper = await mountApp(router, "/admin/crm/orders");
    expect(mounted.shell).toBe(1);
    expect(wrapper.text()).toContain("orders");

    await router.push("/admin/crm/procurements");
    await flushPromises();

    expect(mounted.shell).toBe(1);
    // Раздел при этом обязан смениться: экран не пересобрали, но содержимое новое.
    expect(wrapper.text()).toContain("procurements");
    wrapper.unmount();
  });

  it("по-прежнему пересобирает экран при переходе на другой товар", async () => {
    // Обратная сторона правки: параметры самой записи верхнего уровня в ключе
    // остались, иначе карточка товара показывала бы данные предыдущего.
    const router = makeRouter();
    const wrapper = await mountApp(router, "/p/1");
    expect(mounted.product).toBe(1);

    await router.push("/p/2");
    await flushPromises();

    expect(mounted.product).toBe(2);
    wrapper.unmount();
  });
});
