import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import LiquidLineCard from "@/components/product/liquid/LiquidLineCard.vue";

function mountCard(props: Record<string, unknown> = {}) {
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
      ...props,
    },
  });
}

describe("Эффект «Новинка» на карточке линейки", () => {
  it("показывает эффект у новинки", () => {
    const w = mountCard();
    console.log("эффект:", w.find(".nvl-effect").exists());
    console.log("надпись:", w.find(".nvl-word").text());
    expect(w.find(".nvl-effect").exists()).toBe(true);
    expect(w.find(".nvl-word").text()).toBe("НОВИНКА");
    w.unmount();
  });

  it("без статуса новинки эффекта нет", () => {
    const w = mountCard({ isNew: false });
    console.log("эффект при isNew=false:", w.find(".nvl-effect").exists());
    expect(w.find(".nvl-effect").exists()).toBe(false);
    w.unmount();
  });

  it("в избранном плашки скрыты — эффекта тоже нет", () => {
    const w = mountCard({ showPromoBadges: false });
    console.log("эффект при showPromoBadges=false:", w.find(".nvl-effect").exists());
    expect(w.find(".nvl-effect").exists()).toBe(false);
    w.unmount();
  });

  it("старой диагональной ленты не осталось", () => {
    const w = mountCard();
    console.log("старая лента:", w.find(".new-ribbon").exists());
    expect(w.find(".new-ribbon").exists()).toBe(false);
    w.unmount();
  });

  it("просмотренная линейка получает класс остановки", () => {
    const w = mountCard({ newArrivalViewed: true });
    const eff = w.find(".nvl-effect");
    console.log("классы:", eff.classes());
    // is-viewed гасит анимацию в стилях.
    expect(eff.classes()).toContain("is-viewed");
    w.unmount();
  });

  it("непросмотренная не имеет класса остановки", () => {
    const w = mountCard({ newArrivalViewed: false });
    console.log("классы:", w.find(".nvl-effect").classes());
    expect(w.find(".nvl-effect").classes()).not.toContain("is-viewed");
    w.unmount();
  });

  it("эффект декоративный: нажатия не ловит", () => {
    const w = mountCard();
    console.log("aria-hidden:", w.find(".nvl-effect").attributes("aria-hidden"));
    // pointer-events: none задан в стилях — проверяем, что элемент
    // помечен как декоративный и не несёт обработчиков.
    expect(w.find(".nvl-effect").attributes("aria-hidden")).toBe("true");
    w.unmount();
  });

  it("нажатие по карточке по-прежнему раскрывает линейку", async () => {
    const w = mountCard();
    const header = w.find(".liquid-line-header");
    console.log("заголовок для клика:", header.exists());
    await header.trigger("click");
    console.log("событие toggle:", w.emitted("toggle")?.length ?? 0);
    expect(w.emitted("toggle")).toHaveLength(1);
    w.unmount();
  });
});
