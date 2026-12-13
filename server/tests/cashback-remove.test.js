import { db } from "../db.js";
import { redeemForOrder } from "../utils/cashback-service.js";
import { describe, it, expect } from "vitest";

describe("cashback-remove", () => {
  it("should allow removing cashback from an order", async () => {
    // 1. Create order with cashback
    const orderId = "order-test-123";
    const customerId = "cust-test-123";
    db.prepare("INSERT INTO orders (id, status, total_amount, cashback_redeemed_minor) VALUES (?, 'new', 30, 3000)").run(orderId);
    db.prepare("INSERT INTO cashback_balances (customer_id, balance_minor) VALUES (?, 0)").run(customerId);
    db.prepare("INSERT INTO order_cashback_redemptions (order_id, customer_id, units_minor) VALUES (?, ?, 3000)").run(orderId, customerId);

    // 2. Remove via PATCH (manual invocation of the logic we just added)
    // We expect revertRedemptionForOrder to be called and cashback restored.
    const { revertRedemptionForOrder } = await import("../utils/cashback-service.js");
    revertRedemptionForOrder(orderId);

    const order = db.prepare("SELECT cashback_redeemed_minor FROM orders WHERE id = ?").get(orderId);
    const balance = db.prepare("SELECT balance_minor FROM cashback_balances WHERE customer_id = ?").get(customerId);

    expect(order.cashback_redeemed_minor).toBe(0);
    expect(balance.balance_minor).toBe(3000);
  });
});
