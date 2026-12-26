import { beforeEach, describe, expect, it } from "vitest";
import { useProcurementV2Cart } from "@/composables/useProcurementV2Cart";
import type { ProcurementV2Item } from "@/stores/crm";

function makeItem(overrides: Partial<ProcurementV2Item> = {}): ProcurementV2Item {
  return {
    id: "p1",
    key: "p1",
    productId: "p1",
    variantId: null,
    isVariant: false,
    title: "Манго",
    variantName: null,
    label: "Манго",
    categoryId: "c1",
    categoryName: "Жидкости",
    subGroupId: "g1",
    subGroupName: null,
    groupName: "PODONKI",
    retailStock: 1,
    warehouseStock: 0,
    totalStock: 1,
    companyStock: 1,
    priceRub: 17,
    costPrice: 8,
    lastProcurementCost: 9,
    soldInWindow: 15,
    soldInDeadWindow: 20,
    dailySales: 0.5,
    daysLeft: 2,
    speedTag: "hit",
    needsWarehouseTransfer: false,
    pendingProcurementQty: 0,
    pendingProcurementNumbers: [],
    pendingTransferQty: 0,
    pendingTransferNumbers: [],
    image: null,
    ...overrides,
  };
}

describe("useProcurementV2Cart", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("adds, increments, decrements and isolates variant keys", () => {
    const cart = useProcurementV2Cart();
    const mango = makeItem();
    const variant = makeItem({
      id: "v1",
      key: "p2:v1",
      productId: "p2",
      variantId: "v1",
      isVariant: true,
      title: "Бак",
      variantName: "Черный",
      label: "Бак · Черный",
      groupName: "Баки",
    });

    cart.incrementItem(mango, 2);
    cart.setItemQty(variant, 5);
    expect(cart.itemCount.value).toBe(2);
    expect(cart.totalQuantity.value).toBe(7);
    expect(cart.getQty("p1")).toBe(2);
    expect(cart.getQty("p2:v1")).toBe(5);

    cart.decrementItem("p1", 1);
    expect(cart.getQty("p1")).toBe(1);
    cart.decrementItem("p1", 1);
    expect(cart.itemCount.value).toBe(1);
  });

  it("formats clean Telegram order text with and without prices", () => {
    const cart = useProcurementV2Cart();
    cart.setItemQty(makeItem(), 10);
    const plain = cart.formatForTelegram({ includePrices: false });
    expect(plain).toContain("PODONKI");
    expect(plain).toContain("— Манго: 10 шт");
    expect(plain).not.toContain("BYN");

    const withPrices = cart.formatForTelegram({ includePrices: true });
    expect(withPrices).toContain("10 шт × 9.00 = 90.00 BYN");
  });
});
