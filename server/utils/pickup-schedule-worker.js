import { db } from '../db.js';
import {
  BUSINESS_TIME_ZONE,
  getTimeZoneDateParts,
  shiftBusinessCalendarDate,
} from './business-time.js';
import {
  autoNotifyPickupReminder2045,
  autoNotifyPickupPostponedCancelled,
} from './auto-notify.js';
import { releaseActivePickupCell } from './pickup-cells.js';
import { reverseCardOrder } from './card-payment-service.js';
import { revertAccrualForOrder, revertRedemptionForOrder } from './cashback-service.js';
import { handleOrderRevertedForReferral } from './referral-program-service.js';

function restoreOrderItemStock(item) {
  const quantity = Number(item?.quantity || 0);
  if (!Number.isInteger(quantity) || quantity <= 0) return;
  if (item.variant_id) {
    db.prepare('UPDATE product_variants SET stock = stock + ? WHERE id = ?').run(quantity, item.variant_id);
  } else if (item.product_id) {
    db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(quantity, item.product_id);
  }
}

export const DEFAULT_PICKUP_REMINDER_TIME = '20:45';
export const DEFAULT_PICKUP_AUTO_CANCEL_TIME = '21:00';
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function pad2(value) {
  return String(value).padStart(2, '0');
}

export function formatMinskDateKey(date = new Date()) {
  const p = getTimeZoneDateParts(date, BUSINESS_TIME_ZONE);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

export function shiftMinskDateKey(date = new Date(), dayOffset = 0) {
  const p = getTimeZoneDateParts(date, BUSINESS_TIME_ZONE);
  const shifted = shiftBusinessCalendarDate(p, dayOffset);
  return `${shifted.year}-${pad2(shifted.month)}-${pad2(shifted.day)}`;
}

export function formatMinskTimeKey(date = new Date()) {
  const p = getTimeZoneDateParts(date, BUSINESS_TIME_ZONE);
  return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

export function isValidHHMM(value) {
  return TIME_RE.test(String(value || '').trim());
}

function getSetting(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  const val = String(row?.value || '').trim();
  return isValidHHMM(val) ? val : fallback;
}

export function getPickupScheduleSettings() {
  return {
    reminder_time: getSetting('pickup_reminder_time', DEFAULT_PICKUP_REMINDER_TIME),
    auto_cancel_time: getSetting('pickup_auto_cancel_time', DEFAULT_PICKUP_AUTO_CANCEL_TIME),
    timezone: BUSINESS_TIME_ZONE,
  };
}

export function savePickupScheduleSettings({ reminder_time, auto_cancel_time }) {
  const nextReminder = String(reminder_time || '').trim();
  const nextCancel = String(auto_cancel_time || '').trim();
  if (!isValidHHMM(nextReminder) || !isValidHHMM(nextCancel)) {
    const err = new Error('invalid_time_format');
    err.code = 'invalid_time_format';
    throw err;
  }
  const upsert = db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  );
  const tx = db.transaction(() => {
    upsert.run('pickup_reminder_time', nextReminder);
    upsert.run('pickup_auto_cancel_time', nextCancel);
  });
  tx();
  return getPickupScheduleSettings();
}

export async function runPickupReminderTick({
  now = new Date(),
  sendFn = autoNotifyPickupReminder2045,
} = {}) {
  const { reminder_time, auto_cancel_time } = getPickupScheduleSettings();
  const nowHHMM = formatMinskTimeKey(now);
  const todayKey = formatMinskDateKey(now);

  // Работаем в окне [reminder_time, auto_cancel_time) (или >= reminder_time, если auto_cancel_time раньше)
  if (nowHHMM < reminder_time) return { processed: 0, skipped: 'before_window' };
  if (auto_cancel_time > reminder_time && nowHHMM >= auto_cancel_time) {
    return { processed: 0, skipped: 'after_window' };
  }

  const candidates = db
    .prepare(
      `SELECT id
         FROM orders
        WHERE COALESCE(delivery_type, 'pickup') != 'delivery'
          AND status = 'in_progress'
          AND (reminder_2045_sent_date IS NULL OR reminder_2045_sent_date != ?)
          AND (postponed_for_date IS NULL OR postponed_for_date <= ?)`,
    )
    .all(todayKey, todayKey);

  const markSent = db.prepare(
    `UPDATE orders
        SET reminder_2045_sent_date = ?
      WHERE id = ?
        AND (reminder_2045_sent_date IS NULL OR reminder_2045_sent_date != ?)`,
  );

  let processed = 0;
  for (const row of candidates) {
    const info = markSent.run(todayKey, row.id, todayKey);
    if (!info.changes) continue;
    processed += 1;
    try {
      await sendFn({ orderId: row.id });
    } catch (err) {
      console.error(`[pickup-schedule] reminder failed for ${row.id}:`, err);
    }
  }
  return { processed };
}

function cancelPostponedOrderTx(orderId, todayKey) {
  const tx = db.transaction(() => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) return null;
    if ((order.delivery_type || 'pickup') === 'delivery') return null;
    if (order.status !== 'in_progress') return null;
    if (!order.postponed_for_date || order.postponed_for_date > todayKey) return null;

    reverseCardOrder(orderId);
    try {
      revertAccrualForOrder(orderId);
      revertRedemptionForOrder(orderId);
      handleOrderRevertedForReferral({ orderId });
    } catch (cashbackErr) {
      console.error('[pickup-schedule] cancel revert failed:', cashbackErr);
    }

    if (order.stock_deducted) {
      const orderItems = db
        .prepare('SELECT * FROM order_items WHERE order_id = ?')
        .all(orderId);
      for (const item of orderItems) {
        restoreOrderItemStock(item);
      }
    }

    db.prepare(
      `UPDATE orders
          SET status = 'cancelled',
              previous_status = ?,
              stock_deducted = 0,
              cancelled_at = DATETIME('now'),
              cancellation_reason = 'auto_postponed_expired',
              auto_cancelled_postponed_at = DATETIME('now'),
              updated_at = DATETIME('now')
        WHERE id = ?`,
    ).run(order.status, orderId);

    db.prepare(
      `INSERT INTO order_status_history (id, order_id, previous_status, new_status, note)
       VALUES (?, ?, ?, 'cancelled', ?)`,
    ).run(
      `osh_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      orderId,
      order.status,
      'Автоотмена: перенесённый на сегодня заказ не был забран до закрытия',
    );

    releaseActivePickupCell(orderId, 'auto_postponed_expired');
    return orderId;
  });
  return tx();
}

export async function runPickupAutoCancelTick({
  now = new Date(),
  sendFn = autoNotifyPickupPostponedCancelled,
} = {}) {
  const { auto_cancel_time } = getPickupScheduleSettings();
  const nowHHMM = formatMinskTimeKey(now);
  const todayKey = formatMinskDateKey(now);

  if (nowHHMM < auto_cancel_time) return { processed: 0, skipped: 'before_window' };

  const candidates = db
    .prepare(
      `SELECT id
         FROM orders
        WHERE COALESCE(delivery_type, 'pickup') != 'delivery'
          AND status = 'in_progress'
          AND postponed_for_date IS NOT NULL
          AND postponed_for_date <= ?`,
    )
    .all(todayKey);

  let processed = 0;
  for (const row of candidates) {
    const cancelledId = cancelPostponedOrderTx(row.id, todayKey);
    if (!cancelledId) continue;
    processed += 1;
    try {
      await sendFn({ orderId: cancelledId });
    } catch (err) {
      console.error(`[pickup-schedule] auto-cancel notify failed for ${cancelledId}:`, err);
    }
  }
  return { processed };
}

let workerTimer = null;

export function startPickupScheduleWorker({ intervalMs = 30000 } = {}) {
  if (workerTimer) return workerTimer;
  const tick = async () => {
    try {
      await runPickupReminderTick();
      await runPickupAutoCancelTick();
    } catch (err) {
      console.error('[pickup-schedule] worker tick failed:', err);
    }
  };
  workerTimer = setInterval(tick, intervalMs);
  if (typeof workerTimer.unref === 'function') workerTimer.unref();
  console.log(`[pickup-schedule] Worker started (every ${Math.round(intervalMs / 1000)}s, tz=${BUSINESS_TIME_ZONE})`);
  return workerTimer;
}
