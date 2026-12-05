import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import LiquidLineCard from "@/components/product/liquid/LiquidLineCard.vue";

function mountCard(topRank: number | null) {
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
      topRank,
    },
  });
}

describe("Кружок с номером топа", () => {
  it("показывается, когда ранг есть", () => {
    const w = mountCard(3);
    const rank = w.find(".liquid-line-top-rank");
    console.log("кружок:", rank.exists(), "| текст:", rank.text());
    expect(rank.exists()).toBe(true);
    expect(rank.text()).toBe("#3");
    w.unmount();
  });

  it("без ранга кружка нет", () => {
    const w = mountCard(null);
    console.log("кружок при null:", w.find(".liquid-line-top-rank").exists());
    expect(w.find(".liquid-line-top-rank").exists()).toBe(false);
    w.unmount();
  });

  it("крепит кружок к карточке вне области фото", () => {
    const w = mountCard(1);
    expect(w.find(".liquid-line-card > .liquid-line-top-rank").text()).toBe("#1");
    expect(w.find(".liquid-line-art .liquid-line-top-rank").exists()).toBe(false);
    w.unmount();
  });
});
