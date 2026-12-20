import { db } from "../db.js";
import { sendViaUserbot } from "./userbot-client.js";
import { renderReferralNotificationMessage } from "./business-bot.js";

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

function buildFallbackMessageText(row, payload, inviteeUsername, inviteeName) {
  const friendLabel = inviteeUsername
    ? ` (@${inviteeUsername})`
    : (inviteeName ? ` (${inviteeName})` : "");

  if (row.event_type === "new_referral") {
    const reqAmountMinor = Number(payload.required_amount_minor || 0);
    const rewardText = payload.reward_minor ? `${formatByns(payload.reward_minor)} BYN` : "кэшбэк";
    if (reqAmountMinor > 0) {
      return `У вас новый реферал${friendLabel}! Ваш друг успешно зарегистрировался. После покупок на сумму ${formatByns(reqAmountMinor)} BYN (по выданным заказам) вы получите ${rewardText} кэшбэка.`;
    }
    return `У вас новый реферал${friendLabel}! Ваш друг успешно зарегистрировался. После выполнения условий реферальной программы вы получите кешбэк.`;
  }

  const rewardText = formatByns(payload.reward_minor || 0);
  return `Ваш друг${friendLabel} выполнил условия реферальной программы! Вам начислено ${rewardText} BYN кешбэка.`;
}

function prepareNotificationPayload(row) {
  let payload = {};
  try {
    payload = JSON.parse(row.payload_json || "{}");
  } catch {
    payload = {};
  }

  const inviteeUsername = String(
    row.invitee_username || payload.invitee_username || "",
  ).trim().replace(/^@+/, "");
  const inviteeName = String(
    payload.invitee_name
      || [row.invitee_first_name, row.invitee_last_name].filter(Boolean).join(" ").trim()
      || "",
  ).trim();
  const templateEvent = row.event_type === "new_referral"
    ? "referral_joined"
    : "referral_rewarded";
  const requiredAmount = Number(payload.required_amount_minor || 0) > 0
    ? formatByns(payload.required_amount_minor)
    : "";
  const rewardAmount = Number(payload.reward_minor || 0) > 0
    ? formatByns(payload.reward_minor)
    : "0";

  const rendered = renderReferralNotificationMessage({
    event: templateEvent,
    referralUsername: inviteeUsername,
    referralName: inviteeName,
    requiredAmount,
    rewardAmount,
  });

  if (rendered.ok) {
    return {
      skip: false,
      text: rendered.text,
      parseMode: rendered.parseMode,
    };
  }
  if (rendered.reason === "template_inactive_or_missing") {
    // Если шаблон существует в БД, но выключен админом — не отправляем.
    const existing = db
      .prepare("SELECT id, is_active FROM bot_status_templates WHERE event = ?")
      .get(templateEvent);
    if (existing && !existing.is_active) {
      return { skip: true, reason: "template_disabled" };
    }
  }
  return {
    skip: false,
    text: buildFallbackMessageText(row, payload, inviteeUsername, inviteeName),
    parseMode: undefined,
  };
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
        SELECT rn.*,
               c.telegram_id AS inviter_telegram_id,
               c.telegram_username AS inviter_username,
               ci.telegram_username AS invitee_username,
               ci.first_name AS invitee_first_name,
               ci.last_name AS invitee_last_name
        FROM referral_notifications rn
        JOIN customers c ON c.id = rn.inviter_customer_id
        LEFT JOIN customers ci ON ci.id = rn.invitee_customer_id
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

      const prepared = prepareNotificationPayload(row);
      if (prepared.skip) {
        db.prepare(`
          UPDATE referral_notifications
          SET status = 'sent',
              sent_at = DATETIME('now'),
              last_error = ?
          WHERE id = ?
        `).run(prepared.reason || "template_disabled", row.id);
        continue;
      }
      try {
        const res = await sender({
          chatId,
          text: prepared.text,
          parseMode: prepared.parseMode,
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
