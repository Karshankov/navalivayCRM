/**
 * Движок автоматизаций встроенного Telegram-клиента CRM:
 *  - off_hours: автоответ в нерабочее время (Europe/Minsk, с cooldown)
 *  - keyword_tag: автоматическая простановка CRM-тега по ключевым словам
 *  - keyword_reply: автоответ по ключевым словам (с cooldown)
 */
import { assertOutgoingRecipientAllowed } from '../utils/beta-guard.js';

function parseHhMm(str, fallbackMinutes) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(str || '').trim());
  if (!m) return fallbackMinutes;
  const h = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  return h * 60 + min;
}

export function getMinskMinutesOfDay(date = new Date()) {
  // Минск круглогодично UTC+3
  const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes();
  return (utcMinutes + 180) % 1440;
}

export function isOutsideWorkingHours(workStart = '10:30', workEnd = '21:00', now = new Date()) {
  const start = parseHhMm(workStart, 10 * 60 + 30);
  const end = parseHhMm(workEnd, 21 * 60);
  const current = getMinskMinutesOfDay(now);
  if (start < end) {
    return current < start || current >= end;
  }
  // Ночной график (например 22:00 - 06:00)
  return current >= end && current < start;
}

function hasRecentRun(db, ruleId, peerId, cooldownHours) {
  const hours = Math.max(0, Number(cooldownHours) || 0);
  if (hours <= 0) return false;
  const row = db.prepare(`
    SELECT id FROM tg_automation_runs
    WHERE rule_id = ? AND peer_id = ?
      AND created_at >= DATETIME('now', ?)
    LIMIT 1
  `).get(ruleId, String(peerId), `-${hours} hours`);
  return Boolean(row);
}

function logRun(db, ruleId, accountId, peerId, actionSummary) {
  db.prepare(`
    INSERT INTO tg_automation_runs (rule_id, account_id, peer_id, action_summary)
    VALUES (?, ?, ?, ?)
  `).run(ruleId, accountId || null, String(peerId), String(actionSummary || ''));
}

function matchesKeywords(text, keywords) {
  const lower = String(text || '').toLowerCase();
  if (!lower || !Array.isArray(keywords) || !keywords.length) return false;
  return keywords.some((kw) => {
    const clean = String(kw || '').trim().toLowerCase();
    return clean.length > 0 && lower.includes(clean);
  });
}

export async function evaluateIncomingAutomations({
  accountEntry,
  peerId,
  text,
  db,
  sendReply,
  onDialogUpdated,
}) {
  if (!db || !peerId) return;
  let rules = [];
  try {
    rules = db.prepare(`
      SELECT * FROM tg_automations
      WHERE is_enabled = 1
        AND (account_id IS NULL OR account_id = '' OR account_id = ?)
    `).all(accountEntry?.id || '');
  } catch {
    return;
  }

  for (const rule of rules) {
    let cfg = {};
    try {
      cfg = rule.config_json ? JSON.parse(rule.config_json) : {};
    } catch {
      cfg = {};
    }

    try {
      if (rule.trigger_type === 'keyword_tag') {
        if (!cfg.tagId || !matchesKeywords(text, cfg.keywords)) continue;
        const result = db.prepare(
          `INSERT OR IGNORE INTO tg_dialog_tags (account_id, peer_id, tag_id) VALUES (?, ?, ?)`,
        ).run(accountEntry.id, String(peerId), String(cfg.tagId));
        if (result.changes > 0) {
          logRun(db, rule.id, accountEntry.id, peerId, `tag:${cfg.tagId}`);
          if (typeof onDialogUpdated === 'function') {
            onDialogUpdated(accountEntry.id, String(peerId));
          }
        }
        continue;
      }

      if (rule.trigger_type === 'off_hours') {
        const replyText = String(cfg.replyText || '').trim();
        if (!replyText) continue;
        if (!isOutsideWorkingHours(cfg.workStart, cfg.workEnd)) continue;
        if (hasRecentRun(db, rule.id, peerId, cfg.cooldownHours ?? 6)) continue;
        assertOutgoingRecipientAllowed(String(peerId), { db });
        await sendReply(replyText);
        logRun(db, rule.id, accountEntry.id, peerId, 'off_hours_reply');
        continue;
      }

      if (rule.trigger_type === 'keyword_reply') {
        const replyText = String(cfg.replyText || '').trim();
        if (!replyText || !matchesKeywords(text, cfg.keywords)) continue;
        if (hasRecentRun(db, rule.id, peerId, cfg.cooldownHours ?? 4)) continue;
        assertOutgoingRecipientAllowed(String(peerId), { db });
        await sendReply(replyText);
        logRun(db, rule.id, accountEntry.id, peerId, 'keyword_reply');
      }
    } catch (err) {
      console.warn(`[messenger:automation] rule ${rule.id} skipped:`, err?.message || err);
    }
  }
}
