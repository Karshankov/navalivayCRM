/**
 * Multi-Account GramJS Manager.
 *
 * Управляет пулом подключённых Telegram-аккаунтов (Map<accountId, AccountEntry>).
 * Каждый аккаунт имеет изолированный TelegramClient, свой прокси (опционально),
 * собственный rate-limiter, FloodWait-окно и кэш быстрых ответов Telegram Business.
 *
 * Если таблица tg_accounts пуста, но существует legacy-файл data/userbot.session,
 * он автоматически импортируется как аккаунт `acc_default` (is_default = 1),
 * обеспечивая 100% обратную совместимость с auto-notify и /send-message.
 */
import crypto from 'crypto';
import { TelegramClient } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import { db } from '../db.js';
import { loadSavedSession, redactSecrets } from './client.js';
import { createRateLimiter } from './rate-limiter.js';
import { decryptJson, decryptSecret, encryptJson, encryptSecret } from './session-crypto.js';

const SESSION_DEAD_PATTERNS = [
  /AUTH_KEY_UNREGISTERED/i,
  /AUTH_KEY_DUPLICATED/i,
  /SESSION_REVOKED/i,
  /SESSION_EXPIRED/i,
  /USER_DEACTIVATED/i,
];

export function looksLikeSessionDead(errorText) {
  if (!errorText) return false;
  const s = String(errorText);
  return SESSION_DEAD_PATTERNS.some((rx) => rx.test(s));
}

export function normalizeProxyConfig(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const ip = String(raw.ip || raw.host || '').trim();
  const port = Number(raw.port || 0);
  if (!ip || !Number.isFinite(port) || port <= 0 || port > 65535) return null;

  const type = String(raw.type || 'socks5').toLowerCase();
  if (type === 'mtproxy') {
    const secret = String(raw.secret || '').trim();
    if (!secret) return null;
    return { type: 'mtproxy', ip, port, secret };
  }
  const socksType = type === 'socks4' ? 4 : 5;
  const proxy = { type: socksType === 4 ? 'socks4' : 'socks5', socksType, ip, port };
  if (raw.username) proxy.username = String(raw.username);
  if (raw.password) proxy.password = String(raw.password);
  return proxy;
}

export function buildGramJsClient(sessionString = '', proxyConfig = null) {
  const apiId = Number(process.env.TELEGRAM_API_ID || 0);
  const apiHash = (process.env.TELEGRAM_API_HASH || '').trim();
  if (!apiId || !apiHash) {
    throw new Error('TELEGRAM_API_ID и TELEGRAM_API_HASH должны быть заданы в server/.env');
  }
  const opts = {
    connectionRetries: 5,
    retryDelay: 2000,
    autoReconnect: true,
    useWSS: false,
    deviceModel: 'NAVALIVAY CRM Messenger',
    systemVersion: 'Linux',
    appVersion: '2.0.0',
    langCode: 'ru',
    systemLangCode: 'ru',
  };
  const normalizedProxy = normalizeProxyConfig(proxyConfig);
  if (normalizedProxy) {
    if (normalizedProxy.type === 'mtproxy') {
      opts.proxy = {
        ip: normalizedProxy.ip,
        port: normalizedProxy.port,
        MTProxy: true,
        secret: normalizedProxy.secret,
      };
    } else {
      opts.proxy = {
        ip: normalizedProxy.ip,
        port: normalizedProxy.port,
        socksType: normalizedProxy.socksType,
        ...(normalizedProxy.username ? { username: normalizedProxy.username } : {}),
        ...(normalizedProxy.password ? { password: normalizedProxy.password } : {}),
      };
    }
  }
  return new TelegramClient(new StringSession(sessionString), apiId, apiHash, opts);
}

