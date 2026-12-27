import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'card-global-rules-'));
process.env.DATABASE_FILE = path.join(tmpDir, 'test.db');

const { db, initDb } = await import('../db.js');
initDb();

const {
  DEFAULT_CARD_MAX_ORDER_MINOR,
  DEFAULT_CARD_COOLDOWN_HOURS,
  getCardGlobalSettings,
  setCardGlobalSettings,
  getCardCustomerSnapshot,
  getCardLimitSnapshot,
  addManualCardOperation,
  adjustCardDailyLimit,
  setCardMonthlyLimit,
  setCardAccount,
  checkCardOrder,
  reserveCheckedCardOrder,
  issueCardOrder,
  clearCardAccountCooldown,
} = await import('../utils/card-payment-service.js');
const { cardBusinessMonthKey } = await import('../utils/card-payment-limits.js');

const now = new Date('2026-12-19T10:00:00.000Z');
setCardMonthlyLimit(cardBusinessMonthKey(now), 500000); // 5000 BYN monthly

function insertOrderRow(id, customerId) {
  db.prepare(`
    INSERT INTO orders (
      id, order_number, customer_id, status, delivery_type,
      total_amount, discount_amount, discount_percent, final_amount, profit
    ) VALUES (?, ?, ?, 'new', 'pickup', 100, 0, 0, 100, 10)
  `).run(id, `T-${id}`, customerId);
}

test('global defaults: 110 BYN max order, 6h cooldown, allowed for everyone', () => {
  const settings = getCardGlobalSettings();
  assert.equal(settings.max_order_minor, DEFAULT_CARD_MAX_ORDER_MINOR);
  assert.equal(settings.max_order_minor, 11000);
  assert.equal(settings.cooldown_hours, DEFAULT_CARD_COOLDOWN_HOURS);
  assert.equal(settings.cooldown_hours, 6);

  const snap = getCardCustomerSnapshot('900001', 'brand_new_user', now);
  assert.equal(snap.enabled, true);
  assert.equal(snap.card_available, true);
  assert.equal(snap.max_order_minor, 11000);
  assert.equal(snap.cooldown_hours, 6);
  assert.equal(snap.cooldown_until, null);
  assert.equal(snap.has_active_card_order, false);
});

test('global per-order limit enforced and configurable', () => {
  const over = checkCardOrder({
    orderId: 'ord_over',
    telegramId: '900002',
    telegramUsername: 'u2',
    amountMinor: 11100,
    referenceDate: now,
  });
  assert.equal(over.ok, false);
  assert.equal(over.reason, 'personal_limit_exceeded');
  assert.equal(over.personalLimitMinor, 11000);

  setCardGlobalSettings({ maxOrderMinor: 15000 });
  const allowed = checkCardOrder({
    orderId: 'ord_over',
    telegramId: '900002',
    telegramUsername: 'u2',
    amountMinor: 15000,
    referenceDate: now,
  });
  assert.equal(allowed.ok, true);
  setCardGlobalSettings({ maxOrderMinor: 11000 });
});

test('active unissued card order blocks second card order, allows editing same order', () => {
  db.prepare(`INSERT INTO customers (id, telegram_id, telegram_username) VALUES ('c_903', '900003', 'u3')`).run();
  insertOrderRow('ord_903_1', 'c_903');

  const first = checkCardOrder({
    orderId: 'ord_903_1',
    telegramId: '900003',
    telegramUsername: 'u3',
    amountMinor: 5000,
    referenceDate: now,
  });
  assert.equal(first.ok, true);
  reserveCheckedCardOrder(first);

  const snap = getCardCustomerSnapshot('900003', 'u3', now);
  assert.equal(snap.has_active_card_order, true);
  assert.equal(snap.card_available, false);

  const second = checkCardOrder({
    orderId: 'ord_903_2',
    telegramId: '900003',
    telegramUsername: 'u3',
    amountMinor: 3000,
    referenceDate: now,
  });
  assert.equal(second.ok, false);
  assert.equal(second.reason, 'active_card_order_exists');

  const editSame = checkCardOrder({
    orderId: 'ord_903_1',
    telegramId: '900003',
    telegramUsername: 'u3',
    amountMinor: 6000,
    referenceDate: now,
  });
  assert.equal(editSame.ok, true);

  // Issuing the order starts the 6h cooldown even with no prior account row
  issueCardOrder('ord_903_1', now);

  const duringCooldown = checkCardOrder({
    orderId: 'ord_903_2',
    telegramId: '900003',
    telegramUsername: 'u3',
    amountMinor: 3000,
    referenceDate: new Date(now.getTime() + 5 * 60 * 60 * 1000),
  });
  assert.equal(duringCooldown.ok, false);
  assert.equal(duringCooldown.reason, 'personal_cooldown');

  const afterCooldown = checkCardOrder({
    orderId: 'ord_903_2',
    telegramId: '900003',
    telegramUsername: 'u3',
    amountMinor: 3000,
    referenceDate: new Date(now.getTime() + 6 * 60 * 60 * 1000 + 1000),
  });
  assert.equal(afterCooldown.ok, true);

  // Manual cooldown clear immediately lifts the pause
  clearCardAccountCooldown('900003', 'admin');
  const cleared = checkCardOrder({
    orderId: 'ord_903_2',
    telegramId: '900003',
    telegramUsername: 'u3',
    amountMinor: 3000,
    referenceDate: now,
  });
  assert.equal(cleared.ok, true);
});

