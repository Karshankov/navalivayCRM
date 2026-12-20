import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pickup-postpone-'));
process.env.DATABASE_FILE = path.join(tmpDir, 'test.db');
process.env.APP_ENV = 'local';

const { db, initDb } = await import('../db.js');
const {
  formatMinskDateKey,
  getPickupScheduleSettings,
  runPickupAutoCancelTick,
  runPickupReminderTick,
  savePickupScheduleSettings,
  shiftMinskDateKey,
} = await import('../utils/pickup-schedule-worker.js');
const { assignLowestAvailablePickupCell, getActivePickupCellAssignment } = await import('../utils/pickup-cells.js');

initDb();

test('pickup postpone workflow: reminder skips postponed, auto-cancel cancels only yesterday->today pickup orders', async () => {
  // Seed defaults check
  const defaults = getPickupScheduleSettings();
  assert.equal(defaults.reminder_time, '20:45');
  assert.equal(defaults.auto_cancel_time, '21:00');

  // Configurable time validation & persistence
  assert.throws(() => savePickupScheduleSettings({ reminder_time: '25:00', auto_cancel_time: '21:00' }));
  const saved = savePickupScheduleSettings({ reminder_time: '20:30', auto_cancel_time: '21:15' });
  assert.equal(saved.reminder_time, '20:30');
  assert.equal(saved.auto_cancel_time, '21:15');

  // Seed 3 templates created by migration
  const events = db
    .prepare(
      `SELECT event FROM bot_status_templates
        WHERE event IN ('pickup_reminder_2045', 'pickup_postponed_tomorrow', 'pickup_postponed_cancelled')`,
    )
    .all()
    .map((r) => r.event)
    .sort();
  assert.deepEqual(events, [
    'pickup_postponed_cancelled',
    'pickup_postponed_tomorrow',
    'pickup_reminder_2045',
  ]);

  // Helper records
  const nowDay1 = new Date('2026-12-19T17:35:00.000Z'); // 20:35 Europe/Minsk (inside [20:30, 21:15))
  const day1Key = formatMinskDateKey(nowDay1);
  const day2Key = shiftMinskDateKey(nowDay1, 1);
  const nowDay1Cancel = new Date('2026-12-19T18:20:00.000Z'); // 21:20 Europe/Minsk
  const nowDay2Cancel = new Date('2026-12-20T18:20:00.000Z'); // 21:20 Europe/Minsk next day

  const existingGroup = db.prepare('SELECT id, categoryId FROM category_groups LIMIT 1').get();
  db.prepare(
    `INSERT INTO products (id, categoryId, groupId, title, priceRub, stock, createdAt) VALUES ('prod_test', ?, ?, 'Жижа', 15, 10, ?)`,
  ).run(existingGroup.categoryId, existingGroup.id, new Date().toISOString());
  db.prepare(
    `INSERT OR IGNORE INTO customers (id, telegram_id, first_name) VALUES ('cust_1', '1001', 'Иван')`,
  ).run();

  const insertOrder = db.prepare(
    `INSERT INTO orders (
       id, order_number, customer_id, status, delivery_type, total_amount, final_amount,
       stock_deducted, postponed_from_date, postponed_for_date
     ) VALUES (?, ?, 'cust_1', 'in_progress', ?, 15, 15, 1, ?, ?)`,
  );
  const insertItem = db.prepare(
    `INSERT INTO order_items (id, order_id, product_id, product_title, quantity, price_per_unit, cost_per_unit, total_price, total_cost)
     VALUES (?, ?, 'prod_test', 'Жижа', 2, 15, 5, 30, 10)`,
  );

  // 1) Normal assembled pickup order (not postponed) -> MUST receive 20:45 reminder
  insertOrder.run('ord_normal', 101, 'pickup', null, null);
  insertItem.run('oi_normal', 'ord_normal');
  assignLowestAvailablePickupCell('ord_normal');

  // 2) Pickup order postponed TODAY -> TOMORROW -> MUST skip 20:45 reminder AND skip day1 21:15 cancel
  insertOrder.run('ord_postponed_today', 102, 'pickup', day1Key, day2Key);
  insertItem.run('oi_postponed', 'ord_postponed_today');
  assignLowestAvailablePickupCell('ord_postponed_today');

  // 3) Delivery order (not postponed) -> MUST be ignored by both reminder and auto-cancel
  insertOrder.run('ord_delivery', 103, 'delivery', null, null);

  // --- Day 1 20:35 Minsk: reminder tick ---
  const remindedIds = [];
  const res1 = await runPickupReminderTick({
    now: nowDay1,
    sendFn: async ({ orderId }) => {
      remindedIds.push(orderId);
      return { sent: true };
    },
  });
  assert.equal(res1.processed, 1);
  assert.deepEqual(remindedIds, ['ord_normal']);

  // Idempotency: second tick same day sends nothing
  const res1Repeat = await runPickupReminderTick({
    now: nowDay1,
    sendFn: async ({ orderId }) => {
      remindedIds.push(orderId);
      return { sent: true };
    },
  });
  assert.equal(res1Repeat.processed, 0);

  // --- Day 1 21:20 Minsk: auto-cancel MUST NOT cancel ord_postponed_today ---
  const cancelledDay1 = [];
  const cancelRes1 = await runPickupAutoCancelTick({
    now: nowDay1Cancel,
    sendFn: async ({ orderId }) => {
      cancelledDay1.push(orderId);
      return { sent: true };
    },
  });
  assert.equal(cancelRes1.processed, 0);
  assert.deepEqual(cancelledDay1, []);

  // --- Day 2 21:20 Minsk: auto-cancel MUST cancel ord_postponed_today ONLY ---
  const stockBefore = db.prepare('SELECT stock FROM products WHERE id = ?').get('prod_test').stock;
  const cancelledDay2 = [];
  const cancelRes2 = await runPickupAutoCancelTick({
    now: nowDay2Cancel,
    sendFn: async ({ orderId }) => {
      cancelledDay2.push(orderId);
      return { sent: true };
    },
  });
  assert.equal(cancelRes2.processed, 1);
  assert.deepEqual(cancelledDay2, ['ord_postponed_today']);

  const ordAfter = db.prepare('SELECT status, stock_deducted, cancellation_reason FROM orders WHERE id = ?').get('ord_postponed_today');
  assert.equal(ordAfter.status, 'cancelled');
  assert.equal(ordAfter.stock_deducted, 0);
  assert.equal(ordAfter.cancellation_reason, 'auto_postponed_expired');

  // Stock restored by +2
  const stockAfter = db.prepare('SELECT stock FROM products WHERE id = ?').get('prod_test').stock;
  assert.equal(stockAfter, stockBefore + 2);

  // Pickup cell released
  assert.equal(getActivePickupCellAssignment('ord_postponed_today'), null);

  // Normal & delivery orders remain untouched
  assert.equal(db.prepare('SELECT status FROM orders WHERE id = ?').get('ord_normal').status, 'in_progress');
  assert.equal(db.prepare('SELECT status FROM orders WHERE id = ?').get('ord_delivery').status, 'in_progress');

  // Cleanup tmp dir
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
