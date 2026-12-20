import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { mount } from "@vue/test-utils";
import RezonanceGesturesOnboarding from "../RezonanceGesturesOnboarding.vue";

describe("RezonanceGesturesOnboarding", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("показывает шаг 1 с 6 категориями, блокирует «Далее» на 5 сек, затем переходит на шаг 2 и завершает", async () => {
    const wrapper = mount(RezonanceGesturesOnboarding);

    expect(wrapper.find('[data-test="gestures-step-1"]').exists()).toBe(true);
    expect(wrapper.text()).toContain("Листай категории свайпом");
    for (const label of ["Жидкости", "Расходники", "Снюс", "Одноразки", "Устройства", "Кальянка"]) {
      expect(wrapper.text()).toContain(label);
    }

    const nextBtn = wrapper.get('[data-test="gestures-next-btn"]');
    expect(nextBtn.attributes("disabled")).toBeDefined();

    // Клик раньше 5 секунд не переводит на шаг 2
    await nextBtn.trigger("click");
    expect(wrapper.find('[data-test="gestures-step-1"]').exists()).toBe(true);

    // Через 5 секунд кнопка разблокируется
    vi.advanceTimersByTime(5000);
    await wrapper.vm.$nextTick();
    expect(nextBtn.attributes("disabled")).toBeUndefined();

    await nextBtn.trigger("click");
    expect(wrapper.find('[data-test="gestures-step-2"]').exists()).toBe(true);
    expect(wrapper.text()).toContain("Чтобы вернуться назад");
    expect(wrapper.text()).toContain("Смахни от левого края вправо");

    // На шаге 2 кнопка снова заблокирована на 5 секунд
    const doneBtn = wrapper.get('[data-test="gestures-done-btn"]');
    expect(doneBtn.attributes("disabled")).toBeDefined();

    await doneBtn.trigger("click");
    expect(wrapper.emitted("done")).toBeUndefined();

    vi.advanceTimersByTime(5000);
    await wrapper.vm.$nextTick();
    expect(doneBtn.attributes("disabled")).toBeUndefined();

    await doneBtn.trigger("click");
    vi.advanceTimersByTime(420);
    await wrapper.vm.$nextTick();
    expect(wrapper.emitted("done")).toHaveLength(1);
  });
});
