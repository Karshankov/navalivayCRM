import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";

/**
 * Список вкусов внутри раскрытой плитки: названия спокойнее названия
 * линейки, разделители приглушены, верхний — заметнее остальных.
 *
 * Раскрытие в headless не срабатывает, поэтому проверяем стили
 * в исходнике: так тест поймает и случайную правку обратно.
 */
async function readCard(): Promise<string> {
  return readFile("src/components/product/liquid/LiquidLineCard.vue", "utf-8");
}

function block(source: string, selector: string): string {
  const start = source.indexOf(`${selector} {`);
  if (start < 0) return "";
  const end = source.indexOf("}", start);
  return source.slice(start, end);
}

describe("Список вкусов в раскрытии", () => {
  it("названия вкусов — medium, а не bold", async () => {
    const src = await readCard();
    for (const cls of [".liquid-flavor-title", ".liquid-variant-title", ".liquid-subline-title"]) {
      const css = block(src, cls);
      const weight = css.match(/font-weight:\s*(\d+)/)?.[1];
      console.log(`${cls}: вес ${weight}`);
      expect(weight).toBe("500");
    }
  });

  it("название линейки осталось жирнее вкусов", async () => {
    const src = await readCard();
    // Ищем именно правило заголовка: у приглушённой карточки в избранном
    // есть отдельное правило с тем же классом и другим цветом.
    const match = src.match(/\n\.liquid-line-title \{([^}]*)\}/);
    const titleWeight = match?.[1].match(/font-weight:\s*(\d+)/)?.[1];
    const flavorWeight = block(src, ".liquid-flavor-title").match(/font-weight:\s*(\d+)/)?.[1];
    console.log(`линейка ${titleWeight}, вкус ${flavorWeight}`);
    expect(Number(titleWeight)).toBeGreaterThan(Number(flavorWeight));
  });

  it("размер вкусов совпадает с крепостью, цвет сохранён", async () => {
    const src = await readCard();
    const css = block(src, ".liquid-flavor-title");
    console.log("размер:", css.match(/font-size:\s*\S+/)?.[0], "| цвет:", css.match(/color:\s*\S+/)?.[0]);
    expect(css).toContain("font-size: 13.2px");
    expect(css).toContain("color: #191919");
  });

  it("разделители между вкусами приглушены", async () => {
    const src = await readCard();
    const flavor = block(src, ".liquid-flavor-row");
    const variant = block(src, ".liquid-variant-row");
    console.log("вкусы снизу:", flavor.match(/border-bottom:[^;]+/)?.[0]);
    console.log("варианты снизу:", variant.match(/border-bottom:[^;]+/)?.[0]);
    expect(flavor).toContain("border-bottom: 1px solid #f0f2f5");
    expect(variant).toContain("border-bottom: 1px solid #f0f2f5");
  });

  it("верхний разделитель заметнее остальных", async () => {
    const src = await readCard();
    const first = block(src, ".liquid-flavor-row:first-child");
    console.log("верхний:", first.match(/border-top:[^;]+/)?.[0]);
    // Тонкий и темнее приглушённых: отделяет шапку линейки от списка.
    expect(first).toContain("border-top: 1px solid #dce1e8");
  });

  it("толщина разделителей осталась 1px", async () => {
    const src = await readCard();
    const all = [...src.matchAll(/border-(top|bottom): (\d+)px solid #(f0f2f5|dce1e8)/g)];
    console.log("найдено разделителей:", all.length);
    for (const m of all) expect(m[2]).toBe("1");
  });
});
