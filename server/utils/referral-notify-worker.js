import { db } from "../db.js";
import { sendViaUserbot } from "./userbot-client.js";

const WORKER_INTERVAL_MS = 15_000;
const MAX_ATTEMPTS = 10;

let workerTimer = null;
let isRunning = false;

function computeRetryMs(attempts) {
  const base = 30_000;
  return Math.min(30 * 60_000, base * 2 ** Math.max(0, attempts - 1));
}

function formatByns(minor) {
  const value = Number(minor || 0) / 100;
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function buildMessageText(row) {
  let payload = {};
  try {
    payload = JSON.parse(row.payload_json || "{}");
  } catch {
    payload = {};
  }

  if (row.event_type === "new_referral") {
    const reqAmountMinor = Number(payload.required_amount_minor || 0);
    const rewardText = payload.reward_minor ? `${formatByns(payload.reward_minor)} BYN` : "кэшбэк";
    const friendName = payload.invitee_name ? ` (${payload.invitee_name})` : "";
    if (reqAmountMinor > 0) {
      return `У вас новый реферал${friendName}! Ваш друг успешно зарегистрировался. После покупок на сумму ${formatByns(reqAmountMinor)} BYN (по выданным заказам) вы получите ${rewardText} кэшбэка.`;
    }
    return `У вас новый реферал${friendName}! Ваш друг успешно зарегистрировался. После выполнения условий реферальной программы вы получите кешбэк.`;
  }

  const rewardText = formatByns(payload.reward_minor || 0);
  const friendName = payload.invitee_name ? ` (${payload.invitee_name})` : "";
  return `Ваш друг${friendName} выполнил условия реферальной программы! Вам начислено ${rewardText} BYN кешбэка.`;
}

export async function processDueReferralNotifications(sender = sendViaUserbot) {
  if (isRunning) return { processed: 0, sent: 0, failed: 0 };
  isRunning = true;
  let processed = 0;
  let sent = 0;
  let failed = 0;

  try {
    const rows = db
      .prepare(`
        SELECT rn.*, c.telegram_id AS inviter_telegram_id, c.telegram_username AS inviter_username
        FROM referral_notifications rn
        JOIN customers c ON c.id = rn.inviter_customer_id
        WHERE rn.status = 'pending'
          AND (rn.next_attempt_at IS NULL OR rn.next_attempt_at <= DATETIME('now'))
        ORDER BY rn.created_at ASC
        LIMIT 20
      `)
      .all();

    for (const row of rows) {
      processed += 1;
      const chatId = row.inviter_telegram_id ? String(row.inviter_telegram_id).trim() : "";
      if (!chatId) {
        db.prepare(`
          UPDATE referral_notifications
          SET status = 'failed', last_error = 'missing_telegram_id'
          WHERE id = ?
        `).run(row.id);
        failed += 1;
        continue;
      }

      const text = buildMessageText(row);
      try {
        const res = await sender({
          chatId,
          text,
          username: row.inviter_username || undefined,
          auto: true,
        });
        if (res && res.ok === false) {
          throw new Error(res.error || "userbot_send_failed");
        }
        db.prepare(`
          UPDATE referral_notifications
          SET status = 'sent',
              sent_at = DATETIME('now'),
              last_error = NULL
          WHERE id = ?
        `).run(row.id);
        sent += 1;
      } catch (error) {
        const attempts = Number(row.attempts || 0) + 1;
        const msg = String(error?.message || error || "unknown_error").slice(0, 500);
        if (attempts >= MAX_ATTEMPTS) {
          db.prepare(`
            UPDATE referral_notifications
            SET status = 'failed',
                attempts = ?,
                last_error = ?
            WHERE id = ?
          `).run(attempts, msg, row.id);
          failed += 1;
        } else {
          const delaySec = Math.round(computeRetryMs(attempts) / 1000);
          db.prepare(`
            UPDATE referral_notifications
            SET attempts = ?,
                next_attempt_at = DATETIME('now', '+' || ? || ' seconds'),
                last_error = ?
            WHERE id = ?
          `).run(attempts, delaySec, msg, row.id);
        }
      }
    }
  } finally {
    isRunning = false;
  }

  return { processed, sent, failed };
}

export function startReferralNotificationWorker() {
  if (workerTimer) return;
  workerTimer = setInterval(() => {
    void processDueReferralNotifications().catch((error) => {
      console.warn("[referral-notify] Worker tick failed:", error?.message || error);
    });
  }, WORKER_INTERVAL_MS);
  if (typeof workerTimer.unref === "function") {
    workerTimer.unref();
  }
}