export function createAccountManager({ onAccountConnected = null, onAccountStatus = null } = {}) {
  const accounts = new Map(); // accountId -> entry

  const stmtUpdateStatus = db.prepare(`
    UPDATE tg_accounts
    SET status = ?, last_error = ?, updated_at = DATETIME('now')
    WHERE id = ?
  `);

  const stmtUpdateIdentity = db.prepare(`
    UPDATE tg_accounts
    SET telegram_user_id = ?, username = ?, first_name = ?, last_name = ?,
        phone = COALESCE(?, phone),
        label = CASE WHEN label = '' THEN COALESCE(?, label) ELSE label END,
        status = 'connected', last_error = NULL, updated_at = DATETIME('now')
    WHERE id = ?
  `);

  function setAccountStatus(accountId, status, lastError = null) {
    const entry = accounts.get(accountId);
    if (entry) {
      entry.status = status;
      entry.lastError = lastError;
    }
    try {
      stmtUpdateStatus.run(status, lastError ? String(lastError).slice(0, 500) : null, accountId);
    } catch {
      /* ignore */
    }
    if (typeof onAccountStatus === 'function') {
      onAccountStatus({ accountId, status, lastError });
    }
  }

  function ensureLegacyAccountImported() {
    const count = db.prepare(`SELECT COUNT(*) AS cnt FROM tg_accounts`).get()?.cnt || 0;
    if (count > 0) return;
    const legacySession = loadSavedSession();
    if (!legacySession) return;
    const encrypted = encryptSecret(legacySession);
    db.prepare(`
      INSERT OR IGNORE INTO tg_accounts (id, label, session_encrypted, status, is_default, is_active, sort_order)
      VALUES ('acc_default', 'Основной аккаунт', ?, 'disconnected', 1, 1, 0)
    `).run(encrypted);
    console.log('[messenger] Импортирована legacy-сессия userbot.session как acc_default');
  }

  async function connectAccountByRow(row) {
    if (!row || !row.id) return null;
    if (accounts.has(row.id)) {
      await disconnectAccount(row.id);
    }

    let sessionString = '';
    try {
      sessionString = decryptSecret(row.session_encrypted);
    } catch (err) {
      setAccountStatus(row.id, 'session_dead', `Ошибка расшифровки сессии: ${err.message}`);
      return null;
    }
    const proxy = decryptJson(row.proxy_encrypted);
    const client = buildGramJsClient(sessionString, proxy);

    const entry = {
      id: row.id,
      label: row.label || row.username || 'Telegram',
      isDefault: Number(row.is_default || 0) === 1,
      proxy,
      client,
      me: null,
      myUserId: row.telegram_user_id ? String(row.telegram_user_id) : null,
      status: 'connecting',
      lastError: null,
      floodWaitUntil: 0,
      rateLimitedDelay: createRateLimiter({ maxPerSecond: 1 }),
      quickRepliesCache: { items: null, expiresAt: 0 },
      stickersCache: { items: null, expiresAt: 0 },
      gifsCache: { items: null, expiresAt: 0 },
    };

    accounts.set(row.id, entry);
    setAccountStatus(row.id, 'connecting', null);

    try {
      await client.connect();
      const me = await client.getMe();
      entry.me = me;
      entry.myUserId = String(me.id);
      const displayName = [me.firstName, me.lastName].filter(Boolean).join(' ') || me.username || 'Telegram';
      if (!entry.label) entry.label = displayName;
      stmtUpdateIdentity.run(
        entry.myUserId,
        me.username || null,
        me.firstName || null,
        me.lastName || null,
        me.phone || null,
        displayName,
        row.id,
      );
      setAccountStatus(row.id, 'connected', null);
      console.log(`[messenger] Аккаунт ${row.id} подключён как @${me.username || me.firstName} (id=${entry.myUserId})`);
      if (typeof onAccountConnected === 'function') {
        void Promise.resolve(onAccountConnected(entry)).catch((err) => {
          console.error(`[messenger] onAccountConnected(${row.id}) error:`, redactSecrets(err?.message || err));
        });
      }
      return entry;
    } catch (err) {
      const errText = redactSecrets(err?.errorMessage || err?.message || String(err));
      const dead = looksLikeSessionDead(errText);
      setAccountStatus(row.id, dead ? 'session_dead' : 'disconnected', errText);
      console.error(`[messenger] Ошибка подключения аккаунта ${row.id}:`, errText);
      return entry;
    }
  }

  async function disconnectAccount(accountId) {
    const entry = accounts.get(accountId);
    if (!entry) return;
    accounts.delete(accountId);
    try {
      await entry.client.disconnect();
    } catch {
      /* ignore */
    }
    setAccountStatus(accountId, 'disconnected', null);
  }

  async function startAll({ skipIds = [] } = {}) {
    ensureLegacyAccountImported();
    const skip = new Set(skipIds);
    const rows = db.prepare(`
      SELECT * FROM tg_accounts
      WHERE is_active = 1
      ORDER BY is_default DESC, sort_order ASC, created_at ASC
    `).all();
    for (const row of rows) {
      if (skip.has(row.id)) continue;
      await connectAccountByRow(row);
    }
  }

  function attachExternalClient({ id = 'acc_default', client, me, label = 'Основной аккаунт' }) {
    if (!client || !me) return null;
    const tgUserId = String(me.id);
    const existing = db.prepare(`SELECT id FROM tg_accounts WHERE id = ? OR telegram_user_id = ?`).get(id, tgUserId);
    const accountId = existing?.id || id;
    const sessionString = client.session?.save?.() || '';
    const encryptedSession = sessionString ? encryptSecret(sessionString) : '';
    const displayName = [me.firstName, me.lastName].filter(Boolean).join(' ') || me.username || label;

    if (!existing && encryptedSession) {
      const hasDefault = db.prepare(`SELECT COUNT(*) AS cnt FROM tg_accounts WHERE is_default = 1 AND is_active = 1`).get()?.cnt || 0;
      db.prepare(`
        INSERT OR IGNORE INTO tg_accounts (
          id, label, telegram_user_id, username, first_name, last_name, phone,
          session_encrypted, status, is_default, is_active, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'connected', ?, 1, 0)
      `).run(
        accountId,
        displayName,
        tgUserId,
        me.username || null,
        me.firstName || null,
        me.lastName || null,
        me.phone || null,
        encryptedSession,
        hasDefault === 0 ? 1 : 0,
      );
    } else if (existing) {
      stmtUpdateIdentity.run(
        tgUserId,
        me.username || null,
        me.firstName || null,
        me.lastName || null,
        me.phone || null,
        displayName,
        accountId,
      );
    }

    const row = db.prepare(`SELECT * FROM tg_accounts WHERE id = ?`).get(accountId);
    const entry = {
      id: accountId,
      label: row?.label || displayName,
      isDefault: Number(row?.is_default ?? 1) === 1,
      proxy: null,
      client,
      me,
      myUserId: tgUserId,
      status: 'connected',
      lastError: null,
      floodWaitUntil: 0,
      rateLimitedDelay: createRateLimiter({ maxPerSecond: 1 }),
      quickRepliesCache: { items: null, expiresAt: 0 },
      stickersCache: { items: null, expiresAt: 0 },
      gifsCache: { items: null, expiresAt: 0 },
      external: true,
    };
    accounts.set(accountId, entry);
    if (typeof onAccountConnected === 'function') {
      void Promise.resolve(onAccountConnected(entry)).catch((err) => {
        console.error(`[messenger] onAccountConnected(${accountId}) error:`, redactSecrets(err?.message || err));
      });
    }
    return entry;
  }

  async function shutdownAll() {
    for (const id of [...accounts.keys()]) {
      await disconnectAccount(id);
    }
  }

  function registerAuthenticatedAccount({ sessionString, me, label = '', proxy = null, isDefault = false }) {
    const existingCount = db.prepare(`SELECT COUNT(*) AS cnt FROM tg_accounts WHERE is_active = 1`).get()?.cnt || 0;
    const makeDefault = isDefault || existingCount === 0 ? 1 : 0;

    // Если этот telegram_user_id уже был подключён — обновляем его сессию, не плодим дубли
    const tgUserId = me?.id ? String(me.id) : null;
    const existing = tgUserId
      ? db.prepare(`SELECT id FROM tg_accounts WHERE telegram_user_id = ?`).get(tgUserId)
      : null;

    const id = existing?.id || `acc_${crypto.randomBytes(6).toString('hex')}`;
    const displayName = label.trim()
      || [me?.firstName, me?.lastName].filter(Boolean).join(' ')
      || (me?.username ? `@${me.username}` : 'Telegram');
    const encryptedSession = encryptSecret(sessionString);
    const encryptedProxy = proxy ? encryptJson(normalizeProxyConfig(proxy)) : null;

    if (makeDefault) {
      db.prepare(`UPDATE tg_accounts SET is_default = 0`).run();
    }

    if (existing) {
      db.prepare(`
        UPDATE tg_accounts
        SET label = ?, username = ?, first_name = ?, last_name = ?, phone = COALESCE(?, phone),
            session_encrypted = ?, proxy_encrypted = ?, status = 'connecting', last_error = NULL,
            is_active = 1, is_default = CASE WHEN ? = 1 THEN 1 ELSE is_default END,
            updated_at = DATETIME('now')
        WHERE id = ?
      `).run(
        displayName,
        me?.username || null,
        me?.firstName || null,
        me?.lastName || null,
        me?.phone || null,
        encryptedSession,
        encryptedProxy,
        makeDefault,
        id,
      );
    } else {
      db.prepare(`
        INSERT INTO tg_accounts (
          id, label, telegram_user_id, username, first_name, last_name, phone,
          session_encrypted, proxy_encrypted, status, is_default, is_active, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'connecting', ?, 1, ?)
      `).run(
        id,
        displayName,
        tgUserId,
        me?.username || null,
        me?.firstName || null,
        me?.lastName || null,
        me?.phone || null,
        encryptedSession,
        encryptedProxy,
        makeDefault,
        existingCount,
      );
    }

    return db.prepare(`SELECT * FROM tg_accounts WHERE id = ?`).get(id);
  }

  function getAccount(accountId) {
    if (!accountId) return getDefaultAccount();
    return accounts.get(accountId) || null;
  }

  function getDefaultAccount() {
    for (const entry of accounts.values()) {
      if (entry.isDefault && entry.status === 'connected') return entry;
    }
    for (const entry of accounts.values()) {
      if (entry.status === 'connected') return entry;
    }
    for (const entry of accounts.values()) {
      return entry;
    }
    return null;
  }

  function listRuntimeAccounts() {
    const rows = db.prepare(`
      SELECT a.id, a.label, a.telegram_user_id, a.username, a.first_name, a.last_name,
             a.phone, a.avatar_path, a.status, a.last_error, a.is_default, a.is_active,
             a.proxy_encrypted, a.sort_order, a.created_at, a.updated_at,
             COALESCE((
               SELECT SUM(d.unread_count) FROM tg_dialogs d
               WHERE d.account_id = a.id AND d.is_archived = 0
             ), 0) AS unread_total
      FROM tg_accounts a
      WHERE a.is_active = 1
      ORDER BY a.is_default DESC, a.sort_order ASC, a.created_at ASC
    `).all();

    return rows.map((row) => {
      const runtime = accounts.get(row.id);
      const proxy = decryptJson(row.proxy_encrypted);
      return {
        id: row.id,
        label: row.label,
        telegram_user_id: row.telegram_user_id,
        username: row.username,
        first_name: row.first_name,
        last_name: row.last_name,
        phone: row.phone,
        avatar_path: row.avatar_path,
        status: runtime?.status || row.status,
        connected: Boolean(runtime?.client?.connected && runtime?.status === 'connected'),
        last_error: runtime?.lastError || row.last_error || null,
        flood_wait_until: runtime?.floodWaitUntil || 0,
        is_default: Number(row.is_default) === 1,
        has_proxy: Boolean(proxy),
        proxy_summary: proxy ? `${proxy.type}://${proxy.ip}:${proxy.port}` : null,
        unread_total: Number(row.unread_total || 0),
      };
    });
  }

  return {
    accounts,
    startAll,
    attachExternalClient,
    shutdownAll,
    connectAccountByRow,
    disconnectAccount,
    registerAuthenticatedAccount,
    getAccount,
    getDefaultAccount,
    listRuntimeAccounts,
    setAccountStatus,
  };
}
