import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";

/**
 * Счётчик «− 1 +» в раскрытом списке вкусов должен читаться как одно
 * целое: число без рамки, кнопки одинаковые, правый «+» не двигается
 * при смене разряда, минус при единице остаётся рабочим.
 *
 * Раскрытие в headless не срабатывает, поэтому проверяем стили в
 * исходнике — так тест поймает и случайный откат.
 */
async function readCard(): Promise<string> {
  return readFile("src/components/product/liquid/LiquidLineCard.vue", "utf-8");
}

function block(source: string, selector: string): string {
  const start = source.indexOf(`${selector} {`);
  if (start < 0) return "";
  return source.slice(start, source.indexOf("}", start));
}

describe("Счётчик количества в списке вкусов", () => {
  it("у числа нет рамки и подложки", async () => {
    const src = await readCard();
    const field = block(src, ".liquid-qty-field");
    console.log("рамка:", field.includes("border") ? "есть ✗" : "нет ✓");
    console.log("подложка:", field.includes("background") ? "есть ✗" : "нет ✓");
    expect(field).not.toContain("border");
    expect(field).not.toContain("background");
  });

  it("число тёмное и читается между кнопками", async () => {
    const src = await readCard();
    const field = block(src, ".liquid-qty-field");
    console.log("цвет:", field.match(/color:\s*\S+/)?.[0]);
    expect(field).toContain("color: #191919");
  });

  it("ширина числа фиксированная — плюс не сдвинется", async () => {
    const src = await readCard();
    const field = block(src, ".liquid-qty-field");
    const width = field.match(/width:\s*(\d+)px/)?.[1];
    console.log("ширина поля:", width + "px");
    // Ширина задана в пикселях, а не в ch/auto: при переходе 9→10
    // или 99→100 правый «+» останется на месте.
    expect(Number(width)).toBeGreaterThan(0);
  });

  it("обе кнопки одинаковые: размер, форма, фон", async () => {
    const src = await readCard();
    const btn = block(src, ".liquid-qty-btn");
    const size = btn.match(/width:\s*(\d+)px/)?.[1];
    console.log("кнопка:", size + "px, radius:", btn.match(/border-radius:\s*[^;]+/)?.[0]);
    console.log("фон:", btn.match(/background:\s*\S+/)?.[0]);
    expect(btn).toContain("width: 40px");
    expect(btn).toContain("height: 40px");
    expect(btn).toContain("background: #f5f7fa");
  });

  it("минус при количестве 1 не приглушён", async () => {
    const src = await readCard();
    const first = block(src, ".liquid-qty-btn.is-first");
    console.log("is-first:", first.match(/opacity:\s*\S+/)?.[0]);
    // Он рабочий: убирает последнюю единицу и возвращает «+».
    expect(first).toContain("opacity: 1");
    expect(first).not.toContain("opacity: 0.4");
  });

  it("между названием и управлением не меньше 12px", async () => {
    const src = await readCard();
    const info = block(src, ".liquid-flavor-info");
    const pad = info.match(/padding-right:\s*(\d+)px/)?.[1];
    console.log("отступ справа:", pad + "px");
    expect(Number(pad)).toBeGreaterThanOrEqual(12);
  });

  it("строка выравнивает кнопки по вертикальному центру", async () => {
    const src = await readCard();
    const row = block(src, ".liquid-flavor-row");
    console.log("align-items:", row.match(/align-items:\s*\S+/)?.[0]);
    expect(row).toContain("align-items: center");
  });

  it("блок управления прижат вправо и не сжимается", async () => {
    const src = await readCard();
    const actions = block(src, ".liquid-flavor-actions");
    console.log("flex-shrink:", actions.match(/flex-shrink:\s*\S+/)?.[0]);
    // Правый «+» стоит у края: блок растёт влево, а не двигает плюс.
    expect(actions).toContain("flex-shrink: 0");
  });
});
