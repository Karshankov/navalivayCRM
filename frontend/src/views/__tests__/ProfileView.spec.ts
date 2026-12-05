import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { flushPromises, mount, RouterLinkStub } from "@vue/test-utils";
import ProfileView from "@/views/ProfileView.vue";
import { useUserStore } from "@/stores/user";
import ProfileOverview from "@/components/profile/ProfileOverview.vue";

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

describe("ProfileView", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sessionStorage.clear();
    vi.stubGlobal("Telegram", {
      WebApp: { initDataUnsafe: { user: { id: 11 } } },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("shows customer and order data without the old bonus and review controls", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => createJsonResponse({
      id: "customer-1",
      telegram_id: "11",
      first_name: "Profile",
      last_name: "User",
      total_orders: 2,
    }));
    vi.stubGlobal("fetch", fetchMock);

    const wrapper = mount(ProfileView, {
      global: { stubs: { RouterLink: RouterLinkStub } },
    });

    try {
      await flushPromises();

      const orders = wrapper.findComponent(RouterLinkStub);
      expect(orders.props("to")).toBe("/profile/orders");
      expect(orders.text()).toContain("Мои заказы");
      expect(orders.find("strong").text()).toBe("2");
      expect(wrapper.find(".profile-name").text()).toBe("Profile User");
      useUserStore().error = "Не удалось загрузить профиль";
      await wrapper.vm.$nextTick();
      expect(orders.find("strong").text()).toBe("2");

      expect(wrapper.text()).toContain("Мои рефералы");
      expect(wrapper.text()).toContain("Пригласить друга");
      expect(wrapper.find(".cashback-card").exists()).toBe(true);
      expect(wrapper.text()).not.toMatch(/Бонусная система|Напоминания об отзывах|Анонимные отзывы/);
      expect(wrapper.find('button[role="switch"]').exists()).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/customer/me?telegram_id=11",
        expect.any(Object),
      );
    } finally {
      wrapper.unmount();
    }
  });
});

describe("ProfileView sheets", () => {
  it("keeps invite actions unavailable until there is a personal link", async () => {
    const wrapper = mount(ProfileOverview, {
      props: { name: "Константин", photoUrl: null, totalOrders: 0 },
      global: { stubs: { RouterLink: RouterLinkStub, teleport: true } },
    });

    try {
      expect(wrapper.find(".orders-stat strong").text()).toBe("0");
      await wrapper.find(".invite-action").trigger("click");
      expect(wrapper.get(".invite-copyrow").attributes()).toHaveProperty("disabled");
      expect(wrapper.get(".invite-share").attributes()).toHaveProperty("disabled");
      expect(wrapper.get(".invite-link").text()).toBe("Ссылка пока недоступна");
    } finally {
      wrapper.unmount();
    }
  });

  it("keeps resizing the referral sheet until the initiating finger is released", async () => {
    const wrapper = mount(ProfileOverview, {
      attachTo: document.body,
      props: { name: "Константин", photoUrl: null },
      global: { stubs: { RouterLink: RouterLinkStub, teleport: true } },
    });

    try {
      await wrapper.find(".referrals-stat").trigger("click");
      const panel = wrapper.get(".sheet-panel");
      const grip = wrapper.get(".sheet-grip");
      vi.spyOn(panel.element, "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, window.innerHeight * 0.36, 393, window.innerHeight * 0.64),
      );

      const startY = window.innerHeight * 0.37;
      const start = { identifier: 1, clientY: startY };
      const moved = { identifier: 1, clientY: startY - 55 };
      const second = { identifier: 2, clientY: startY + 150 };
      function dispatchTouch(type: string, touches: object[], changedTouches: object[]) {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.assign(event, { touches, changedTouches });
        grip.element.dispatchEvent(event);
      }

      dispatchTouch("touchstart", [start], [start]);
      dispatchTouch("touchmove", [moved], [moved]);
      await wrapper.vm.$nextTick();
      expect(panel.classes()).toContain("sheet-panel--dragging");

      dispatchTouch("touchstart", [moved, second], [second]);
      dispatchTouch("touchend", [moved], [second]);
      await wrapper.vm.$nextTick();
      expect(panel.classes()).toContain("sheet-panel--dragging");

      dispatchTouch("touchend", [], [moved]);
      await wrapper.vm.$nextTick();
      expect(panel.classes()).not.toContain("sheet-panel--dragging");
      expect(grip.attributes("aria-expanded")).toBe("true");
    } finally {
      wrapper.unmount();
    }
  });
});
