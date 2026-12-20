import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import ReviewRatingLink from "@/components/reviews/ReviewRatingLink.vue";

/**
 * Родительская линейка показывает отзывы, собранные с вложенных.
 * Открыть их тут нельзя: сами отзывы лежат на карточках вложенных
 * линеек, и строка обязана быть текстом, а не кнопкой.
 */
describe("Отзывы родительской линейки", () => {
  it("у родительской строки отзывов нет", () => {
    const w = mount(ReviewRatingLink, {
      props: { count: 136, averageRating: 4.94, mode: "parent" },
    });
    console.log("строка есть:", w.find(".review-rating-row").exists());
    console.log("кнопок:", w.findAll("button").length);
    // Ни числа, ни оценки, ни кнопки: родительская линейка отзывы не
    // показывает — они на вложенных.
    expect(w.find(".review-rating-row").exists()).toBe(false);
    expect(w.findAll("button")).toHaveLength(0);
    w.unmount();
  });

  it("у обычной линейки строка осталась кнопкой", () => {
    const w = mount(ReviewRatingLink, {
      props: { count: 45, averageRating: 5, mode: "leaf" },
    });
    console.log("кнопок:", w.findAll("button").length);
    expect(w.findAll("button")).toHaveLength(1);
    expect(w.find(".review-rating-row__parent-total").exists()).toBe(false);
    w.unmount();
  });

  it("без отзывов у родительской строки нет", () => {
    const w = mount(ReviewRatingLink, {
      props: { count: 0, averageRating: null, mode: "parent" },
    });
    console.log("строка есть:", w.find(".review-rating-row").exists());
    expect(w.find(".review-rating-row").exists()).toBe(false);
    w.unmount();
  });
});
