import { db } from '../db.js';

const SETTINGS_KEYS = {
  active: 'emergency_lockdown_active',
  allowedUsers: 'emergency_lockdown_allowed_users',
  stopCommand: 'emergency_lockdown_stop_command',
  startCommand: 'emergency_lockdown_start_command',
  stopMessage: 'emergency_lockdown_stop_message',
  startMessage: 'emergency_lockdown_start_message',
  miniappNotice: 'emergency_lockdown_miniapp_notice',
  notifiedIds: 'emergency_lockdown_notified_ids',
  meta: 'emergency_lockdown_meta',
};

const DEFAULT_CONFIG = {
  active: false,
  allowed_users: [],
  stop_command: 'стоп',
  start_command: 'работаем',
  stop_message:
    'Магазин временно приостановил выдачу заказов. Ваш собранный заказ сохранён — мы сообщим, как только возобновим работу.',
  start_message:
    'Мы снова работаем! Ваш собранный заказ готов к выдаче, можете подходить или писать нам.',
  miniapp_notice: 'Ведутся технические работы. Магазин временно недоступен — скоро вернёмся!',
  meta: null,
};

// Короткий кэш статуса (400 мс), чтобы server-main.js почти мгновенно видел
// запись из процесса bot.js без лишних запросов к SQLite на каждый HTTP-запрос.
const ACTIVE_CACHE_TTL_MS = 400;
let activeCache = { value: false, expiresAt: 0 };

export function invalidateEmergencyLockdownCache() {
  activeCache = { value: false, expiresAt: 0 };
}

function getSetting(key) {
  try {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? row.value : null;
  } catch {
    return null;
  }
}

