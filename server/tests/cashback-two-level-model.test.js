import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cashback-2lvl-test-"));
process.env.DATABASE_FILE = path.join(dir, "test.db");
process.env.NODE_ENV = "test";
process.env.BOT_TOKEN = "";

const { db, initDb } = await import("../db.js");
const { issueToken } = await import("../auth.js");
const { crmRouter } = await import("../routes/crm.js");
const {
  getCashbackSettings,
  setCashbackSettings,
  getLifetimeSpentMinor,
  resolveLevel,
  resolveOrderTierRate,
  getRateForOrder,
  accrueForIssuedOrder,
  getCustomerCashbackSummary,
  getBalanceMinor,
  renderLevel2UpgradeMessage,
  notifyCustomerLevel2Upgrade,
  renderManualAdjustMessage,
  notifyCustomerManualCashbackAdjust,
} = await import("../utils/cashback-service.js");

initDb();

const app = express();
app.use(express.json());
app.use(crmRouter);
const server = await new Promise((resolve) => {
  const instance = app.listen(0, () => resolve(instance));
});
const base = `http://127.0.0.1:${server.address().port}/api/admin/crm`;
const headers = { Authorization: `Bearer ${issueToken("test-admin")}`, "Content-Type": "application/json" };

async function call(url, options = {}) {
  const response = await fetch(url, options);
  return { status: response.status, data: await response.json() };
}

function insertOrder({ id, customerId, finalAmount, status = "delivered", paidAt = "2025-05-01 12:00:00", isWholesale = 0 }) {
  db.prepare(
    `INSERT INTO orders (id, order_number, customer_id, total_amount, discount_amount, final_amount, status, paid_at, is_wholesale, created_at)
     VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, DATETIME('now'))`,
  ).run(id, `ORD-${id}`, customerId, finalAmount, finalAmount, status, paidAt, isWholesale);
}

