import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'navalivay-reviews-cooldown-'));
process.env.DATABASE_FILE = path.join(tmpDir, 'test.db');

const { db, initDb } = await import('../db.js');
initDb();

const {
  approveProductReview,
  buildReviewableLinesForOrder,
  createProductReview,
  findOwnedOrders,
  getCooldownDays,
  getGroupReviewEligibility,
  getReviewPromptForCustomer,
  setReviewSetting,
} = await import('../utils/product-reviews.js');

// Seed category, XROS cartridge lineup, two resistances (0.6 Ω and 0.8 Ω), and customer.
db.prepare(
  `INSERT OR IGNORE INTO categories (id, slug, name, [order], hide_empty)
   VALUES ('cat_cons', 'consumables', 'Расходники', 1, 0)`,
).run();
db.prepare(
  `INSERT OR IGNORE INTO category_groups (id, categoryId, name, slug)
   VALUES ('grp_xros', 'cat_cons', 'Картриджи для XROS', 'xros-cartridges')`,
).run();
db.prepare(
  `INSERT OR IGNORE INTO products (id, categoryId, groupId, title, priceRub, createdAt)
   VALUES ('prod_xros_06', 'cat_cons', 'grp_xros', 'Xros 0.6 Ω', 15, '2026-12-01T10:00:00.000Z')`,
).run();
db.prepare(
  `INSERT OR IGNORE INTO products (id, categoryId, groupId, title, priceRub, createdAt)
   VALUES ('prod_xros_08', 'cat_cons', 'grp_xros', 'Xros 0.8 Ω', 15, '2026-12-01T10:00:00.000Z')`,
).run();
db.prepare(
  `INSERT OR IGNORE INTO customers (id, telegram_id, telegram_username, first_name)
   VALUES ('cust_1', '770001', 'xros_buyer', 'Павел')`,
).run();

const customer = { id: 'cust_1', telegram_id: '770001', telegram_username: 'xros_buyer' };

function seedDeliveredOrder({ orderId, orderNumber, completedAt, items }) {
  db.prepare(`
    INSERT INTO orders (id, order_number, customer_id, telegram_username, status, total_amount, final_amount, created_at, completed_at)
    VALUES (?, ?, 'cust_1', 'xros_buyer', 'delivered', 30, 30, ?, ?)
  `).run(orderId, orderNumber, completedAt, completedAt);
  for (const item of items) {
    db.prepare(`
      INSERT INTO order_items (id, order_id, product_id, variant_id, variant_name, product_title, group_name, quantity, price_per_unit, total_price)
      VALUES (?, ?, ?, ?, ?, ?, 'Картриджи для XROS', ?, 15, 15)
    `).run(
      item.id,
      orderId,
      item.productId,
      item.variantId ?? null,
      item.variantName ?? null,
      item.title,
      item.quantity ?? 1,
    );
  }
  return db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
}

test('default cooldown is 30 days and respects review_settings override', () => {
  assert.equal(getCooldownDays(), 30);
  setReviewSetting('cooldown_days', '14');
  assert.equal(getCooldownDays(), 14);
  setReviewSetting('cooldown_days', '30');
  assert.equal(getCooldownDays(), 30);
});

test('orders before 2026-12-10 Minsk stay in order history but cannot be reviewed', () => {
  // 2026-12-09 23:59:59 Minsk = 2026-12-09T20:59:59.000Z (1 second before Dec 10)
  const oldOrder = seedDeliveredOrder({
    orderId: 'ord_old_dec09',
    orderNumber: 9001,
    completedAt: '2026-12-09T20:59:59.000Z',
    items: [{ id: 'oi_old_06', productId: 'prod_xros_06', title: 'Xros 0.6 Ω' }],
  });

  // Still visible in customer order history
  const owned = findOwnedOrders({ telegramId: customer.telegram_id, telegramUsername: customer.telegram_username });
  assert.ok(owned.some((o) => o.id === oldOrder.id), 'old order remains in order history');

  // Cannot be reviewed
  const elig = getGroupReviewEligibility({
    customerId: customer.id,
    groupId: 'grp_xros',
    orderId: oldOrder.id,
    orderItemId: 'oi_old_06',
  });
  assert.equal(elig.canReview, false);
  assert.equal(elig.reason, 'order_too_old');

  const prompt = getReviewPromptForCustomer(customer);
  assert.equal(prompt.show, false);

  assert.throws(
    () =>
      createProductReview({
        customerId: customer.id,
        orderId: oldOrder.id,
        groupId: 'grp_xros',
        orderItemId: 'oi_old_06',
        rating: 5,
        bodyText: 'Старый заказ',
      }),
    (err) => err?.code === 'order_too_old',
  );

  // 2026-12-10 00:00:00 Minsk = 2026-12-09T21:00:00.000Z (exact cutoff) -> eligible!
  const dec10Order = seedDeliveredOrder({
    orderId: 'ord_dec10_exact',
    orderNumber: 9002,
    completedAt: '2026-12-09 21:00:00',
    items: [{ id: 'oi_dec10_06', productId: 'prod_xros_06', title: 'Xros 0.6 Ω' }],
  });
  const dec10Elig = getGroupReviewEligibility({
    customerId: customer.id,
    groupId: 'grp_xros',
    orderId: dec10Order.id,
    orderItemId: 'oi_dec10_06',
  });
  assert.equal(dec10Elig.canReview, true);
  assert.equal(dec10Elig.reason, 'eligible');
});

