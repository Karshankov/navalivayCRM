import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "navalivay-lots-test-"));
const dbPath = path.join(tmpDir, "test.db");
process.env.DATABASE_FILE = dbPath;

const { db, initDb } = await import("../db.js");
const {
  createLot,
  updateLot,
  listAdminLots,
  getPublicLots,
  deleteLot,
  buildValidatedLotOrderItems,
} = await import("../utils/lots-service.js");
const {
  accrueForIssuedOrder,
  getLifetimeSpentMinor,
} = await import("../utils/cashback-service.js");

before(() => {
  initDb();

  // Seed isolated test categories, groups, products, variants
  db.prepare("INSERT OR REPLACE INTO categories (id, slug, name, [order]) VALUES (?, ?, ?, ?)").run(
    "cat_dev", "devices", "Устройства", 1,
  );
  db.prepare("INSERT OR REPLACE INTO categories (id, slug, name, [order]) VALUES (?, ?, ?, ?)").run(
    "cat_liq", "liquids", "Жидкости", 2,
  );
  db.prepare("INSERT OR REPLACE INTO category_groups (id, categoryId, slug, name, [order]) VALUES (?, ?, ?, ?, ?)").run(
    "grp_xros", "cat_dev", "xros", "VAPORESSO XROS", 1,
  );
  db.prepare("INSERT OR REPLACE INTO category_groups (id, categoryId, slug, name, [order]) VALUES (?, ?, ?, ?, ?)").run(
    "grp_monkey", "cat_liq", "monkey", "FREEZE MONKEY", 1,
  );

  db.prepare(
    "INSERT OR REPLACE INTO products (id, categoryId, groupId, title, priceRub, cost_price, stock, has_variants, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, DATETIME('now'))",
  ).run("prod_xros", "cat_dev", "grp_xros", "XROS Pro", 100, 60, 0, 1);

  db.prepare(
    "INSERT OR REPLACE INTO product_variants (id, product_id, name, color_code, price_rub, stock, position) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run("var_xros_black", "prod_xros", "Чёрный", "#111111", 100, 3, 0);

  db.prepare(
    "INSERT OR REPLACE INTO product_variants (id, product_id, name, color_code, price_rub, stock, position) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run("var_xros_empty", "prod_xros", "Красный", "#cc0000", 100, 0, 1);

  db.prepare(
    "INSERT OR REPLACE INTO products (id, categoryId, groupId, title, priceRub, cost_price, stock, has_variants, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, DATETIME('now'))",
  ).run("prod_liq_1", "cat_liq", "grp_monkey", "Арбуз — лёд", 18, 9, 4, 0);

  db.prepare(
    "INSERT OR REPLACE INTO products (id, categoryId, groupId, title, priceRub, cost_price, stock, has_variants, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, DATETIME('now'))",
  ).run("prod_liq_2", "cat_liq", "grp_monkey", "Мята", 18, 9, 2, 0);
});

after(() => {
  try {
    db.close();
  } catch {}
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Lots service — CRUD, stock visibility, pricing & cashback", () => {
  test("creates dynamic gift lot, filters out zero-stock variants, hides lot when step stock drops to 0", () => {
    const lot = createLot({
      title: "Под + жидкость\nв подарок",
      kicker: "ПОСТОЯННАЯ АКЦИЯ",
      description: "Устройство по своей цене + жидкость бесплатно",
      theme: "blue",
      cta_label: "Выбрать устройство",
      pricing_mode: "dynamic",
      cashback_accrual_enabled: false,
      cashback_redemption_enabled: false,
      cashback_level_progress_enabled: false,
      is_active: true,
      steps: [
        {
          short_label: "Устройство",
          title: "Начнём с устройства",
          required_qty: 1,
          step_pricing_mode: "catalog",
          targets: [{ target_type: "group", target_id: "grp_xros" }],
        },
        {
          short_label: "Жидкость",
          title: "Выбери жидкость",
          required_qty: 1,
          step_pricing_mode: "gift",
          badge_label: "В подарок",
          targets: [{ target_type: "group", target_id: "grp_monkey" }],
        },
      ],
    });

    assert.ok(lot.id);
    assert.equal(lot.steps.length, 2);

    // Public storefront should show the lot and exclude zero-stock variant var_xros_empty
    const publicLots = getPublicLots();
    const pub = publicLots.find((l) => l.id === lot.id);
    assert.ok(pub, "lot should be visible on storefront");
    const devOpts = pub.steps[0].families[0].models[0].options;
    assert.equal(devOpts.length, 1);
    assert.equal(devOpts[0].variantId, "var_xros_black");

    // Price validation: device = 100 BYN, gift liquid = 0 BYN -> total 100 BYN, cost = 60 + 9 = 69
    const built = buildValidatedLotOrderItems({
      lotRequests: [
        {
          lotId: lot.id,
          selections: [
            { stepId: lot.steps[0].id, productId: "prod_xros", variantId: "var_xros_black", quantity: 1 },
            { stepId: lot.steps[1].id, productId: "prod_liq_1", variantId: null, quantity: 1 },
          ],
        },
      ],
    });
    assert.equal(built.totalAmount, 100);
    assert.equal(built.totalCost, 69);
    assert.equal(built.items[0].total_price, 100);
    assert.equal(built.items[1].total_price, 0);
    assert.equal(built.items[0].lot_cashback_accrual, 0);
    assert.equal(built.items[0].lot_cashback_redemption, 0);
    assert.equal(built.items[0].lot_cashback_level_progress, 0);

    // Drop device stock to 0 -> lot must automatically disappear from storefront!
    db.prepare("UPDATE product_variants SET stock = 0 WHERE id = 'var_xros_black'").run();
    const afterOutOfStock = getPublicLots();
    assert.equal(afterOutOfStock.find((l) => l.id === lot.id), undefined);

    const adminDiag = listAdminLots().find((l) => l.id === lot.id);
    assert.equal(adminDiag.is_available_on_storefront, false);
    assert.deepEqual(adminDiag.unavailable_steps, ["Устройство"]);

    // Restore stock
    db.prepare("UPDATE product_variants SET stock = 3 WHERE id = 'var_xros_black'").run();
    deleteLot(lot.id);
  });

  test("fixed price lot distributes exact total down to kopecks and enforces combined stock limit", () => {
    const lot = createLot({
      title: "2 жидкости\nпо фикс цене",
      kicker: "ЛОТ НЕДЕЛИ",
      theme: "red",
      pricing_mode: "fixed",
      fixed_price: 25,
      cashback_accrual_enabled: false,
      cashback_redemption_enabled: true,
      cashback_level_progress_enabled: false,
      is_active: true,
      steps: [
        {
          short_label: "2 жидкости",
          title: "Выбери 2 жидкости",
          required_qty: 2,
          targets: [{ target_type: "category", target_id: "cat_liq" }],
        },
      ],
    });

    const built = buildValidatedLotOrderItems({
      lotRequests: [
        {
          lotId: lot.id,
          selections: [
            { stepId: lot.steps[0].id, productId: "prod_liq_1", quantity: 1 },
            { stepId: lot.steps[0].id, productId: "prod_liq_2", quantity: 1 },
          ],
        },
      ],
    });
    const sum = built.items.reduce((s, i) => s + i.total_price, 0);
    assert.equal(Math.round(sum * 100), 2500);
    assert.equal(built.totalAmount, 25);

    // Combined stock check: prod_liq_2 has stock=2; if regular items already demand 2, lot demanding 1 must fail
    const regularDemand = new Map([["prod_liq_2::", 2]]);
    assert.throws(() => {
      buildValidatedLotOrderItems({
        lotRequests: [
          {
            lotId: lot.id,
            selections: [
              { stepId: lot.steps[0].id, productId: "prod_liq_1", quantity: 1 },
              { stepId: lot.steps[0].id, productId: "prod_liq_2", quantity: 1 },
            ],
          },
        ],
        regularDemandByKey: regularDemand,
      });
    }, /Недостаточно товара/);

    // Verify updateLot preserves existing step IDs
    const originalStepId = lot.steps[0].id;
    const updated = updateLot(lot.id, {
      ...lot,
      fixed_price: 27,
    });
    assert.equal(updated.fixed_price, 27);
    assert.equal(updated.steps[0].id, originalStepId);

    // Verify stale/regenerated stepId in client cart still validates via allowedProductIds fallback
    const builtFromStaleStepId = buildValidatedLotOrderItems({
      lotRequests: [
        {
          lotId: lot.id,
          selections: [
            { stepId: "lstep_stale_old_id", productId: "prod_liq_1", quantity: 1 },
            { stepId: "lstep_stale_old_id", productId: "prod_liq_2", quantity: 1 },
          ],
        },
      ],
    });
    assert.equal(builtFromStaleStepId.totalAmount, 27);
    assert.equal(builtFromStaleStepId.items.length, 2);

    deleteLot(lot.id);
  });

  test("cashback accrual and level progress exclude lot items when flags are disabled", () => {
    db.prepare(
      "INSERT OR REPLACE INTO customers (id, telegram_id, first_name) VALUES ('cust_lot_1', '999000111', 'Test')",
    ).run();

    // Order with 20 BYN regular item (eligible) + 30 BYN lot item (accrual=0, level_progress=0)
    db.prepare(
      `INSERT INTO orders (id, order_number, customer_id, status, total_amount, final_amount, paid_at, is_wholesale)
       VALUES ('ord_lot_mix', 9001, 'cust_lot_1', 'delivered', 50, 50, DATETIME('now'), 0)`,
    ).run();

    db.prepare(
      `INSERT INTO order_items (
        id, order_id, product_id, product_title, quantity, price_per_unit, cost_per_unit,
        total_price, total_cost, lot_instance_id, lot_cashback_accrual, lot_cashback_redemption, lot_cashback_level_progress
      ) VALUES
        ('oi_reg', 'ord_lot_mix', 'prod_liq_1', 'Regular', 1, 20, 10, 20, 10, NULL, 1, 1, 1),
        ('oi_lot', 'ord_lot_mix', 'prod_liq_2', 'Lot Item', 1, 30, 10, 30, 10, 'linst_1', 0, 0, 0)`,
    ).run();

    // Lifetime spent should only count the 20 BYN regular item (2000 minor), NOT the 30 BYN lot item
    const spentMinor = getLifetimeSpentMinor("cust_lot_1");
    assert.equal(spentMinor, 2000);

    // Cashback accrual at level 1 (3%) should accrue 3% of 20 BYN = 0.60 BYN (60 minor), NOT 3% of 50 BYN (150 minor)
    const res = accrueForIssuedOrder({
      orderId: "ord_lot_mix",
      customerId: "cust_lot_1",
      finalAmountByn: 50,
      isWholesale: false,
      actor: "test",
    });
    assert.equal(res.accrualMinor, 60);

    // Pure lot order with accrual=0 must accrue 0 even if surcharge raises final_amount above total_amount
    db.prepare(
      `INSERT INTO orders (id, order_number, customer_id, status, total_amount, final_amount, additional_cost, paid_at, is_wholesale)
       VALUES ('ord_lot_only', 9002, 'cust_lot_1', 'delivered', 50, 55, 5, DATETIME('now'), 0)`,
    ).run();
    db.prepare(
      `INSERT INTO order_items (
        id, order_id, product_id, product_title, quantity, price_per_unit, cost_per_unit,
        total_price, total_cost, lot_id, lot_instance_id, lot_cashback_accrual, lot_cashback_redemption, lot_cashback_level_progress
      ) VALUES
        ('oi_lot_only', 'ord_lot_only', 'prod_liq_2', 'Box', 1, 50, 20, 50, 20, 'lot_box', 'linst_box', 0, 0, 1)`,
    ).run();
    const resOnly = accrueForIssuedOrder({
      orderId: "ord_lot_only",
      customerId: "cust_lot_1",
      finalAmountByn: 55,
      isWholesale: false,
      actor: "test",
    });
    assert.equal(resOnly, null);

    // Lot 50 BYN (accrual=0, redeem=0) + regular 20 BYN with 10 BYN cashback redeemed => final 60 BYN, eligible = 10 BYN => 3% = 30 minor
    db.prepare(
      `INSERT INTO orders (id, order_number, customer_id, status, total_amount, final_amount, cashback_redeemed_minor, paid_at, is_wholesale)
       VALUES ('ord_lot_redeem', 9003, 'cust_lot_1', 'delivered', 70, 60, 1000, DATETIME('now'), 0)`,
    ).run();
    db.prepare(
      `INSERT INTO order_items (
        id, order_id, product_id, product_title, quantity, price_per_unit, cost_per_unit,
        total_price, total_cost, lot_id, lot_instance_id, lot_cashback_accrual, lot_cashback_redemption, lot_cashback_level_progress
      ) VALUES
        ('oi_lr_lot', 'ord_lot_redeem', 'prod_liq_2', 'Box', 1, 50, 20, 50, 20, 'lot_box', 'linst_box2', 0, 0, 1),
        ('oi_lr_reg', 'ord_lot_redeem', 'prod_liq_1', 'Regular', 1, 20, 10, 20, 10, NULL, NULL, 1, 1, 1)`,
    ).run();
    const resRedeem = accrueForIssuedOrder({
      orderId: "ord_lot_redeem",
      customerId: "cust_lot_1",
      finalAmountByn: 60,
      isWholesale: false,
      actor: "test",
    });
    assert.equal(resRedeem.accrualMinor, 30);
  });
});
