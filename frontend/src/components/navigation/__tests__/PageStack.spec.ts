import { describe, it, expect, beforeEach } from "vitest";
import { defineComponent, nextTick } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { mount } from "@vue/test-utils";
import PageStack from "../PageStack.vue";

function makePage(name: string) {
  return defineComponent({
    name,
    template: `<div class="mock-page" data-page="${name}">${name}</div>`,
  });
}

async function setupStack() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", name: "home", component: makePage("HomeView") },
      { path: "/category/:slug", name: "category", component: makePage("CategoryView") },
      { path: "/p/:id", name: "product", component: makePage("ProductView") },
      { path: "/profile", name: "profile", component: makePage("ProfileView") },
    ],
  });

  window.history.replaceState({ position: 0, back: null }, "", "/");
  await router.push("/");
  await router.isReady();

  const wrapper = mount(PageStack, {
    props: {
      keepAliveViews: ["HomeView", "CategoryView", "ProductView", "ProfileView"],
      maxCached: 10,
      swipeBackEnabled: true,
    },
    global: {
      plugins: [router],
    },
  });

  return { router, wrapper };
}

describe("PageStack", () => {
  beforeEach(() => {
    window.history.replaceState({ position: 0, back: null }, "", "/");
  });

  it("keeps previous screen mounted as underKey on push", async () => {
    const { router, wrapper } = await setupStack();

    window.history.pushState({ position: 1, back: "/" }, "", "/category/zhidkosti");
    await router.push("/category/zhidkosti");
    await nextTick();

    const vm = wrapper.vm as unknown as {
      entries: Array<{ key: string }>;
      activeKey: string;
      underKey: string | null;
    };

    expect(vm.activeKey).toBe("/category/:slug");
    expect(vm.underKey).toBe("/");
    expect(wrapper.find('[data-page="HomeView"]').exists()).toBe(true);
    expect(wrapper.find('[data-page="CategoryView"]').exists()).toBe(true);
    wrapper.unmount();
  });

  it("switches activeKey back on history back while keeping state", async () => {
    const { router, wrapper } = await setupStack();

    window.history.pushState({ position: 1, back: "/" }, "", "/category/zhidkosti");
    await router.push("/category/zhidkosti");
    await nextTick();

    window.history.replaceState({ position: 0, back: null }, "", "/");
    await router.push("/");
    await nextTick();

    const vm = wrapper.vm as unknown as {
      activeKey: string;
      underKey: string | null;
    };

    expect(vm.activeKey).toBe("/");
    expect(vm.underKey).toBeNull();
    wrapper.unmount();
  });

  it("updates same category route in place on replace without duplicating entries", async () => {
    const { router, wrapper } = await setupStack();

    window.history.pushState({ position: 1, back: "/" }, "", "/category/zhidkosti");
    await router.push("/category/zhidkosti");
    await nextTick();

    window.history.replaceState({ position: 1, back: "/" }, "", "/category/odnorazki");
    await router.replace("/category/odnorazki");
    await nextTick();

    const vm = wrapper.vm as unknown as {
      entries: Array<{ key: string }>;
      activeKey: string;
      underKey: string | null;
    };

    expect(vm.entries.length).toBe(2);
    expect(vm.activeKey).toBe("/category/:slug");
    expect(vm.underKey).toBe("/");
    wrapper.unmount();
  });

  it("handles rapid push -> back -> push sequence cleanly without getting stuck", async () => {
    const { router, wrapper } = await setupStack();

    window.history.pushState({ position: 1, back: "/" }, "", "/category/zhidkosti");
    await router.push("/category/zhidkosti");
    await nextTick();

    window.history.pushState({ position: 2, back: "/category/zhidkosti" }, "", "/p/123");
    await router.push("/p/123");
    await nextTick();

    window.history.replaceState({ position: 1, back: "/" }, "", "/category/zhidkosti");
    await router.push("/category/zhidkosti");
    await nextTick();

    window.history.pushState({ position: 2, back: "/category/zhidkosti" }, "", "/p/456");
    await router.push("/p/456");
    await nextTick();

    const vm = wrapper.vm as unknown as {
      activeKey: string;
      underKey: string | null;
      leavingKey: string | null;
      enteringFromKey: string | null;
    };

    expect(vm.activeKey).toBe("/p/:id|456");
    expect(vm.underKey).toBe("/category/:slug");
    expect(vm.leavingKey).toBeNull();
    expect(vm.enteringFromKey).toBeNull();
    wrapper.unmount();
  });
});
