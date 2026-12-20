/**
 * Хаб действий с клиентом (customer-hub) — HTTP API тесты.
 * Запуск: node server/tests/crm-customer-hub-routes.test.js
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "navalivay-customer-hub-"));
const tempDbPath = path.join(tempDir, "test.db");

process.env.DATABASE_FILE = tempDbPath;
process.env.BOT_TOKEN = "";
process.env.NODE_ENV = "test";

const { initDb, db } = await import("../db.js");
const { issueToken } = await import("../auth.js");
const { crmRouter } = await import("../routes/crm.js");

initDb();

const app = express();
app.use(express.json());
app.use(crmRouter);

const server = await new Promise((resolve) => {
  const instance = app.listen(0, () => resolve(instance));
});

const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;
const authToken = issueToken("crm-admin");

function authHeaders(extra = {}) {
  return {
    Authorization: `Bearer ${authToken}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function requestJson(url, options = {}) {
  const response = await fetch(`${baseUrl}${url}`, options);
  const data = await response.json().catch(() => null);
  return { response, data };
}

const results = { passed: 0, failed: 0 };
function ok(cond, msg) {
  if (cond) {
    results.passed += 1;
    console.log(`  OK: ${msg}`);
  } else {
    results.failed += 1;
    console.log(`  FAIL: ${msg}`);
  }
}

function insertCustomer({
  id,
  telegram_id,
  telegram_username,
  override = null,
  totalOrders = 0,
  notes = null,
}) {
  db.prepare(
    `INSERT OR REPLACE INTO customers (
      id, telegram_id, telegram_username, first_name, last_name, notes,
      first_visit_at, last_visit_at, total_orders, total_spent, wholesale_min_override
    ) VALUES (?, ?, ?, 'Хаб', 'Клиент', ?, DATETIME('now'), DATETIME('now'), ?, 0, ?)`,
  ).run(id, telegram_id, telegram_username, notes, totalOrders, override);
}

let orderSeq = 8100;
function insertOrder({ id, customer_id, status = "new" }) {
  orderSeq += 1;
  db.prepare(
    `INSERT OR REPLACE INTO orders (
      id, order_number, customer_id, status, archived, needs_manager_action,
      total_amount, final_amount, is_wholesale, wholesale_tier_label, wholesale_min_quantity,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, 0, 0, 10, 10, 1, 'Опт от 25 позиций', 25, DATETIME('now'), DATETIME('now'))`,
  ).run(id, orderSeq, customer_id, status);
}

async function cleanup() {
  await new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
  db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
}

async function main() {
  try {
    console.log("\n=== H-API1: без авторизации → 401 ===");
    {
      const missing = await requestJson("/api/admin/crm/customer-hub/some_user");
      ok(missing.response.status === 401, "GET без токена отклоняется");
    }

    console.log("\n=== H-API2: невалидный ввод → 404, неизвестный username → «призрак» ===");
    {
      const invalid = await requestJson("/api/admin/crm/customer-hub/ab", { headers: authHeaders() });
      ok(invalid.response.status === 404, "слишком короткий ввод → 404");
      const ghost = await requestJson("/api/admin/crm/customer-hub/ghost_user", { headers: authHeaders() });
      ok(ghost.response.status === 200, "неизвестный username → 200");
      ok(ghost.data?.ghost === true && ghost.data?.customer === null, "ghost: true, customer: null");
      ok(ghost.data?.username === "ghost_user", "username в ответе");
      ok(ghost.data?.authorization?.is_authorized === false, "призрак не авторизован");
      const noId = await requestJson("/api/admin/crm/customer-hub/5550001", { headers: authHeaders() });
      ok(noId.response.status === 404, "числовой ID без следов → 404");

      db.prepare(`INSERT INTO pending_customer_bans (telegram_username, reason, created_by) VALUES ('ghost_banned', 'заранее', 'manager')`).run();
      db.prepare(`INSERT INTO pending_customer_invite_bans (telegram_username, reason, banned_by) VALUES ('ghost_banned', 'не звать', 'manager')`).run();
      db.prepare(`INSERT INTO pending_staff_access_grants (telegram_username, granted_by) VALUES ('ghost_banned', 'manager')`).run();
      db.prepare(`INSERT INTO referral_disallowed_inviter_usernames (username, added_by) VALUES ('ghost_banned', 'manager')`).run();
      const banned = await requestJson("/api/admin/crm/customer-hub/@Ghost_Banned", { headers: authHeaders() });
      ok(banned.data?.block?.kind === "pending" && banned.data?.block?.reason === "заранее", "превентивный бан призрака");
      ok(banned.data?.pending_invite_ban?.reason === "не звать", "отложенный запрет приглашать");
      ok(Boolean(banned.data?.authorization?.staff_access?.pending_id), "отложенный доступ без пригласившего");
      ok(banned.data?.authorization?.is_reserved_inviter === true, "«Наш аккаунт» призрака");

      db.prepare(`INSERT INTO referral_auth_states (telegram_id, attempts_used, status, last_error_code) VALUES ('5550002', 2, 'pending', 'referral_username_invalid')`).run();
      const byId = await requestJson("/api/admin/crm/customer-hub/5550002", { headers: authHeaders() });
      ok(byId.response.status === 200 && byId.data?.ghost === true, "TG ID с состоянием авторизации → призрак");
      ok(byId.data?.authorization?.state?.attempts_used === 2, "попытки призрака 2/3");
    }

    insertCustomer({
      id: "cust-hub-1",
      telegram_id: "9011",
      telegram_username: "hub_customer",
      totalOrders: 7,
      notes: "Любит быструю доставку",
    });

    console.log("\n=== H-API3: карточка клиента без ограничений ===");
    {
      const found = await requestJson("/api/admin/crm/customer-hub/hub_customer", {
        headers: authHeaders(),
      });
      ok(found.response.status === 200, "GET находит клиента");
      const customer = found.data?.customer;
      ok(customer?.id === "cust-hub-1", "карточка клиента с id");
      ok(customer?.telegram_username === "hub_customer", "username в карточке");
      ok(customer?.telegram_id === "9011", "telegram_id в карточке");
      ok(customer?.total_orders === 7, "количество заказов в карточке");
      ok(customer?.notes === "Любит быструю доставку", "заметка клиента в карточке");
      ok(customer?.wholesale_min_override === null, "override пуст по умолчанию");

      ok(typeof found.data?.cashback?.balanceMinor === "number", "карточка содержит баланс кэшбэка");

      ok(found.data?.block === null, "блокировки нет");
      ok(found.data?.invite_ban === null, "запрета приглашать нет");
      ok(found.data?.inviter === null, "пригласившего нет");
      ok(found.data?.card_profile === null, "карточного профиля нет");
      ok(found.data?.active_wholesale_order === null, "активного оптового заказа нет");

      const tiers = found.data?.tiers || [];
      ok(tiers.length === 4, "в ответе 4 оптовых уровня");
      ok(tiers.find((tier) => tier.code === "25")?.min_order_quantity === 25, "уровень 25 несёт количество 25");

      const withAt = await requestJson("/api/admin/crm/customer-hub/@hub_customer", {
        headers: authHeaders(),
      });
      ok(withAt.response.status === 200 && withAt.data?.customer?.id === "cust-hub-1", "поиск с @ находит клиента");

      const upper = await requestJson("/api/admin/crm/customer-hub/HUB_CUSTOMER", {
        headers: authHeaders(),
      });
      ok(upper.response.status === 200 && upper.data?.customer?.id === "cust-hub-1", "поиск регистронезависимый");
    }

    console.log("\n=== H-API4: активная блокировка и превентивный бан ===");
    {
      db.prepare(`
        INSERT INTO customer_blocks (id, customer_id, block_type, reason, blocked_by, active)
        VALUES ('block-hub-1', 'cust-hub-1', 'delivery', 'Спам', 'manager', 1)
      `).run();
      const found = await requestJson("/api/admin/crm/customer-hub/hub_customer", {
        headers: authHeaders(),
      });
      ok(found.data?.block?.kind === "active", "активная блокировка помечена как active");
      ok(found.data?.block?.id === "block-hub-1", "id блокировки в ответе");
      ok(found.data?.block?.reason === "Спам", "причина блокировки в ответе");

      db.prepare(`UPDATE customer_blocks SET active = 0 WHERE id = 'block-hub-1'`).run();
      insertCustomer({ id: "cust-hub-2", telegram_id: "9012", telegram_username: "hub_pending" });
      db.prepare(`
        INSERT INTO pending_customer_bans (telegram_username, reason, created_by)
        VALUES ('hub_pending', 'Ждёт первого захода', 'manager')
      `).run();
      const pending = await requestJson("/api/admin/crm/customer-hub/hub_pending", {
        headers: authHeaders(),
      });
      ok(pending.data?.block?.kind === "pending", "превентивный бан помечен как pending");
      ok(pending.data?.block?.reason === "Ждёт первого захода", "причина превентивного бана в ответе");
    }

    console.log("\n=== H-API5: запрет приглашать и пригласивший ===");
    {
      db.prepare(`
        INSERT INTO customer_invite_bans (id, customer_id, reason, banned_by, active)
        VALUES ('ban-hub-1', 'cust-hub-1', 'Слив приглашений', 'manager', 1)
      `).run();

      insertCustomer({ id: "cust-hub-inviter", telegram_id: "9013", telegram_username: "hub_inviter" });
      db.prepare(`
        INSERT INTO customer_referrals (
          invitee_customer_id, inviter_customer_id, inviter_username_snapshot, submitted_username
        ) VALUES ('cust-hub-1', 'cust-hub-inviter', 'hub_inviter', 'hub_inviter')
      `).run();
      db.prepare(`
        INSERT INTO customer_invite_bans (id, customer_id, reason, banned_by, active)
        VALUES ('ban-hub-inviter', 'cust-hub-inviter', 'Спамит приглашениями', 'manager', 1)
      `).run();

      const found = await requestJson("/api/admin/crm/customer-hub/hub_customer", {
        headers: authHeaders(),
      });
      ok(found.data?.invite_ban?.id === "ban-hub-1", "запрет приглашать в ответе");
      ok(found.data?.invite_ban?.reason === 'Слив приглашений', "причина запрета в ответе");

      const inviter = found.data?.inviter;
      ok(inviter?.customer_id === "cust-hub-inviter", "пригласивший найден по referrals");
      ok(inviter?.username === "hub_inviter", "username пригласившего из актуального профиля");
      ok(inviter?.is_invite_banned === true, "флаг запрета пригласившего в ответе");
      ok(inviter?.invite_ban_id === "ban-hub-inviter", "id запрета пригласившего в ответе");
    }

    console.log("\n=== H-API6: карточный профиль оплаты ===");
    {
      db.prepare(`
        INSERT INTO card_payment_accounts (
          telegram_id, telegram_username, enabled, monthly_limit_minor, max_order_minor,
          cooldown_days, cooldown_started_at
        ) VALUES ('9011', 'hub_customer', 1, 50000, 9000, 7, DATETIME('now'))
      `).run();

      const found = await requestJson("/api/admin/crm/customer-hub/hub_customer", {
        headers: authHeaders(),
      });
      const profile = found.data?.card_profile;
      ok(Boolean(profile), "карточный профиль найден по username клиента");
      ok(profile?.source === "linked", "профиль привязан к telegram_id");
      ok(profile?.enabled === true, "оплата картой разрешена");
      ok(profile?.monthly_limit_minor === 50000, "месячный лимит в профиле");
      ok(profile?.max_order_minor === 9000, "лимит на заказ в профиле");

      db.prepare(`UPDATE card_payment_accounts SET enabled = 0 WHERE telegram_id = '9011'`).run();
      const disabled = await requestJson("/api/admin/crm/customer-hub/hub_customer", {
        headers: authHeaders(),
      });
      ok(disabled.data?.card_profile?.enabled === false, "оплата картой запрещена после выключения");
    }

    console.log("\n=== H-API8: авторизация, TG ID и последние заказы ===");
    {
      insertCustomer({ id: "cust-hub-auth", telegram_id: "9020", telegram_username: "hub_auth" });
      db.prepare(`UPDATE customers SET access_authorized_at = DATETIME('now'), access_authorization_source = 'staff', access_authorized_by = 'manager' WHERE id = 'cust-hub-auth'`).run();
      db.prepare(`INSERT INTO referral_auth_states (telegram_id, customer_id, attempts_used, status) VALUES ('9020', 'cust-hub-auth', 1, 'authorized')`).run();
      db.prepare(`INSERT OR IGNORE INTO referral_disallowed_inviter_usernames (username) VALUES ('hub_auth')`).run();
      const byTg = await requestJson("/api/admin/crm/customer-hub/9020", { headers: authHeaders() });
      ok(byTg.data?.customer?.id === "cust-hub-auth", "поиск по Telegram ID");
      const auth = byTg.data?.authorization;
      ok(auth?.is_authorized === true && auth?.source === "staff", "доступ staff");
      ok(auth?.authorized_by === "manager", "кто выдал доступ");
      ok(auth?.staff_access?.active === true && auth?.staff_access?.permanent === false, "доступ не постоянный");
      ok(auth?.is_reserved_inviter === true, "наш аккаунт");
      ok(auth?.state?.max_attempts === 15 && auth?.state?.attempts_used === 1, "попытки 1/15");

      insertOrder({ id: "ord-hub-auth-1", customer_id: "cust-hub-auth", status: "delivered" });
      for (let i = 0; i < 6; i += 1) insertOrder({ id: `ord-hub-auth-r${i}`, customer_id: "cust-hub-auth" });
      const withOrders = await requestJson("/api/admin/crm/customer-hub/hub_auth", { headers: authHeaders() });
      ok(withOrders.data?.authorization?.staff_access?.permanent === true, "выданный заказ делает доступ постоянным");
      ok(withOrders.data?.recent_orders?.length === 5, "последних заказов 5");
      insertOrder({ id: "ord-hub-auth-2", customer_id: "cust-hub-auth", status: "delivered" });
      insertOrder({ id: "ord-hub-auth-c", customer_id: "cust-hub-auth", status: "cancelled" });
      db.prepare(`UPDATE orders SET final_amount = 30 WHERE id = 'ord-hub-auth-2'`).run();
      db.prepare(`INSERT INTO order_items (id, order_id, product_title, quantity, price_per_unit, total_price) VALUES ('oi-hub-1', 'ord-hub-auth-1', 'Жидкость А', 2, 5, 10), ('oi-hub-2', 'ord-hub-auth-2', 'Жидкость Б', 3, 10, 30)`).run();
      insertCustomer({ id: "cust-hub-invitee-a", telegram_id: "9031", telegram_username: "hub_invitee_a" });
      insertCustomer({ id: "cust-hub-invitee-b", telegram_id: "9032", telegram_username: "hub_invitee_b" });
      db.prepare(`INSERT INTO customer_referrals (invitee_customer_id, inviter_customer_id, inviter_username_snapshot, submitted_username) VALUES ('cust-hub-invitee-a', 'cust-hub-auth', 'hub_auth', 'hub_auth'), ('cust-hub-invitee-b', 'cust-hub-auth', 'hub_auth', 'hub_auth')`).run();
      insertOrder({ id: "ord-hub-invitee-a", customer_id: "cust-hub-invitee-a", status: "delivered" });
      const withStats = await requestJson("/api/admin/crm/customer-hub/hub_auth", { headers: authHeaders() });
      const stats = withStats.data?.stats;
      ok(stats?.orders_delivered === 2 && stats?.orders_cancelled === 1, "статистика: выдано 2, отменён 1");
      ok(stats?.orders_total === 9 && stats?.orders_active === 6, "статистика: всего 9, в работе 6");
      const history = await requestJson("/api/admin/crm/customer-hub/cust-hub-auth/orders", { headers: authHeaders() });
      ok(history.response.status === 200 && history.data?.orders?.length === 9, "вся история: 9 заказов");
      ok(history.data?.orders?.every((o) => typeof o.order_number === "number" && typeof o.amount === "number"), "вся история: поля строк");
      const historyNoAuth = await requestJson("/api/admin/crm/customer-hub/cust-hub-auth/orders");
      ok(historyNoAuth.response.status === 401, "вся история без авторизации → 401");
      const historyMissing = await requestJson("/api/admin/crm/customer-hub/no-such-customer/orders", { headers: authHeaders() });
      ok(historyMissing.response.status === 404, "вся история: неизвестный клиент → 404");
      const invitee = await requestJson("/api/admin/crm/customer-hub/hub_invitee_a", { headers: authHeaders() });
      ok(invitee.data?.inviter?.username === "hub_auth" && typeof invitee.data?.inviter?.invited_at === "string", "пригласивший с датой приглашения");
      ok(stats?.total_spent === 40 && stats?.average_check === 20, "статистика: сумма 40, средний чек 20");
      ok(stats?.invited_total === 2 && stats?.invited_with_orders === 1, "статистика: пригласил 2, с заказом 1");
      ok(stats?.favorite_product?.title === "Жидкость Б" && stats?.favorite_product?.quantity === 3, "статистика: любимый товар");
      ok(typeof stats?.first_order_at === "string", "статистика: первый заказ");
      ok(typeof withOrders.data?.last_order_at === "string", "last_order_at заполнен");

      db.prepare(`INSERT INTO customer_blocks (id, customer_id, block_type, reason, blocked_by, active) VALUES ('block-hub-af', 'cust-hub-auth', 'authorization_failed', 'Авторизация не пройдена', 'system', 1)`).run();
      const blocked = await requestJson("/api/admin/crm/customer-hub/hub_auth", { headers: authHeaders() });
      ok(blocked.data?.block?.block_type === "authorization_failed", "тип блокировки в ответе");
    }

    console.log("\n=== H-API7: активный оптовый заказ в ответе ===");
    {
      insertOrder({ id: "order-hub-1", customer_id: "cust-hub-1" });
      const found = await requestJson("/api/admin/crm/customer-hub/hub_customer", {
        headers: authHeaders(),
      });
      const active = found.data?.active_wholesale_order;
      ok(Boolean(active), "активный оптовый заказ возвращается");
      ok(active?.wholesale_min_quantity === 25, "снапшот минимума заказа в ответе");
      ok(typeof active?.order_number === "number", "номер заказа в ответе");
    }

    console.log(
      `\nИтог: ${results.passed} OK, ${results.failed} FAIL\n`,
    );
    if (results.failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await cleanup();
  }
}

await main();
