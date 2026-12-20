/**
 * Миграция: сохранение причины отмены заказа покупателем прямо в orders.cancellation_reason,
 * чтобы она отображалась в CRM в списке отменённых заказов и в карточке заказа.
 */
import { db } from '../db.js';

export function migrateOrderCancellationReason() {
  const cols = db.prepare('PRAGMA table_info(orders)').all();
  const has = cols.some((col) => col.name === 'cancellation_reason');
  if (!has) {
    db.exec(`ALTER TABLE orders ADD COLUMN cancellation_reason TEXT DEFAULT NULL`);
    console.log('[migration] Added orders.cancellation_reason');
  }

  // Бэкфилл: переносим ранее оставленные причины из customer_feedbacks (id = 'cancel_order_' || order_id)
  const hasFeedbacks = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'customer_feedbacks'")
    .get();
  if (!hasFeedbacks) return;

  const rows = db
    .prepare(
      `SELECT f.id, f.reason
         FROM customer_feedbacks f
        WHERE f.id LIKE 'cancel_order_%'
          AND f.reason IS NOT NULL`,
    )
    .all();

  if (rows.length === 0) return;

  const upd = db.prepare(
    `UPDATE orders
        SET cancellation_reason = ?
      WHERE id = ? AND (cancellation_reason IS NULL OR TRIM(cancellation_reason) = '')`,
  );

  const tx = db.transaction((items) => {
    for (const row of items) {
      const orderId = String(row.id).slice('cancel_order_'.length);
      if (!orderId) continue;
      // Формат в customer_feedbacks: "Отмена заказа №123: Другая причина: текст" или "Отмена заказа №123: Нашёл дешевле"
      const raw = String(row.reason || '').trim();
      let clean = raw.replace(/^Отмена заказа №\d+:\s*/i, '').trim();
      clean = clean.replace(/^Другая причина:\s*/i, '').trim();
      if (!clean) continue;
      upd.run(clean, orderId);
    }
  });
  tx(rows);
}
