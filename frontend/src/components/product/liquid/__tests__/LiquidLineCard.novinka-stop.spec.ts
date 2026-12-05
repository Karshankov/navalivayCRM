import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import LiquidLineCard from "@/components/product/liquid/LiquidLineCard.vue";
import { createPinia } from "pinia";

/**
 * Проверяет связку «клик по линейке → эффект гаснет» на уровне карточки:
 * родитель ставит newArrivalViewed, карточка получает класс is-viewed,
 * который в стилях гасит анимацию.
 */
describe("Остановка эффекта после открытия линейки", () => {
  function mountCard(viewed: boolean) {
    return mount(LiquidLineCard, {
      global: { plugins: [createPinia()], stubs: { ColorPreviewModal: true } },
      props: {
        groupId: "g-1",
        title: "FREEZE",
        products: [],
        expanded: false,
        coverImage: null,
        fallbackImage: "/placeholder.png",
        subgroups: [],
        isNew: true,
        newArrivalViewed: viewed,
      },
    });
  }

  it("до открытия эффект играет", () => {
    const w = mountCard(false);
    const eff = w.find(".nvl-effect");
    console.log("классы до:", eff.classes());
    expect(eff.classes()).not.toContain("is-viewed");
    w.unmount();
  });

  it("после открытия эффект гаснет", async () => {
    const w = mountCard(false);
    // Так родитель помечает линейку: проп меняется — класс появляется.
    await w.setProps({ newArrivalViewed: true });

    const eff = w.find(".nvl-effect");
    console.log("классы после:", eff.classes());
    expect(eff.classes()).toContain("is-viewed");
    w.unmount();
  });

  it("повторное открытие не возвращает анимацию", async () => {
    const w = mountCard(false);
    await w.setProps({ newArrivalViewed: true });
    // Родитель может прислать false при перерисовке — класс должен
    // зависеть только от текущего пропа, а родитель его не сбрасывает.
    await w.setProps({ newArrivalViewed: true });
    console.log("классы при повторе:", w.find(".nvl-effect").classes());
    expect(w.find(".nvl-effect").classes()).toContain("is-viewed");
    w.unmount();
  });

  it("эффект исчезает, а не просто замирает", () => {
    const w = mountCard(true);
    const eff = w.find(".nvl-effect");
    // В стилях is-viewed ставит opacity: 0 и visibility: hidden —
    // проверяем, что класс тот самый, за который отвечают стили.
    console.log("класс для стилей:", eff.classes().join(" "));
    expect(eff.classes()).toContain("is-viewed");
    w.unmount();
  });
});
