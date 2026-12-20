import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'delivery-4step-test-'));
process.env.DATABASE_FILE = path.join(tmpDir, 'test.db');

const { db, initDb } = await import('../db.js');
initDb();

const { saveDeliverySettings, getDeliverySettings } = await import('../utils/delivery-settings.js');
const { prepareStatusNotification } = await import('../utils/business-bot.js');

test('4 independent delivery messages with {delivery_address}, <tg-emoji>, <blockquote>, isolated from pickup', () => {
  // Enable pickup templates to verify delivery never falls back to pickup templates
  db.prepare(`
    UPDATE bot_status_templates
    SET is_active = 1, body = 'PICKUP_TEMPLATE_SHOULD_NOT_BE_USED'
    WHERE event IN ('order_accepted', 'order_assembled', 'order_issued')
  `).run();

  db.prepare(`
    INSERT INTO customers (id, telegram_id, telegram_username, first_name)
    VALUES ('c_deliv_1', '555001', 'deliv_user', 'Иван')
  `).run();
  db.prepare(`
    INSERT INTO orders (
      id, order_number, customer_id, status, delivery_type, delivery_address,
      payment_type, total_amount, discount_amount, discount_percent, final_amount, profit
    ) VALUES (
      'ord_deliv_1', '501', 'c_deliv_1', 'in_progress', 'delivery', 'ул. Советская, д. 12',
      'bank_transfer', 120, 0, 0, 120, 40
    )
  `).run();
  db.prepare(`
    INSERT INTO order_pickup_cell_assignments (id, order_id, cell_number, assigned_at)
    VALUES ('cell_deliv_1', 'ord_deliv_1', 7, DATETIME('now'))
  `).run();
  const cell = { id: 'cell_deliv_1', cell_number: 7 };

  // When delivery messages are disabled, delivery MUST NOT fall back to pickup templates
  for (const event of ['order_accepted', 'order_assembled', 'delivery_paid', 'order_issued']) {
    const res = prepareStatusNotification({ orderId: 'ord_deliv_1', event, pickupCell: cell });
    assert.equal(res.ok, false, `event ${event} must not use pickup template`);
    assert.equal(res.reason, 'template_inactive_or_missing');
  }

  // Save all 4 delivery messages with premium emoji, blockquote, and {delivery_address}
  const saved = saveDeliverySettings({
    accepted_enabled: true,
    accepted_text: '<tg-emoji emoji-id="5368324170671202286">📦</tg-emoji> Принят заказ на {delivery_address} ({final_amount} BYN)',
    assembled_enabled: true,
    assembled_text: 'Собран для {customer_name}!<blockquote>{payment_details}</blockquote>Адрес: {delivery_address}',
    payment_details: 'Карта 4255 0000 1111 2222',
    paid_enabled: true,
    paid_text: 'Оплата получена! Отправляем на {delivery_address}.',
    issued_enabled: true,
    issued_text: 'Передан курьеру на <b>{delivery_address}</b>!',
  });
  assert.equal(getDeliverySettings().paid_enabled, true);
  assert.equal(saved.issued_enabled, true);

  const m1 = prepareStatusNotification({ orderId: 'ord_deliv_1', event: 'order_accepted', pickupCell: cell });
  assert.equal(m1.ok, true);
  assert.ok(m1.text.includes('<tg-emoji emoji-id="5368324170671202286">📦</tg-emoji>'));
  assert.ok(m1.text.includes('ул. Советская, д. 12'));
  assert.ok(m1.text.includes('120 BYN'));

  const m2 = prepareStatusNotification({ orderId: 'ord_deliv_1', event: 'order_assembled', pickupCell: cell });
  assert.equal(m2.ok, true);
  assert.ok(m2.text.includes('<blockquote>Карта 4255 0000 1111 2222</blockquote>'));
  assert.ok(m2.text.includes('ул. Советская, д. 12'));

  const m3 = prepareStatusNotification({ orderId: 'ord_deliv_1', event: 'delivery_paid', pickupCell: cell });
  assert.equal(m3.ok, true);
  assert.ok(m3.text.includes('Оплата получена! Отправляем на ул. Советская, д. 12.'));

  const m4 = prepareStatusNotification({ orderId: 'ord_deliv_1', event: 'order_issued', pickupCell: cell });
  assert.equal(m4.ok, true);
  assert.ok(m4.text.includes('Передан курьеру на <b>ул. Советская, д. 12</b>!'));
});
