import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import CategoryFilterBar from "@/components/product/CategoryFilterBar.vue";

/**
 * Версия из filters-fully-native.html: поиск, компактные плитки 50px
 * и крепость через нативный список системы.
 */
describe("CategoryFilterBar: нативные плитки", () => {
  beforeEach(() => { document.body.innerHTML = ""; });
  afterEach(() => { document.body.innerHTML = ""; });

  function mountBar(props: Record<string, unknown> = {}) {
    return mount(CategoryFilterBar, {
      props: { profile: "liquids", discountCount: 0, ...props },
      attachTo: document.body,
    });
  }

  it("рисует поиск, «часто берут» и выбор крепости", async () => {
    const w = mountBar();
    await flushPromises();

    console.log("поиск:", w.find("[data-test=filter-search]").exists());
    console.log("часто берут:", w.find("[data-test=filter-top]").exists());
    console.log("крепость:", w.find("[data-test=filter-strength]").exists());
    console.log("тип поля крепости:", w.find("[data-test=filter-strength]").element.tagName);

    expect(w.find("[data-test=filter-search]").exists()).toBe(true);
    expect(w.find("[data-test=filter-strength]").element.tagName).toBe("SELECT");
    w.unmount();
  });

  it("в списке крепости четыре варианта, первый — любой", async () => {
    const w = mountBar();
    await flushPromises();

    const options = w.findAll("[data-test=filter-strength] option");
    console.log("вариантов:", options.length);
    console.log("подписи:", options.map((o) => o.text()).join(" | "));

    expect(options).toHaveLength(4);
    expect(options[0].text()).toBe("Любая крепость");
    w.unmount();
  });

  it("нажатие «часто берут» отправляет toggle-top", async () => {
    const w = mountBar();
    await flushPromises();

    await w.find("[data-test=filter-top]").trigger("change");
    console.log("событие toggle-top:", w.emitted("toggle-top")?.length ?? 0);
    expect(w.emitted("toggle-top")).toHaveLength(1);
    w.unmount();
  });

  it("выбор крепости применяет фильтр", async () => {
    const w = mountBar();
    await flushPromises();

    const select = w.find("[data-test=filter-strength]");
    await select.setValue("strong");
    await flushPromises();

    const events = w.emitted("toggle-strength");
    console.log("toggle-strength:", JSON.stringify(events));
    expect(events?.[0]).toEqual(["strong"]);
    w.unmount();
  });

  it("«Любая крепость» снимает фильтр", async () => {
    const w = mountBar({ strengthTier: "strong" });
    await flushPromises();

    await w.find("[data-test=filter-strength]").setValue("");
    await flushPromises();

    const events = w.emitted("toggle-strength");
    console.log("снятие:", JSON.stringify(events));
    expect(events?.[0]).toEqual(["strong"]);
    w.unmount();
  });

  it("подпись плитки показывает выбранную крепость", async () => {
    const w = mountBar({ strengthTier: "light" });
    await flushPromises();

    const caption = w.find(".filter-tile--strength .filter-tile__caption").text();
    console.log("подпись:", caption);
    console.log("плитка залита:", w.find(".filter-tile--strength").classes().includes("is-selected"));
    expect(caption).toBe("Лёгкая");
    w.unmount();
  });

  it("при выборе крепости поле синхронизируется с фильтром", async () => {
    const w = mountBar({ strengthTier: "very_strong" });
    await flushPromises();

    const value = (w.find("[data-test=filter-strength]").element as HTMLSelectElement).value;
    console.log("значение поля:", value);
    expect(value).toBe("very_strong");
    w.unmount();
  });

  it("поиск — кнопка, которая открывает оверлей (событие open-search)", async () => {
    const w = mountBar();
    await flushPromises();

    const search = w.find("[data-test=filter-search]");
    // Это кнопка-приглашение, а не поле ввода: ввод живёт в оверлее.
    expect(search.element.tagName).toBe("BUTTON");

    await search.trigger("click");
    await flushPromises();

    console.log("событие open-search:", w.emitted("open-search")?.length ?? 0);
    expect(w.emitted("open-search")).toHaveLength(1);
    w.unmount();
  });

  it("у снюса нет плитки крепости", async () => {
    const w = mountBar({ profile: "snus_plates" });
    await flushPromises();

    console.log("крепость у снюса:", w.find("[data-test=filter-strength]").exists());
    expect(w.find("[data-test=filter-strength]").exists()).toBe(false);
    w.unmount();
  });

  it("в режиме «только поиск» поле видно и без профиля фильтров (одноразки, кальянка)", async () => {
    const w = mountBar({ profile: "none", searchOnly: true });
    await flushPromises();

    // У одноразок и кальянки профиль фильтров «none», но поиск по вкусам
    // там нужен — раньше бар скрывался и поиска не было вовсе.
    console.log("поиск при profile=none:", w.find("[data-test=filter-search]").exists());
    expect(w.find("[data-test=filter-search]").exists()).toBe(true);
    expect(w.find("[data-test=filter-tiles]").exists()).toBe(false);
    w.unmount();
  });

  it("без searchOnly и без профиля бар скрыт", async () => {
    const w = mountBar({ profile: "none" });
    await flushPromises();

    expect(w.find("[data-test=filter-search]").exists()).toBe(false);
    w.unmount();
  });
});
