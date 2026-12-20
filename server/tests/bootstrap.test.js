import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tmpDb = path.resolve(__dirname, `.tmp-bootstrap-${Date.now()}.db`);
const TEST_BOT_TOKEN = 'bootstrap_test_bot_token_12345';

process.env.DATABASE_FILE = tmpDb;
process.env.NODE_ENV = 'development';
process.env.ALLOW_INSECURE_TELEGRAM_AUTH = '1';
process.env.BOT_TOKEN = TEST_BOT_TOKEN;

const { db, initDb } = await import('../db.js');
initDb();
const { publicRouter } = await import('../routes/public.js');
const referral = await import('../utils/referral-authorization.js');
const blocks = await import('../utils/customer-blocks.js');

function signInitData(user) {
  const params = new URLSearchParams();
  params.set('auth_date', String(Math.floor(Date.now() / 1000)));
  params.set('query_id', 'AAHdF6IQAAAAAN0XohDhrOrc');
  params.set('user', JSON.stringify(user));
  const checkString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(TEST_BOT_TOKEN).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(checkString).digest('hex');
  params.set('hash', hash);
  return params.toString();
}

const app = express();
app.use(express.json());
app.use(publicRouter);

const server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

async function getBootstrap({ initData = '', query = '' } = {}) {
  const headers = {};
  if (initData) headers['x-telegram-init-data'] = initData;
  const res = await fetch(`${baseUrl}/api/bootstrap${query}`, { headers });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

try {
  // 1. 401 without initData
  {
    const res = await getBootstrap();
    assert.equal(res.status, 401, 'must reject unauthenticated bootstrap with 401');
  }

  // Seed authorized customer with active order and favorite
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO customers (
      id, telegram_id, telegram_username, first_name, first_visit_at,
      total_orders, total_spent, access_authorized_at, access_authorization_source, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 1, 50, ?, 'legacy', ?, ?)
  `).run('cust_ok', '500001', 'ok_client', 'Ира', now, now, now, now);

  db.prepare(`
    INSERT INTO products (id, categoryId, title, priceRub, description, createdAt)
    VALUES ('prod_1', (SELECT id FROM categories LIMIT 1), 'Тест Товар', 25, '', ?)
  `).run(now);

  db.prepare(`
    INSERT INTO customer_favorites (id, customer_id, product_id, created_at)
    VALUES ('fav_1', 'cust_ok', 'prod_1', ?)
  `).run(now);

  db.prepare(`
    INSERT INTO orders (
      id, order_number, customer_id, status, delivery_type,
      total_amount, final_amount, created_at, updated_at
    ) VALUES ('ord_active_1', 77, 'cust_ok', 'new', 'pickup', 25, 25, ?, ?)
  `).run(now, now);

  // 2. Happy path: single round returns access, username, profile, settings, catalogRevision, activeOrder, favorites
  {
    const initData = signInitData({ id: 500001, username: 'ok_client', first_name: 'Ира' });
    const res = await getBootstrap({ initData });
    assert.equal(res.status, 200);
    assert.equal(res.data.access.blocked, false);
    assert.equal(res.data.username.status, 'confirmed');
    assert.equal(res.data.username.hasUsername, true);
    assert.equal(res.data.username.username, 'ok_client');
    assert.equal(res.data.profile.found, true);
    assert.equal(res.data.profile.id, 'cust_ok');
    assert.equal(typeof res.data.settings.telegram_bot_username, 'string');
    assert.equal(typeof res.data.catalogRevision, 'string');
    assert.ok(res.data.catalogRevision.length > 0);
    assert.equal(res.data.activeOrder?.id, 'ord_active_1');
    assert.equal(res.data.favorites.length, 1);
    assert.equal(res.data.favorites[0].productId, 'prod_1');
  }

  // 3. Blocked customer -> 403 customer_blocked (no private payload leaked)
  {
    db.prepare(`
      INSERT INTO customers (id, telegram_id, telegram_username, first_name, created_at, updated_at)
      VALUES ('cust_blocked', '500002', 'blocked_user', 'Бан', ?, ?)
    `).run(now, now);
    blocks.createBlock({
      customer_id: 'cust_blocked',
      reason: 'Тестовая блокировка',
      blocked_by: 'test',
    });
    const initData = signInitData({ id: 500002, username: 'blocked_user', first_name: 'Бан' });
    const res = await getBootstrap({ initData });
    assert.equal(res.status, 403);
    assert.equal(res.data.error, 'customer_blocked');
  }

  // 4. Referral required -> gated response without profile/activeOrder/favorites
  {
    referral.setReferralAuthorizationEnabled(true);
    db.prepare(`
      INSERT INTO customers (id, telegram_id, telegram_username, first_name, created_at, updated_at)
      VALUES ('cust_new', '500003', 'new_unauth', 'Новый', ?, ?)
    `).run(now, now);
    const initData = signInitData({ id: 500003, username: 'new_unauth', first_name: 'Новый' });
    const res = await getBootstrap({ initData });
    assert.equal(res.status, 200);
    assert.equal(res.data.access.enabled, true);
    assert.equal(res.data.access.required, true);
    assert.equal(res.data.profile, null, 'must not leak profile when referral is required');
    assert.equal(res.data.activeOrder, null);
    assert.deepEqual(res.data.favorites, []);
  }

  // 5. Invalid referral link start_param -> referral_link_status = invalid_link, gated
  {
    const initData = signInitData({ id: 500003, username: 'new_unauth', first_name: 'Новый' });
    const res = await getBootstrap({ initData, query: '?start_param=ref_nonexistent_token' });
    assert.equal(res.status, 200);
    assert.equal(res.data.access.referral_link_status, 'invalid_link');
    assert.equal(res.data.profile, null);
  }

  console.log('[bootstrap.test] ALL OK');
} finally {
  server.close();
  for (const suffix of ['', '-shm', '-wal']) {
    try { fs.unlinkSync(tmpDb + suffix); } catch {}
  }
}