try {
  // 1. Дефолтные настройки: 2 уровня и 3 ступени от суммы заказа
  const initialSettings = getCashbackSettings();
  assert.equal(initialSettings.levels.length, 2);
  assert.deepEqual(initialSettings.levels, [
    { level: 1, min_byn: 0, rate: 3 },
    { level: 2, min_byn: 500, rate: 5 },
  ]);
  assert.deepEqual(initialSettings.order_tiers, [
    { min_order_byn: 0, rate: 5 },
    { min_order_byn: 100, rate: 7 },
    { min_order_byn: 250, rate: 10 },
  ]);

  // 2. Клиент с прошлым годом и оптом: учитываются только розничные заказы за всё время
  db.prepare("INSERT INTO customers (id, telegram_username) VALUES ('c1', 'c1_user')").run();
  insertOrder({ id: "ord_old_retail", customerId: "c1", finalAmount: 450, paidAt: "2024-02-10 10:00:00", isWholesale: 0 });
  insertOrder({ id: "ord_wholesale", customerId: "c1", finalAmount: 2000, paidAt: "2026-01-10 10:00:00", isWholesale: 1 });
  assert.equal(getLifetimeSpentMinor("c1"), 45000);
  assert.equal(resolveLevel(getLifetimeSpentMinor("c1"), null), 1);

  // 3. Пороговый заказ (450 + 100 = 550 BYN): сам пороговый заказ начисляется по 1-му уровню (3%),
  // а со следующего заказа клиент уже на 2-м уровне навсегда.
  insertOrder({ id: "ord_cross", customerId: "c1", finalAmount: 100, paidAt: "2026-02-10 10:00:00", isWholesale: 0 });
  const crossAccrual = accrueForIssuedOrder({
    orderId: "ord_cross",
    customerId: "c1",
    finalAmountByn: 100,
    isWholesale: false,
    actor: "test",
  });
  assert.deepEqual(crossAccrual, { accrualMinor: 300, rate: 3, level: 1, crossedToLevel2: true });
  assert.equal(getBalanceMinor("c1"), 300);

  // 3b. Проверяем рендер сообщения с премиум-смайлами и динамическими ступенями
  db.prepare("UPDATE customers SET telegram_id = '99112233' WHERE id = 'c1'").run();
  setCashbackSettings({
    level2_tier_prefix: '<tg-emoji emoji-id="5368324170671202286">🪙</tg-emoji>',
    level2_notify_message: 'Поздравляю! {level2_rate}%\n{order_tiers}',
  });
  const renderedMsg = renderLevel2UpgradeMessage();
  assert.ok(renderedMsg.includes('<tg-emoji emoji-id="5368324170671202286">🪙</tg-emoji> До 100 BYN — <b>5%</b>'));
  assert.ok(renderedMsg.includes('От 100 до 249 BYN — <b>7%</b>'));
  assert.ok(renderedMsg.includes('От 250 BYN — <b>10%</b>'));

  const sentMessages = [];
  const notifyRes1 = await notifyCustomerLevel2Upgrade({
    customerId: "c1",
    orderId: "ord_cross",
    sender: async (opts) => {
      sentMessages.push(opts);
      return { ok: true, telegram_message_id: 777 };
    },
  });
  assert.equal(notifyRes1.sent, true);
  assert.equal(sentMessages.length, 1);
  assert.equal(sentMessages[0].parseMode, "html");
  // Повторная отправка не должна слать дубль
  const notifyRes2 = await notifyCustomerLevel2Upgrade({
    customerId: "c1",
    orderId: "ord_cross",
    sender: async () => ({ ok: true }),
  });
  assert.equal(notifyRes2.sent, false);
  assert.equal(notifyRes2.reason, "already_notified");

  // Теперь накоплено 550 BYN → summary уже на 2-м уровне
  const summaryAfterCross = getCustomerCashbackSummary("c1");
  assert.equal(summaryAfterCross.level, 2);
  assert.equal(summaryAfterCross.lifetimeSpentMinor, 55000);
  assert.equal(summaryAfterCross.rate, 5);
  assert.equal(summaryAfterCross.maxRate, 10);
  assert.equal(summaryAfterCross.nextLevelAt, null);

  // 4. Ступени от суммы заказа на 2-м уровне (<100 → 5%, 100-249 → 7%, >=250 → 10%)
  assert.equal(resolveOrderTierRate(9999), 5);
  assert.equal(resolveOrderTierRate(10000), 7);
  assert.equal(resolveOrderTierRate(24999), 7);
  assert.equal(resolveOrderTierRate(25000), 10);
  assert.equal(getRateForOrder({ level: 2, orderAmountMinor: 12000, wholesale: false }), 7);
  assert.equal(getRateForOrder({ level: 2, orderAmountMinor: 30000, wholesale: true }), 1);

  insertOrder({ id: "ord_lvl2_mid", customerId: "c1", finalAmount: 150, paidAt: "2026-03-10 10:00:00", isWholesale: 0 });
  const midAccrual = accrueForIssuedOrder({
    orderId: "ord_lvl2_mid",
    customerId: "c1",
    finalAmountByn: 150,
    isWholesale: false,
    actor: "test",
  });
  assert.deepEqual(midAccrual, { accrualMinor: 1050, rate: 7, level: 2, crossedToLevel2: false });

  insertOrder({ id: "ord_lvl2_high", customerId: "c1", finalAmount: 250, paidAt: "2026-03-11 10:00:00", isWholesale: 0 });
  const highAccrual = accrueForIssuedOrder({
    orderId: "ord_lvl2_high",
    customerId: "c1",
    finalAmountByn: 250,
    isWholesale: false,
    actor: "test",
  });
  assert.deepEqual(highAccrual, { accrualMinor: 2500, rate: 10, level: 2, crossedToLevel2: false });

  // 5. API настроек CRM: валидация и сохранение гибких ступеней
  const badLevels = await call(`${base}/cashback/settings`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ levels: [{ level: 1, min_byn: 0, rate: 3 }] }),
  });
  assert.equal(badLevels.status, 400);

  const dupTiers = await call(`${base}/cashback/settings`, {
    method: "PUT",
    headers,
    body: JSON.stringify({
      order_tiers: [
        { min_order_byn: 0, rate: 5 },
        { min_order_byn: 100, rate: 7 },
        { min_order_byn: 100, rate: 9 },
      ],
    }),
  });
  assert.equal(dupTiers.status, 400);

  const updated = await call(`${base}/cashback/settings`, {
    method: "PUT",
    headers,
    body: JSON.stringify({
      levels: [
        { level: 1, min_byn: 0, rate: 4 },
        { level: 2, min_byn: 600, rate: 6 },
      ],
      order_tiers: [
        { min_order_byn: 0, rate: 6 },
        { min_order_byn: 120, rate: 8 },
        { min_order_byn: 300, rate: 12 },
        { min_order_byn: 500, rate: 15 },
      ],
    }),
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.levels[1].min_byn, 600);
  assert.equal(updated.data.order_tiers.length, 4);
  assert.equal(getRateForOrder({ level: 2, orderAmountMinor: 50000 }), 15);

  // 6. API ручного уровня клиента: 1, 2, auto (3 запрещён)
  const lvl3Res = await call(`${base}/customers/c1/cashback/level`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ level: 3 }),
  });
  assert.equal(lvl3Res.status, 400);

  const lvl1Res = await call(`${base}/customers/c1/cashback/level`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ level: 1 }),
  });
  assert.equal(lvl1Res.status, 200);
  assert.equal(lvl1Res.data.summary.level, 1);
  assert.equal(lvl1Res.data.summary.rate, 4);

  const autoRes = await call(`${base}/customers/c1/cashback/level`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ level: "auto" }),
  });
  assert.equal(autoRes.status, 200);
  // 550 + 150 + 250 = 950 BYN >= 600 BYN → уровень 2
  assert.equal(autoRes.data.summary.level, 2);
  assert.equal(autoRes.data.summary.maxRate, 15);

  // 7. Настраиваемое уведомление при ручном начислении / списании кэшбэка
  const manualSettingsRes = await call(`${base}/cashback/settings`, {
    method: "PUT",
    headers,
    body: JSON.stringify({
      manual_notify_enabled: true,
      manual_credit_notify_message: "Менеджер {action} вам <b>{amount} BYN</b> ({note}). Баланс: <b>{cashback_balance} BYN</b>",
      manual_debit_notify_message: "Менеджер {action} у вас <b>{amount} BYN</b>. Остаток: <b>{cashback_balance} BYN</b>",
    }),
  });
  assert.equal(manualSettingsRes.status, 200);
  assert.equal(manualSettingsRes.data.manual_notify_enabled, true);

  const manualSent = [];
  const fakeManualSender = async (payload) => {
    manualSent.push(payload);
    return { ok: true, telegram_message_id: 900 + manualSent.length };
  };

  const creditNotify = await notifyCustomerManualCashbackAdjust({
    customerId: "c1",
    deltaMinor: 300,
    balanceAfterMinor: 1250,
    note: "Бонус <тест>",
    sender: fakeManualSender,
  });
  assert.equal(creditNotify.sent, true);
  assert.equal(manualSent.length, 1);
  assert.equal(manualSent[0].parseMode, "html");
  assert.equal(
    manualSent[0].text,
    "Менеджер начислил вам <b>3 BYN</b> (Бонус &lt;тест&gt;). Баланс: <b>12.50 BYN</b>",
  );

  const debitNotify = await notifyCustomerManualCashbackAdjust({
    customerId: "c1",
    deltaMinor: -250,
    balanceAfterMinor: 1000,
    sender: fakeManualSender,
  });
  assert.equal(debitNotify.sent, true);
  assert.equal(manualSent.length, 2);
  assert.equal(
    manualSent[1].text,
    "Менеджер списал у вас <b>2.50 BYN</b>. Остаток: <b>10 BYN</b>",
  );

  // Отключенная отправка не шлёт уведомление
  setCashbackSettings({ manual_notify_enabled: false });
  const disabledNotify = await notifyCustomerManualCashbackAdjust({
    customerId: "c1",
    deltaMinor: 100,
    balanceAfterMinor: 1100,
    sender: fakeManualSender,
  });
  assert.deepEqual(disabledNotify, { sent: false, reason: "disabled" });
  assert.equal(manualSent.length, 2);

  // Проверка рендера с {customer_name}
  assert.equal(
    renderManualAdjustMessage({
      deltaMinor: 500,
      balanceAfterMinor: 1500,
      customerName: "Павел",
      settings: { manual_credit_notify_message: "{customer_name}, +{amount} BYN -> {cashback_balance} BYN" },
    }),
    "Павел, +5 BYN -> 15 BYN",
  );

  // Сброс обратно на дефолт для чистоты
  setCashbackSettings({
    levels: [
      { level: 1, min_byn: 0, rate: 3 },
      { level: 2, min_byn: 500, rate: 5 },
    ],
    order_tiers: [
      { min_order_byn: 0, rate: 5 },
      { min_order_byn: 100, rate: 7 },
      { min_order_byn: 250, rate: 10 },
    ],
  });

  console.log("cashback-two-level-model.test.js: ok");
} finally {
  await new Promise((resolve) => server.close(resolve));
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