test('explicit disable blocks customer and re-enable restores access', () => {
  setCardAccount({ telegramId: '900004', telegramUsername: 'blocked_user', enabled: false });
  const denied = checkCardOrder({
    orderId: 'ord_904',
    telegramId: '900004',
    telegramUsername: 'blocked_user',
    amountMinor: 2000,
    referenceDate: now,
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'card_payment_not_allowed');

  setCardAccount({ telegramId: '900004', telegramUsername: 'blocked_user', enabled: true });
  const allowed = checkCardOrder({
    orderId: 'ord_904',
    telegramId: '900004',
    telegramUsername: 'blocked_user',
    amountMinor: 2000,
    referenceDate: now,
  });
  assert.equal(allowed.ok, true);
});

test('cooldownHours = 0 disables cooldown after issue', () => {
  setCardGlobalSettings({ cooldownHours: 0 });
  db.prepare(`INSERT INTO customers (id, telegram_id, telegram_username) VALUES ('c_905', '900005', 'u5')`).run();
  insertOrderRow('ord_905_1', 'c_905');

  const first = checkCardOrder({
    orderId: 'ord_905_1',
    telegramId: '900005',
    telegramUsername: 'u5',
    amountMinor: 3000,
    referenceDate: now,
  });
  reserveCheckedCardOrder(first);
  issueCardOrder('ord_905_1', now);

  const second = checkCardOrder({
    orderId: 'ord_905_2',
    telegramId: '900005',
    telegramUsername: 'u5',
    amountMinor: 3000,
    referenceDate: new Date(now.getTime() + 1000),
  });
  assert.equal(second.ok, true);
  setCardGlobalSettings({ cooldownHours: 6 });
});

test('shared daily limit resets at 21:05 Europe/Minsk and stays continuous across midnight', () => {
  // Use a clean future month (2027-02, 28 days) so earlier tests do not affect totals.
  setCardMonthlyLimit('2027-02', 280000); // 2800 BYN => 100 BYN/day base

  const beforeReset = new Date('2027-02-10T18:04:00.000Z'); // 21:04 Minsk (day 2027-02-10)
  const atReset = new Date('2027-02-10T18:05:00.000Z');     // 21:05 Minsk (day 2027-02-11)
  const afterMidnight = new Date('2027-02-10T21:30:00.000Z'); // 00:30 Minsk on Feb 11 (still day 2027-02-11)
  const nextReset = new Date('2027-02-11T18:05:00.000Z');   // 21:05 Minsk on Feb 11 (day 2027-02-12)

  // Spend 40 BYN and adjust daily limit +20 BYN before 21:05 on Feb 10.
  addManualCardOperation({ amountMinor: 4000, note: 'before 21:05', actorUsername: 'admin', referenceDate: beforeReset });
  adjustCardDailyLimit(2000, 'admin', beforeReset);

  const snapBefore = getCardLimitSnapshot(beforeReset);
  assert.equal(snapBefore.business_date, '2027-02-10');
  assert.equal(snapBefore.spent_today_minor, 4000);
  assert.equal(snapBefore.daily_increase_minor, 2000);

  // At 21:05 Minsk on Feb 10, day rolls over to 2027-02-11: spent_today resets to 0, override expires.
  const snapAtReset = getCardLimitSnapshot(atReset);
  assert.equal(snapAtReset.business_date, '2027-02-11');
  assert.equal(snapAtReset.spent_today_minor, 0);
  assert.equal(snapAtReset.daily_increase_minor, 0);

  // Spend 30 BYN at 21:05 (after rollover); across midnight (00:30 Minsk) it MUST still count in today's spent.
  addManualCardOperation({ amountMinor: 3000, note: 'after 21:05', actorUsername: 'admin', referenceDate: atReset });
  const snapAfterMidnight = getCardLimitSnapshot(afterMidnight);
  assert.equal(snapAfterMidnight.business_date, '2027-02-11');
  assert.equal(snapAfterMidnight.spent_today_minor, 3000);

  // At 21:05 Minsk on Feb 11, day rolls over to 2027-02-12: spent_today resets to 0 again.
  const snapNextReset = getCardLimitSnapshot(nextReset);
  assert.equal(snapNextReset.business_date, '2027-02-12');
  assert.equal(snapNextReset.spent_today_minor, 0);
});
