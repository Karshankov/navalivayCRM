import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-customers-analytics-'));
process.env.DATABASE_FILE = path.join(tmpDir, 'test.db');

const { db, initDb } = await import('../db.js');
initDb();

const { queryCrmCustomersAnalytics } = await import('../utils/crm-customers-analytics.js');
const { getBusinessPeriodRange } = await import('../utils/business-time.js');

const refDate = new Date('2026-12-19T12:00:00.000Z'); // 15:00 Minsk

test('queryCrmCustomersAnalytics computes new customers, referrals, revenue, profit, ROI and filters deleted/cancelled', () => {
  // Inviter (old customer from November)
  db.prepare(`
    INSERT INTO customers (id, telegram_id, telegram_username, first_name, created_at, access_authorized_at, access_authorization_source)
    VALUES ('inv_1', '1001', 'boss_inviter', 'Дима', '2026-11-10 10:00:00', '2026-11-10 10:00:00', 'legacy')
  `).run();

  // New referral by link today (2 paid orders => repeat buyer!)
  db.prepare(`
    INSERT INTO customers (id, telegram_id, telegram_username, first_name, created_at, access_authorized_at, access_authorization_source)
    VALUES ('c_ref_1', '2001', 'alice_ref', 'Алиса', '2026-12-19 08:00:00', '2026-12-19 08:00:00', 'referral')
  `).run();
  db.prepare(`
    INSERT INTO referral_invite_links (id, token, inviter_customer_id, status, used_by_customer_id, used_at)
    VALUES ('lnk_1', 'tok_1', 'inv_1', 'used', 'c_ref_1', '2026-12-19 08:00:00')
  `).run();
  db.prepare(`
    INSERT INTO customer_referrals (
      invitee_customer_id, inviter_customer_id, inviter_username_snapshot, submitted_username,
      invite_link_id, reward_status, reward_minor, rewarded_at, authorized_at
    ) VALUES ('c_ref_1', 'inv_1', 'boss_inviter', 'boss_inviter', 'lnk_1', 'rewarded', 1000, '2026-12-19 10:00:00', '2026-12-19 08:00:00')
  `).run();

  // New direct customer today (1 paid order + 1 cancelled order)
  db.prepare(`
    INSERT INTO customers (id, telegram_id, telegram_username, first_name, created_at, access_authorized_at, access_authorization_source)
    VALUES ('c_dir_1', '2002', 'bob_direct', 'Боб', '2026-12-19 09:00:00', '2026-12-19 09:00:00', 'legacy')
  `).run();

  // New referral by username earlier this month (no orders yet)
  db.prepare(`
    INSERT INTO customers (id, telegram_id, telegram_username, first_name, created_at, access_authorized_at, access_authorization_source)
    VALUES ('c_ref_2', '2003', 'charlie_ref', 'Чарли', '2026-12-05 11:00:00', '2026-12-05 11:00:00', 'referral')
  `).run();
  db.prepare(`
    INSERT INTO customer_referrals (
      invitee_customer_id, inviter_customer_id, inviter_username_snapshot, submitted_username,
      reward_status, reward_minor, authorized_at
    ) VALUES ('c_ref_2', 'inv_1', 'boss_inviter', 'boss_inviter', 'pending', 1000, '2026-12-05 11:00:00')
  `).run();

  // Deleted customer today (must be ignored!)
  db.prepare(`
    INSERT INTO customers (id, telegram_id, telegram_username, first_name, created_at, access_authorized_at, deleted_at)
    VALUES ('c_del_1', '2004', 'ghost', 'Ghost', '2026-12-19 09:30:00', '2026-12-19 09:30:00', '2026-12-19 09:35:00')
  `).run();

  const insertOrder = db.prepare(`
    INSERT INTO orders (
      id, order_number, customer_id, status, delivery_type,
      total_amount, discount_amount, discount_percent, final_amount, profit,
      created_at, paid_at
    ) VALUES (?, ?, ?, ?, 'pickup', ?, 0, 0, ?, ?, ?, ?)
  `);
  // c_ref_1: 2 paid orders (50 rev / 20 prof + 70 rev / 30 prof = 120 rev / 50 prof)
  insertOrder.run('o_1', '101', 'c_ref_1', 'delivered', 50, 50, 20, '2026-12-19 08:30:00', '2026-12-19 09:00:00');
  insertOrder.run('o_2', '102', 'c_ref_1', 'completed', 70, 70, 30, '2026-12-19 09:30:00', '2026-12-19 10:00:00');
  // c_dir_1: 1 paid order (80 rev / 25 prof) + 1 cancelled (must be ignored)
  insertOrder.run('o_3', '103', 'c_dir_1', 'delivered', 80, 80, 25, '2026-12-19 10:15:00', '2026-12-19 10:30:00');
  insertOrder.run('o_4', '104', 'c_dir_1', 'cancelled', 999, 999, 500, '2026-12-19 10:20:00', '2026-12-19 10:25:00');
  // Old inviter order today (counts in totalShopRevenue, NOT in newCustomers revenue)
  insertOrder.run('o_5', '105', 'inv_1', 'delivered', 200, 200, 80, '2026-12-19 11:00:00', '2026-12-19 11:05:00');

  const todayRange = getBusinessPeriodRange('today', 0, refDate);
  const today = queryCrmCustomersAnalytics(db, { period: 'today', ...todayRange, referenceDate: refDate });

  assert.equal(today.summary.newCustomers, 2);
  assert.equal(today.summary.referralCustomers, 1);
  assert.equal(today.summary.referralByLink, 1);
  assert.equal(today.summary.referralByUsername, 0);
  assert.equal(today.summary.directCustomers, 1);
  assert.equal(today.summary.buyers, 2);
  assert.equal(today.summary.conversionRate, 100);
  assert.equal(today.summary.repeatBuyers, 1);
  assert.equal(today.summary.ordersCount, 3);
  assert.equal(today.summary.revenue, 200);
  assert.equal(today.summary.profit, 75);
  assert.equal(today.summary.totalShopRevenue, 400);
  assert.equal(today.summary.revenueSharePercent, 50);

  assert.equal(today.referrals.count, 1);
  assert.equal(today.referrals.revenue, 120);
  assert.equal(today.referrals.profit, 50);
  assert.equal(today.referrals.rewardsPaidByn, 10);
  assert.equal(today.referrals.netProfitAfterRewards, 40);

  assert.equal(today.topInviters.length, 1);
  assert.equal(today.topInviters[0].username, 'boss_inviter');
  assert.equal(today.topInviters[0].invitedCount, 1);
  assert.equal(today.topInviters[0].revenue, 120);
  assert.equal(today.topInviters[0].profit, 50);

  assert.equal(today.timeseries.length, 24);
  assert.equal(today.quickSummary.today.newCustomers, 2);
  assert.equal(today.quickSummary.month.newCustomers, 3);
  assert.equal(today.quickSummary.month.referrals, 2);

  // Month check
  const monthRange = getBusinessPeriodRange('month', 0, refDate);
  const month = queryCrmCustomersAnalytics(db, { period: 'month', ...monthRange, referenceDate: refDate });
  assert.equal(month.summary.newCustomers, 3);
  assert.equal(month.summary.referralCustomers, 2);
  assert.equal(month.summary.referralByLink, 1);
  assert.equal(month.summary.referralByUsername, 1);
  assert.equal(month.summary.buyers, 2);
  assert.equal(month.recentCustomers.length, 3);
});
