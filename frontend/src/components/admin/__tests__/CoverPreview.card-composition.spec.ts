import { mount } from "@vue/test-utils";
import { defineComponent } from "vue";
import { describe, expect, it } from "vitest";
import CoverPreview from "@/components/admin/CoverPreview.vue";

const LiquidLineCard = defineComponent({
  props: ["groupId", "title", "coverImage", "coverZoom", "coverShift", "coverOffsetY", "coverManual", "expanded"],
  template: '<div class="liquid-line-art">{{ title }}</div>',
});

describe("Превью жидкостей в CRM", () => {
  it("использует карточку Mini App и передаёт ей несохранённый кадр", async () => {
    const wrapper = mount(CoverPreview, {
      global: { stubs: { LiquidLineCard } },
      props: {
        liquid: true,
        groupId: "podgon",
        src: "/cover.png",
        title: "PODONKI PODGON",
        zoom: 150,
        shiftX: -4,
        shiftY: 10,
        manual: true,
      },
    });

    const frame = wrapper.get('[data-test="preview-own"]');
    const card = frame.getComponent(LiquidLineCard);
    expect(frame.attributes()).toHaveProperty("inert");
    expect(card.props()).toMatchObject({
      groupId: "podgon",
      title: "PODONKI PODGON",
      coverImage: "/cover.png",
      coverZoom: 150,
      coverShift: -4,
      coverOffsetY: 10,
      coverManual: true,
      expanded: false,
    });
    await wrapper.setProps({ shiftY: -10 });
    expect(card.props("coverOffsetY")).toBe(-10);
    wrapper.unmount();
  });
});
