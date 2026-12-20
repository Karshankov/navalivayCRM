/**
 * Миграция: отдельное поле списания кэшбэка на заказе.
 *
 * Списание кэшбэка НЕ равно скидке менеджера (`orders.discount_amount`),
 * это другая сущность. Раньше списание нигде на заказе не отражалось:
 * `final_amount` уже был уменьшен, но пометки об этом не было, а отчёты,
 * которые считали выручку как `total_amount - discount_amount`, показывали
 * заказ по полной цене. Плюс запись суммы кэшбэка в `discount_amount`
 * путала модалку «Скидка на заказ» (поле предзаполнялось суммой кэшбэка,
 * а кнопка «Убрать скидку» снимала кэшбэк).
 *
 * `cashback_redeemed_minor` (целые копейки) хранит сумму списания кэшбэка
 * отдельно от любых скидок. Источник истины по-прежнему —
 * `order_cashback_redemptions`; это поле лишь дублирует сумму на самом
 * заказе для отображения и отчётности (одно чтение строки заказа).
 */
import { db } from '../db.js';

export function migrateOrderCashbackRedeemedMinor() {
  const cols = db.prepare('PRAGMA table_info(orders)').all();
  const has = cols.some((col) => col.name === 'cashback_redeemed_minor');
  if (!has) {
    db.exec(`ALTER TABLE orders ADD COLUMN cashback_redeemed_minor INTEGER NOT NULL DEFAULT 0`);
    console.log('[migration] Added orders.cashback_redeemed_minor');
  }

  // Бэкфилл: у заказов, где раньше списание ошибочно писалось в
  // discount_amount (прод-эпоха до этого фикса), переносим сумму в новую
  // колонку и обнуляем discount_amount, чтобы отчёты перестали считать
  // выручку завышенной, а «Скидка на заказ» не путалась с кэшбэком.
  const legacy = db
    .prepare(
      `SELECT o.id AS order_id, o.discount_amount,
              r.units_minor
         FROM orders o
         JOIN order_cashback_redemptions r ON r.order_id = o.id
        WHERE COALESCE(o.cashback_redeemed_minor, 0) = 0
          AND COALESCE(o.discount_amount, 0) > 0
          AND ABS(o.discount_amount * 100 - r.units_minor) < 1`,
    )
    .all();

  if (legacy.length > 0) {
    const tx = db.transaction((rows) => {
      const upd = db.prepare(
        `UPDATE orders
            SET cashback_redeemed_minor = ?, discount_amount = 0, updated_at = DATETIME('now')
          WHERE id = ?`,
      );
      for (const row of rows) {
        upd.run(Number(row.units_minor) || 0, row.order_id);
      }
    });
    tx(legacy);
    console.log(`[migration] Backfilled cashback_redeemed_minor for ${legacy.length} orders`);
  }
}
