import { describe, expect, it } from "vitest";
import {
  getMaxBasePriceForProducts,
  getMinBasePriceForProducts,
} from "@/components/product/groupPrice";

function product(priceRub: number, extra: Record<string, unknown> = {}) {
  return { id: "p", title: "Вкус", priceRub, stock: 5, hasVariants: false, ...extra } as never;
}

/**
 * В блоке справа стоит одна цена на всю линейку. У части линеек вкусы
 * продаются по разным ценам (у CATSWILL 9, 15 и 17), и минимум там
 * обещал бы цену, которой у половины вкусов нет.
 */
describe("Цена линейки для блока справа", () => {
  it("при разных ценах берётся самая высокая", () => {
    const products = [product(9), product(15), product(17)];
    console.log("цены 9, 15, 17 → макс:", getMaxBasePriceForProducts(products));
    console.log("                     мин:", getMinBasePriceForProducts(products));
    expect(getMaxBasePriceForProducts(products)).toBe(17);
    expect(getMinBasePriceForProducts(products)).toBe(9);
  });

  it("при единой цене максимум и минимум совпадают", () => {
    const products = [product(15), product(15), product(15)];
    console.log("цены 15, 15, 15 → макс:", getMaxBasePriceForProducts(products));
    expect(getMaxBasePriceForProducts(products)).toBe(15);
  });

  it("без товаров цены нет", () => {
    console.log("пустой список:", getMaxBasePriceForProducts([]));
    expect(getMaxBasePriceForProducts([])).toBeNull();
  });

  it("товар без цены не ломает расчёт", () => {
    const products = [product(15), product(0), product(18)];
    console.log("с нулевой ценой → макс:", getMaxBasePriceForProducts(products));
    // Ноль не цена: hasPositivePrice его отбрасывает.
    expect(getMaxBasePriceForProducts(products)).toBe(18);
  });

  it("два вкуса по 15 и 18 — покажем 18", () => {
    const products = [product(15), product(18)];
    console.log("РИК И МОРТИ: 15 и 18 →", getMaxBasePriceForProducts(products));
    expect(getMaxBasePriceForProducts(products)).toBe(18);
  });
});