function setSetting(key, value) {
  db.prepare(
    `INSERT INTO settings (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, String(value ?? ''));
}

function parseJsonSafe(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * Нормализует запись оператора: числовой Telegram ID ('123456') или '@username' (в нижнем регистре).
 */
export function normalizeAllowedUserEntry(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  if (/^\d{4,20}$/.test(trimmed)) {
    return trimmed;
  }
  const withoutAt = trimmed.replace(/^@+/, '').trim().toLowerCase();
  if (/^[a-z0-9_]{3,64}$/i.test(withoutAt)) {
    return `@${withoutAt}`;
  }
  return null;
}

/**
 * Нормализует команду: убирает ведущий '/', лишние пробелы и приводит к нижнему регистру.
 */
export function normalizeCommandToken(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^\/+/, '')
    .replace(/@[a-z0-9_]+$/i, '')
    .trim()
    .toLowerCase();
  return cleaned;
}

export function isEmergencyLockdownActive({ bypassCache = false } = {}) {
  const now = Date.now();
  if (!bypassCache && now < activeCache.expiresAt) {
    return activeCache.value;
  }
  const raw = getSetting(SETTINGS_KEYS.active);
  const active = raw === '1' || raw === 'true';
  activeCache = { value: active, expiresAt: now + ACTIVE_CACHE_TTL_MS };
  return active;
}

export function getEmergencyLockdownConfig() {
  const active = isEmergencyLockdownActive({ bypassCache: true });
  const allowedRaw = parseJsonSafe(getSetting(SETTINGS_KEYS.allowedUsers), DEFAULT_CONFIG.allowed_users);
  const allowed_users = Array.isArray(allowedRaw)
    ? Array.from(new Set(allowedRaw.map(normalizeAllowedUserEntry).filter(Boolean)))
    : [];

  const stop_command = String(getSetting(SETTINGS_KEYS.stopCommand) || '').trim() || DEFAULT_CONFIG.stop_command;
  const start_command = String(getSetting(SETTINGS_KEYS.startCommand) || '').trim() || DEFAULT_CONFIG.start_command;
  const stop_message = getSetting(SETTINGS_KEYS.stopMessage) ?? DEFAULT_CONFIG.stop_message;
  const start_message = getSetting(SETTINGS_KEYS.startMessage) ?? DEFAULT_CONFIG.start_message;
  const miniapp_notice = getSetting(SETTINGS_KEYS.miniappNotice) ?? DEFAULT_CONFIG.miniapp_notice;
  const meta = parseJsonSafe(getSetting(SETTINGS_KEYS.meta), null);

  return {
    active,
    allowed_users,
    stop_command,
    start_command,
    stop_message,
    start_message,
    miniapp_notice,
    meta,
  };
}

export function saveEmergencyLockdownConfig(payload = {}) {
  const rawAllowed = Array.isArray(payload.allowed_users)
    ? payload.allowed_users
    : typeof payload.allowed_users === 'string'
      ? payload.allowed_users.split(/[\n,;]+/)
      : [];

  const allowed_users = Array.from(
    new Set(rawAllowed.map(normalizeAllowedUserEntry).filter(Boolean)),
  );

  const stopRaw = String(payload.stop_command ?? '').trim();
  const startRaw = String(payload.start_command ?? '').trim();
  const stopNorm = normalizeCommandToken(stopRaw);
  const startNorm = normalizeCommandToken(startRaw);

  if (!stopNorm) {
    const err = new Error('Укажите команду для включения блокировки');
    err.status = 400;
    throw err;
  }
  if (!startNorm) {
    const err = new Error('Укажите команду для выключения блокировки');
    err.status = 400;
    throw err;
  }
  if (stopNorm === startNorm) {
    const err = new Error('Команды блокировки и разблокировки не должны совпадать');
    err.status = 400;
    throw err;
  }
  if (stopNorm === 'start' || startNorm === 'start') {
    const err = new Error('Не используйте системную команду /start — укажите свою команду (например, «работаем»)');
    err.status = 400;
    throw err;
  }

  const stop_message = String(payload.stop_message ?? '').trim();
  const start_message = String(payload.start_message ?? '').trim();
  const miniapp_notice =
    String(payload.miniapp_notice ?? '').trim() || DEFAULT_CONFIG.miniapp_notice;

  const tx = db.transaction(() => {
    setSetting(SETTINGS_KEYS.allowedUsers, JSON.stringify(allowed_users));
    setSetting(SETTINGS_KEYS.stopCommand, stopRaw);
    setSetting(SETTINGS_KEYS.startCommand, startRaw);
    setSetting(SETTINGS_KEYS.stopMessage, stop_message);
    setSetting(SETTINGS_KEYS.startMessage, start_message);
    setSetting(SETTINGS_KEYS.miniappNotice, miniapp_notice);
  });
  tx();

  return getEmergencyLockdownConfig();
}

/**
 * Проверяет, имеет ли Telegram-пользователь право запускать команды рубильника.
 */
export function isAuthorizedLockdownActor(telegramUser, config = null) {
  if (!telegramUser) return false;
  const cfg = config || getEmergencyLockdownConfig();
  if (!cfg.allowed_users.length) return false;

  const idStr = telegramUser.id !== undefined && telegramUser.id !== null ? String(telegramUser.id).trim() : '';
  const usernameNorm = telegramUser.username
    ? `@${String(telegramUser.username).replace(/^@+/, '').trim().toLowerCase()}`
    : '';

  for (const entry of cfg.allowed_users) {
    if (idStr && entry === idStr) return true;
    if (usernameNorm && entry.toLowerCase() === usernameNorm) return true;
  }
  return false;
}

/**
 * Определяет, является ли текст сообщения командой рубильника ('stop' | 'start' | null).
 */
export function matchLockdownCommand(text, config = null) {
  const token = normalizeCommandToken(text);
  if (!token) return null;
  const cfg = config || getEmergencyLockdownConfig();
  const stopToken = normalizeCommandToken(cfg.stop_command);
  const startToken = normalizeCommandToken(cfg.start_command);
  if (stopToken && token === stopToken) return 'stop';
  if (startToken && token === startToken) return 'start';
  return null;
}

/**
 * Возвращает уникальные telegram_id клиентов, у которых сейчас есть собранный заказ (status = 'in_progress').
 */
export function getAssembledOrderCustomerTelegramIds() {
  const rows = db
    .prepare(
      `SELECT DISTINCT TRIM(c.telegram_id) AS tg_id
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       WHERE o.status = 'in_progress'
         AND COALESCE(o.archived, 0) = 0
         AND c.telegram_id IS NOT NULL
         AND TRIM(c.telegram_id) <> ''`,
    )
    .all();
  return rows
    .map((r) => String(r.tg_id || '').trim())
    .filter((id) => /^\d+$/.test(id));
}

export function activateEmergencyLockdown(actor = {}) {
  const cfg = getEmergencyLockdownConfig();
  const alreadyActive = cfg.active;
  const recipientIds = getAssembledOrderCustomerTelegramIds();
  const meta = {
    action: 'stop',
    updatedAt: new Date().toISOString(),
    triggeredById: actor?.id ? String(actor.id) : null,
    triggeredByUsername: actor?.username ? `@${String(actor.username).replace(/^@+/, '')}` : null,
    recipientCount: recipientIds.length,
  };

  const tx = db.transaction(() => {
    setSetting(SETTINGS_KEYS.active, '1');
    if (!alreadyActive) {
      setSetting(SETTINGS_KEYS.notifiedIds, JSON.stringify(recipientIds));
    } else {
      const prev = parseJsonSafe(getSetting(SETTINGS_KEYS.notifiedIds), []);
      const merged = Array.from(new Set([...(Array.isArray(prev) ? prev : []), ...recipientIds]));
      setSetting(SETTINGS_KEYS.notifiedIds, JSON.stringify(merged));
    }
    setSetting(SETTINGS_KEYS.meta, JSON.stringify(meta));
  });
  tx();
  invalidateEmergencyLockdownCache();

  return {
    alreadyActive,
    recipientIds,
    messageText: cfg.stop_message,
    meta,
  };
}

export function deactivateEmergencyLockdown(actor = {}) {
  const cfg = getEmergencyLockdownConfig();
  const wasActive = cfg.active;
  const savedNotified = parseJsonSafe(getSetting(SETTINGS_KEYS.notifiedIds), []);
  const currentAssembled = getAssembledOrderCustomerTelegramIds();
  const recipientIds = Array.from(
    new Set([
      ...(Array.isArray(savedNotified) ? savedNotified : []),
      ...currentAssembled,
    ]),
  ).filter((id) => /^\d+$/.test(String(id)));

  const meta = {
    action: 'start',
    updatedAt: new Date().toISOString(),
    triggeredById: actor?.id ? String(actor.id) : null,
    triggeredByUsername: actor?.username ? `@${String(actor.username).replace(/^@+/, '')}` : null,
    recipientCount: recipientIds.length,
  };

  const tx = db.transaction(() => {
    setSetting(SETTINGS_KEYS.active, '0');
    setSetting(SETTINGS_KEYS.notifiedIds, '[]');
    setSetting(SETTINGS_KEYS.meta, JSON.stringify(meta));
  });
  tx();
  invalidateEmergencyLockdownCache();

  return {
    wasActive,
    recipientIds,
    messageText: cfg.start_message,
    meta,
  };
}