test('per-flavor/variant cooldown: 0.6 Ω and 0.8 Ω reviewed independently, same 0.6 Ω deduplicated and locked for 30 days', () => {
  // Second newer order with BOTH 0.6 Ω and 0.8 Ω
  const newerOrder = seedDeliveredOrder({
    orderId: 'ord_dec20',
    orderNumber: 9003,
    completedAt: '2026-12-20T12:00:00.000Z',
    items: [
      { id: 'oi_dec20_06', productId: 'prod_xros_06', title: 'Xros 0.6 Ω' },
      { id: 'oi_dec20_08', productId: 'prod_xros_08', title: 'Xros 0.8 Ω' },
    ],
  });

  // Even though customer bought Xros 0.6 Ω in BOTH ord_dec10_exact and ord_dec20,
  // prompt deduplicates identical flavor/variant -> only 2 items (0.6 Ω from newest order + 0.8 Ω).
  const promptBefore = getReviewPromptForCustomer(customer);
  assert.equal(promptBefore.show, true);
  assert.equal(promptBefore.pending_review_count, 2);
  assert.deepEqual(
    promptBefore.pending_items.map((p) => p.order_item_id),
    ['oi_dec20_06', 'oi_dec20_08'],
  );

  // Leave review on Xros 0.6 Ω
  const rev06 = createProductReview({
    customerId: customer.id,
    orderId: newerOrder.id,
    groupId: 'grp_xros',
    orderItemId: 'oi_dec20_06',
    rating: 5,
    bodyText: 'Отличный 0.6 картридж',
  });

  // 1) Same 0.6 Ω in BOTH ord_dec20 AND ord_dec10_exact is now blocked by pending_moderation!
  const dupSameOrder = getGroupReviewEligibility({
    customerId: customer.id,
    groupId: 'grp_xros',
    orderId: newerOrder.id,
    orderItemId: 'oi_dec20_06',
  });
  assert.equal(dupSameOrder.canReview, false);
  assert.equal(dupSameOrder.reason, 'pending_moderation');

  const dupOtherOrder = getGroupReviewEligibility({
    customerId: customer.id,
    groupId: 'grp_xros',
    orderId: 'ord_dec10_exact',
    orderItemId: 'oi_dec10_06',
  });
  assert.equal(dupOtherOrder.canReview, false);
  assert.equal(dupOtherOrder.reason, 'pending_moderation');

  // 2) Different resistance (Xros 0.8 Ω) in the SAME lineup is STILL eligible!
  const elig08 = getGroupReviewEligibility({
    customerId: customer.id,
    groupId: 'grp_xros',
    orderId: newerOrder.id,
    orderItemId: 'oi_dec20_08',
  });
  assert.equal(elig08.canReview, true);

  const promptAfter06 = getReviewPromptForCustomer(customer);
  assert.equal(promptAfter06.show, true);
  assert.equal(promptAfter06.pending_review_count, 1);
  assert.equal(promptAfter06.order_item_id, 'oi_dec20_08');

  // Approve 0.6 Ω review -> enters 30-day cooldown for 0.6 Ω across all orders
  approveProductReview(rev06.id);

  // Already-reviewed order item returns already_reviewed
  const reviewedItemElig = getGroupReviewEligibility({
    customerId: customer.id,
    groupId: 'grp_xros',
    orderId: newerOrder.id,
    orderItemId: 'oi_dec20_06',
  });
  assert.equal(reviewedItemElig.canReview, false);
  assert.equal(reviewedItemElig.reason, 'already_reviewed');

  // Another order with Xros 0.6 Ω returns cooldown with cooldownEndsAt
  const repeatOrder = seedDeliveredOrder({
    orderId: 'ord_dec28',
    orderNumber: 9004,
    completedAt: '2026-12-28T12:00:00.000Z',
    items: [{ id: 'oi_dec28_06', productId: 'prod_xros_06', title: 'Xros 0.6 Ω' }],
  });
  const cooldownElig = getGroupReviewEligibility({
    customerId: customer.id,
    groupId: 'grp_xros',
    orderId: repeatOrder.id,
    orderItemId: 'oi_dec28_06',
  });
  assert.equal(cooldownElig.canReview, false);
  assert.equal(cooldownElig.reason, 'cooldown');
  assert.ok(Boolean(cooldownElig.cooldownEndsAt), 'cooldownEndsAt is returned');

  // Attempting to create review during cooldown fails with code === 'cooldown'
  assert.throws(
    () =>
      createProductReview({
        customerId: customer.id,
        orderId: repeatOrder.id,
        groupId: 'grp_xros',
        orderItemId: 'oi_dec28_06',
        rating: 4,
        bodyText: 'Повторный слишком рано',
      }),
    (err) => err?.code === 'cooldown',
  );

  // Simulate 31 days passed since rev06 -> repeatOrder's unreviewed item becomes eligible,
  // while newerOrder's already-reviewed item stays already_reviewed!
  const thirtyOneDaysAgo = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('UPDATE product_reviews SET created_at = ?, approved_at = ? WHERE id = ?').run(
    thirtyOneDaysAgo,
    thirtyOneDaysAgo,
    rev06.id,
  );

  const afterCooldownRepeat = getGroupReviewEligibility({
    customerId: customer.id,
    groupId: 'grp_xros',
    orderId: repeatOrder.id,
    orderItemId: 'oi_dec28_06',
  });
  assert.equal(afterCooldownRepeat.canReview, true);

  const afterCooldownOldItem = getGroupReviewEligibility({
    customerId: customer.id,
    groupId: 'grp_xros',
    orderId: newerOrder.id,
    orderItemId: 'oi_dec20_06',
  });
  assert.equal(afterCooldownOldItem.canReview, false);
  assert.equal(afterCooldownOldItem.reason, 'already_reviewed');

  // buildReviewableLinesForOrder on newerOrder: 0.6 Ω already_reviewed, 0.8 Ω eligible
  const lines = buildReviewableLinesForOrder(newerOrder, customer.id);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].eligibility.canReview, false);
  assert.equal(lines[1].eligibility.canReview, true);
});
