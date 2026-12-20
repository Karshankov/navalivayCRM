import crypto from 'crypto';
import { isBetaEnv, parseTelegramIdList } from './env-config.js';

function normalizeTelegramId(value) {
  const str = String(value ?? '').trim();
  return /^\d+$/.test(str) ? str : '';
}

export function getEnvAllowedTesterIds(env = process.env) {
  return new Set(parseTelegramIdList(env.BETA_ALLOWED_TELEGRAM_IDS));
}

export function getEnvAllowedOutgoingIds(env = process.env) {
  const explicit = parseTelegramIdList(env.BETA_ALLOWED_OUTGOING_IDS);
  if (explicit.length > 0) return new Set(explicit);
  return getEnvAllowedTesterIds(env);
}

export function isBetaOutgoingEnabled(env = process.env) {
  if (!isBetaEnv(env)) return true;
  return String(env.BETA_OUTGOING_ENABLED || '0').trim() === '1';
}

export function seedBetaTestersFromEnv(db, env = process.env) {
  if (!db) return;
  const ids = parseTelegramIdList(env.BETA_ALLOWED_TELEGRAM_IDS);
  if (ids.length === 0) return;

  const outgoingSet = getEnvAllowedOutgoingIds(env);
  const upsert = db.prepare(`
    INSERT INTO beta_testers (id, telegram_id, label, role, allow_outgoing, active, added_by)
    VALUES (?, ?, ?, 'tester', ?, 1, 'env')
    ON CONFLICT(telegram_id) DO UPDATE SET
      active = 1,
      allow_outgoing = MAX(beta_testers.allow_outgoing, excluded.allow_outgoing),
      updated_at = datetime('now')
  `);

  const tx = db.transaction((list) => {
    for (const tgId of list) {
      upsert.run(
        `bt_${crypto.randomBytes(6).toString('hex')}`,
        tgId,
        `Tester ${tgId}`,
        outgoingSet.has(tgId) ? 1 : 0,
      );
    }
  });
  tx(ids);
}

export function listBetaTesters(db) {
  if (!db) return [];
  try {
    return db
      .prepare(
        `SELECT id, telegram_id, label, role, allow_outgoing, active, added_by, created_at, updated_at
         FROM beta_testers
         ORDER BY created_at ASC`,
      )
      .all();
  } catch {
    return [];
  }
}

export function addBetaTester(db, { telegramId, label = '', role = 'tester', allowOutgoing = true, addedBy = 'admin' }) {
  const normalized = normalizeTelegramId(telegramId);
  if (!normalized) {
    const err = new Error('Некорректный Telegram ID');
    err.status = 400;
    throw err;
  }
  const cleanRole = ['owner', 'manager', 'tester'].includes(String(role)) ? String(role) : 'tester';
  const cleanLabel = String(label || '').trim().slice(0, 80) || `Tester ${normalized}`;
  const id = `bt_${crypto.randomBytes(6).toString('hex')}`;

  db.prepare(`
    INSERT INTO beta_testers (id, telegram_id, label, role, allow_outgoing, active, added_by)
    VALUES (?, ?, ?, ?, ?, 1, ?)
    ON CONFLICT(telegram_id) DO UPDATE SET
      label = COALESCE(NULLIF(excluded.label, ''), beta_testers.label),
      role = excluded.role,
      allow_outgoing = excluded.allow_outgoing,
      active = 1,
      updated_at = datetime('now')
  `).run(id, normalized, cleanLabel, cleanRole, allowOutgoing ? 1 : 0, String(addedBy || 'admin'));

  return db.prepare('SELECT * FROM beta_testers WHERE telegram_id = ?').get(normalized);
}

