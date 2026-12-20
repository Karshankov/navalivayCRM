/**
 * Регрессия: списание кэшбэка на заказе (баг «заказ по полной цене и без
 * пометки списания»).
 *
 * Проверяем:
 *   - при создании заказа со списанием кэшбэка `discount_amount` остаётся 0
 *     (кэшбэк — НЕ скидка менеджера), `final_amount` уменьшен, а сумма
 *     списания пишется в отдельную колонку `cashback_redeemed_minor`;
 *   - выручка в списке доставленных считается по `final_amount` (заказ,
 *     оплаченный кэшбэком целиком, даёт 0, а не полную стоимость);
 *   - отмена заказа возвращает кэшбэк на баланс и обнуляет колонку;
 *   - начисление при выдаче от final_amount: заказ, оплаченный кэшбэком
 *     целиком (final=0), кэшбэка не начисляет.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";
import { telegramHeaders } from "./helpers/telegram-auth.js";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "cashback-redemption-"));
process.env.DATABASE_FILE = path.join(tempDir, "test.db");
process.env.BOT_TOKEN = "test-bot-token";
process.env.NODE_ENV = "test";
process.env.ALLOW_INSECURE_TELEGRAM_AUTH = "1";
process.env.TEST_PUBLIC_MINIAPP_MUTATION_RATE_LIMIT_MAX = "1000";

const { initDb, db } = await import("../db.js");
const { publicRouter } = await import("../routes/public.js");
const { crmOperationsRouter } = await import("../routes/crm-operations.js");
const { issueToken } = await import("../auth.js");
const {
  addCashbackMinor,
  setCashbackSettings,
  revertRedemptionForOrder,
  accrueForIssuedOrder,
  getBalanceMinor,
} = await import("../utils/cashback-service.js");

initDb();

// Живой Telegram недоступен — заглушка getChat.
const nativeFetch = globalThis.fetch;
globalThis.fetch = async (input, opts) => {
  const url = String(input);
  if (url.startsWith("https://api.telegram.org/")) {
    const chatId = new URL(url).searchParams.get("chat_id") || "";
    return new Response(
      JSON.stringify({ ok: true, result: { id: Number(chatId), username: `user_${chatId}`, first_name: "Test" } }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  return nativeFetch(input, opts);
};

db.prepare(`INSERT OR IGNORE INTO categories (id, slug, name, [order], hide_empty, display_mode)
  VALUES ('cat_cb', 'zhidkosti', 'Жидкости', 0, 0, 'default')`).run();
db.prepare(`INSERT OR IGNORE INTO products (id, categoryId, groupId, title, priceRub, description, use_category_image, createdAt, cost_price, stock, min_stock, has_variants)
  VALUES ('prod_cb', 'cat_cb', NULL, 'Liquid Cherry', 30, '', 0, DATETIME('now'), 10, 100, 0, 0)`).run();

const app = express();
app.use(express.json());
app.use(publicRouter);
app.use(crmOperationsRouter);
const server = await new Promise((resolve) => { const i = app.listen(0, () => resolve(i)); });
const baseUrl = `http://127.0.0.1:${server.address().port}`;

const identity = { telegram_id: "7001", telegram_username: "cash_redeem_user", first_name: "Test", last_name: "User" };
const customerId = "cust_cb_redeem";
db.prepare(`INSERT INTO customers (id, telegram_id, telegram_username, first_name, last_name, first_visit_at)
  VALUES (?, ?, ?, 'Test', 'User', DATETIME('now'))`).run(customerId, identity.telegram_id, identity.telegram_username);

// Разрешаем списание до 100% суммы заказа, кладём 30 BYN.
setCashbackSettings({ max_redemption_percent: 100 });
addCashbackMinor({ customerId, deltaMinor: 3000, reason: "manual_credit", note: "seed" });

function orderRow(id) {
  return db.prepare("SELECT total_amount, discount_amount, final_amount, cashback_redeemed_minor FROM orders WHERE id = ?").get(id);
}

async function createOrder(redeemByn) {
  const response = await fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...telegramHeaders(identity) },
    body: JSON.stringify({
      telegram_id: identity.telegram_id,
      telegram_username: identity.telegram_username,
      first_name: "Test",
      last_name: "User",
      delivery_type: "pickup",
      items: [{ product_id: "prod_cb", variant_id: null, quantity: 1, price_per_unit: 30, product_title: "Liquid Cherry", variant_name: null }],
      cashback_redeem_byn: redeemByn,
    }),
  });
  return { status: response.status, data: await response.json() };
}

let passed = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  passed += 1;
  console.log(`  OK: ${msg}`);
}

try {
  console.log("--- создание заказа со списанием кэшбэка ---");
  const created = await createOrder(30);
  ok(created.status === 200 && created.data.order_id, "заказ создан");
  const row = orderRow(created.data.order_id);
  ok(row.discount_amount === 0, "discount_amount остаётся 0 (кэшбэк — не скидка)");
  ok(row.final_amount === 0, "final_amount = 0 (30 − 30)");
  ok(row.cashback_redeemed_minor === 3000, "cashback_redeemed_minor = 3000 копеек");
  ok(getBalanceMinor(customerId) === 0, "баланс кэшбэка списан до 0");

  async function editRedemption(amount, expectedTotal) {
    const id = created.data.order_id;
    const revision = db.prepare("SELECT audit_revision FROM orders WHERE id = ?").get(id).audit_revision;
    const response = await fetch(`${baseUrl}/api/orders/${id}/modify-by-customer`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...telegramHeaders(identity) },
      body: JSON.stringify({
        ...identity, delivery_type: "pickup", updated_payment_method: "cash",
        expected_audit_revision: revision, expected_final_amount: expectedTotal,
        items: [{ product_id: "prod_cb", variant_id: null, quantity: 1 }],
        cashback_redeem_byn: amount,
      }),
    });
    return response;
  }
  ok(!(await editRedemption(0, 0)).ok, "неверный итог отклонён");
  ok(getBalanceMinor(customerId) === 0 && orderRow(created.data.order_id).cashback_redeemed_minor === 3000, "ошибка не вернула списание");
  const removed = await editRedemption(0, 30);
  assert.equal(removed.status, 200, await removed.text());
  ok(orderRow(created.data.order_id).final_amount === 30 && getBalanceMinor(customerId) === 3000, "клиент снял списание без изменения товаров");
  ok((await editRedemption(0, 30)).ok && getBalanceMinor(customerId) === 3000, "повтор не удвоил возврат");
  ok((await editRedemption(30, 0)).ok && getBalanceMinor(customerId) === 0 && orderRow(created.data.order_id).final_amount === 0, "повторное списание до нуля");

  const adminToken = issueToken({ u: "cashback-redemption-admin" });
  db.prepare("UPDATE orders SET status='in_progress' WHERE id=?").run(created.data.order_id);
  const issue = (body) => fetch(`${baseUrl}/api/admin/crm/orders/${created.data.order_id}/issue`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` }, body: JSON.stringify(body),
  });
  const { pickupBarcode } = await import("../utils/pickup-barcode.js");
  const { lookupClientCode } = await import("../utils/client-code-lookup.js");
  const code = pickupBarcode(db, customerId);
  ok(/^Q\d{12}$/.test(code) && lookupClientCode(code, db).order.id === created.data.order_id, "скан нашёл заказ клиента");
  ok(!(await issue({ payment_type: "cash", amount: 0, pickup_barcode: "000000000000" })).ok, "чужой код отклонён");
  const wrongAmount = await issue({ payment_type: "cash", amount: 15, payment_account_id: "acc_default" });
  ok(wrongAmount.status === 400, "положительная оплата нулевого заказа отклонена");
  const issued = await issue({ payment_type: "cash", amount: 0 });
  const issuedData = await issued.json();
  ok(issued.status === 200 && issuedData.order.status === "delivered" && issuedData.order.paid_amount === 0, "нулевой заказ выдан без скана");
  ok(issuedData.transaction === null && getBalanceMinor(customerId) === 0, "денежная операция и начисление не созданы");
  ok(!(await issue({ payment_type: "cash", amount: 0, pickup_barcode: code })).ok, "повторная выдача отклонена");
  const undo = await fetch(`${baseUrl}/api/admin/crm/orders/${created.data.order_id}/payment`, { method: "DELETE", headers: { Authorization: `Bearer ${adminToken}` } });
  ok(undo.ok && orderRow(created.data.order_id).cashback_redeemed_minor === 3000 && getBalanceMinor(customerId) === 0, "отмена выдачи сохраняет списание за заказом");
  ok((await issue({ payment_type: "cash", amount: 0, pickup_barcode: code })).ok, "после отмены заказ можно выдать снова");

  console.log("--- выручка delivered считается по final_amount ---");
  db.prepare("UPDATE orders SET status='delivered', paid_at=DATETIME('now'), completed_at=DATETIME('now') WHERE id=?")
    .run(created.data.order_id);
  const delivered = await fetch(`${baseUrl}/api/admin/crm/orders/delivered?period=all`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const deliveredData = await delivered.json();
  ok(Number(deliveredData.stats?.totalAmount || 0) === 0, "выручка delivered = 0, а не полная стоимость 30");

  console.log("--- отмена возвращает кэшбэк и обнуляет колонку ---");
  addCashbackMinor({ customerId, deltaMinor: 3000, reason: "manual_credit", note: "seed2" });
  const second = await createOrder(20);
  const secondId = second.data.order_id;
  ok(pickupBarcode(db, customerId) === code, "код клиента сохранился для следующего заказа");
  revertRedemptionForOrder(secondId);
  db.prepare("UPDATE orders SET status='cancelled', cancelled_at=DATETIME('now') WHERE id=?").run(secondId);
  ok(orderRow(secondId).cashback_redeemed_minor === 0, "после отмены cashback_redeemed_minor = 0");
  ok(getBalanceMinor(customerId) === 3000, "отмена вернула 20 BYN обратно (баланс 3000)");

  console.log("--- начисление при выдаче от final_amount ---");
  const balanceBefore = getBalanceMinor(customerId);
  const accrual = accrueForIssuedOrder({ orderId: created.data.order_id, customerId, finalAmountByn: 0, isWholesale: false, actor: "test" });
  ok(accrual === null, "accrual(final=0) = null (процент от нуля = 0)");
  ok(getBalanceMinor(customerId) === balanceBefore, "баланс не изменился начислением");

  console.log("--- ручное снятие кэшбэка через PATCH ---");
  const { data: createData } = await createOrder(30);
  const orderId = createData.order_id;
  const patchResponse = await fetch(`${baseUrl}/api/admin/crm/orders/${orderId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${adminToken}` },
    body: JSON.stringify({ cashback_redeemed_minor: 0 }),
  });
  ok(patchResponse.status === 200, "PATCH отменил кэшбэк успешно");
  ok(orderRow(orderId).cashback_redeemed_minor === 0, "база обнулилась");
  ok(getBalanceMinor(customerId) === 3000, "баланс вернулся");

  console.log(`\n=== cashback-order-redemption.test.js: ${passed} passed, 0 failed ===`);
} finally {
  server.close();
  try { db.close(); } catch { /* noop */ }
  try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* noop */ }
}