export function removeBetaTester(db, telegramId, env = process.env) {
  const normalized = normalizeTelegramId(telegramId);
  if (!normalized) return { deleted: false };
  const envIds = getEnvAllowedTesterIds(env);
  if (envIds.has(normalized)) {
    const err = new Error('Нельзя удалить тестировщика, закреплённого в BETA_ALLOWED_TELEGRAM_IDS');
    err.status = 400;
    throw err;
  }
  const res = db.prepare('DELETE FROM beta_testers WHERE telegram_id = ?').run(normalized);
  return { deleted: res.changes > 0 };
}

export function isBetaTesterAllowed(telegramId, { db = null, env = process.env } = {}) {
  if (!isBetaEnv(env)) return true;

  const normalized = normalizeTelegramId(telegramId);
  if (!normalized) return false;

  const envIds = getEnvAllowedTesterIds(env);
  if (envIds.has(normalized)) return true;

  if (db) {
    try {
      const row = db
        .prepare('SELECT active FROM beta_testers WHERE telegram_id = ? LIMIT 1')
        .get(normalized);
      if (row && Number(row.active) === 1) return true;
    } catch {
      return false;
    }
  }

  return false;
}

export function logBlockedBetaSend(db, { channel, recipientTelegramId, reason, context = '' }) {
  const safeId = normalizeTelegramId(recipientTelegramId) || 'unknown';
  const safeChannel = String(channel || 'unknown').slice(0, 40);
  const safeReason = String(reason || 'blocked').slice(0, 80);
  const safeContext = String(context || '').slice(0, 120);

  console.warn(
    `[BETA-GUARD] Outgoing blocked channel=${safeChannel} recipient=${safeId} reason=${safeReason}${safeContext ? ` context=${safeContext}` : ''}`,
  );

  if (!db) return;
  try {
    db.prepare(
      `INSERT INTO beta_blocked_sends_log (channel, recipient_telegram_id, reason, context)
       VALUES (?, ?, ?, ?)`,
    ).run(safeChannel, safeId, safeReason, safeContext);
  } catch {
    // Do not throw if logging table isn't ready yet
  }
}

export function assertOutgoingRecipientAllowed(
  recipientTelegramId,
  { db = null, env = process.env, channel = 'unknown', context = '' } = {},
) {
  if (!isBetaEnv(env)) {
    return { allowed: true };
  }

  if (!isBetaOutgoingEnabled(env)) {
    logBlockedBetaSend(db, {
      channel,
      recipientTelegramId,
      reason: 'beta_outgoing_disabled',
      context,
    });
    return { allowed: false, reason: 'beta_outgoing_disabled' };
  }

  const normalized = normalizeTelegramId(recipientTelegramId);
  if (!normalized) {
    logBlockedBetaSend(db, {
      channel,
      recipientTelegramId,
      reason: 'missing_or_invalid_recipient_id',
      context,
    });
    return { allowed: false, reason: 'missing_or_invalid_recipient_id' };
  }

  const envOutgoing = getEnvAllowedOutgoingIds(env);
  if (envOutgoing.has(normalized)) {
    return { allowed: true };
  }

  if (db) {
    try {
      const row = db
        .prepare('SELECT active, allow_outgoing FROM beta_testers WHERE telegram_id = ? LIMIT 1')
        .get(normalized);
      if (row && Number(row.active) === 1 && Number(row.allow_outgoing) === 1) {
        return { allowed: true };
      }
    } catch {
      // fall through to deny
    }
  }

  logBlockedBetaSend(db, {
    channel,
    recipientTelegramId: normalized,
    reason: 'recipient_not_in_beta_whitelist',
    context,
  });
  return { allowed: false, reason: 'recipient_not_in_beta_whitelist' };
}

export function listRecentBlockedBetaSends(db, limit = 50) {
  if (!db) return [];
  try {
    return db
      .prepare(
        `SELECT id, channel, recipient_telegram_id, reason, context, created_at
         FROM beta_blocked_sends_log
         ORDER BY id DESC
         LIMIT ?`,
      )
      .all(Math.max(1, Math.min(200, Number(limit) || 50)));
  } catch {
    return [];
  }
}
