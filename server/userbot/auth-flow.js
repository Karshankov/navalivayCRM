/**
 * In-CRM авторизация Telegram-аккаунтов для мульти-аккаунта:
 *   1. QR-код (auth.ExportLoginToken — как в Telegram Web, с авто-обновлением токена)
 *   2. Телефон + SMS-код (резервный способ)
 *   3. Облачный пароль 2FA (общий шаг для обоих способов)
 */
import crypto from 'crypto';
import { Api } from 'telegram';
import { computeCheck } from 'telegram/Password.js';
import { buildGramJsClient, normalizeProxyConfig } from './account-manager.js';
import { redactSecrets } from './client.js';

const AUTH_TTL_MS = 5 * 60 * 1000;

export function createAuthFlowManager(accountManager) {
  const sessions = new Map(); // authId -> { id, mode, client, label, proxy, status, ... }

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [id, sess] of sessions.entries()) {
      if (now - sess.createdAt > AUTH_TTL_MS) {
        void destroySession(id);
      }
    }
  }, 30_000);
  cleanupTimer.unref?.();

  async function destroySession(authId) {
    const sess = sessions.get(authId);
    if (!sess) return;
    sessions.delete(authId);
    if (sess.pollTimer) clearTimeout(sess.pollTimer);
    if (!sess.completed && sess.client) {
      try {
        await sess.client.disconnect();
      } catch {
        /* ignore */
      }
    }
  }

  async function finalizeLogin(sess) {
    const me = await sess.client.getMe();
    const sessionString = sess.client.session.save();
    sess.completed = true;
    try {
      await sess.client.disconnect();
    } catch {
      /* ignore */
    }
    const row = accountManager.registerAuthenticatedAccount({
      sessionString,
      me,
      label: sess.label || '',
      proxy: sess.proxy,
      isDefault: Boolean(sess.isDefault),
    });
    await accountManager.connectAccountByRow(row);
    sess.status = 'authorized';
    sess.accountId = row.id;
    sess.account = {
      id: row.id,
      label: row.label,
      username: me?.username || null,
      first_name: me?.firstName || null,
    };
    return sess.account;
  }

  async function exportNextQrToken(sess) {
    const apiId = Number(process.env.TELEGRAM_API_ID || 0);
    const apiHash = (process.env.TELEGRAM_API_HASH || '').trim();
    const res = await sess.client.invoke(
      new Api.auth.ExportLoginToken({
        apiId,
        apiHash,
        exceptIds: [],
      }),
    );

    if (res instanceof Api.auth.LoginTokenSuccess) {
      await finalizeLogin(sess);
      return;
    }

    if (res instanceof Api.auth.LoginTokenMigrateTo) {
      await sess.client._switchDC(res.dcId);
      const imported = await sess.client.invoke(
        new Api.auth.ImportLoginToken({ token: res.token }),
      );
      if (imported instanceof Api.auth.LoginTokenSuccess) {
        await finalizeLogin(sess);
        return;
      }
    }

    if (res instanceof Api.auth.LoginToken) {
      const b64 = Buffer.from(res.token).toString('base64url');
      sess.qrUrl = `tg://login?token=${b64}`;
      sess.qrExpiresAt = Number(res.expires) * 1000;
      sess.status = 'pending_qr';
    }
  }

  async function startQrLogin({ label = '', proxy = null, isDefault = false } = {}) {
    const authId = `qr_${crypto.randomBytes(8).toString('hex')}`;
    const normalizedProxy = normalizeProxyConfig(proxy);
    const client = buildGramJsClient('', normalizedProxy);

    const sess = {
      id: authId,
      mode: 'qr',
      client,
      label: String(label || '').trim(),
      proxy: normalizedProxy,
      isDefault,
      status: 'initializing',
      qrUrl: null,
      qrExpiresAt: 0,
      error: null,
      accountId: null,
      account: null,
      completed: false,
      createdAt: Date.now(),
      pollTimer: null,
    };
    sessions.set(authId, sess);

    try {
      await client.connect();
      await exportNextQrToken(sess);

      // Слушаем UpdateLoginToken от Telegram — срабатывает сразу после сканирования QR
      client.addEventHandler(async (update) => {
        if (sess.completed || sess.status === 'need_2fa') return;
        if (update?.className === 'UpdateLoginToken') {
          try {
            await exportNextQrToken(sess);
          } catch (err) {
            const msg = String(err?.errorMessage || err?.message || err);
            if (/SESSION_PASSWORD_NEEDED/i.test(msg)) {
              sess.status = 'need_2fa';
              sess.error = null;
            } else {
              sess.status = 'error';
              sess.error = redactSecrets(msg);
            }
          }
        }
      });

      return getAuthStatus(authId);
    } catch (err) {
      const msg = redactSecrets(err?.errorMessage || err?.message || String(err));
      sess.status = 'error';
      sess.error = msg;
      throw Object.assign(new Error(msg), { status: 400 });
    }
  }

  async function getAuthStatus(authId) {
    const sess = sessions.get(authId);
    if (!sess) {
      return { ok: false, status: 'expired', error: 'Сессия авторизации истекла' };
    }
    // Если QR-токен истёк — тихо обновляем его
    if (
      sess.mode === 'qr'
      && sess.status === 'pending_qr'
      && sess.qrExpiresAt > 0
      && Date.now() >= sess.qrExpiresAt - 3000
    ) {
      try {
        await exportNextQrToken(sess);
      } catch (err) {
        const msg = String(err?.errorMessage || err?.message || err);
        if (/SESSION_PASSWORD_NEEDED/i.test(msg)) {
          sess.status = 'need_2fa';
        } else {
          sess.status = 'error';
          sess.error = redactSecrets(msg);
        }
      }
    }
    return {
      ok: true,
      authId: sess.id,
      mode: sess.mode,
      status: sess.status,
      qrUrl: sess.qrUrl,
      qrExpiresAt: sess.qrExpiresAt,
      accountId: sess.accountId,
      account: sess.account,
      error: sess.error,
    };
  }

  async function startPhoneLogin({ phone, label = '', proxy = null, isDefault = false } = {}) {
    const cleanPhone = String(phone || '').trim();
    if (!/^\+?\d{9,16}$/.test(cleanPhone)) {
      throw Object.assign(new Error('Введите корректный номер телефона (например, +375...)'), { status: 400 });
    }
    const authId = `ph_${crypto.randomBytes(8).toString('hex')}`;
    const normalizedProxy = normalizeProxyConfig(proxy);
    const client = buildGramJsClient('', normalizedProxy);

    const sess = {
      id: authId,
      mode: 'phone',
      phone: cleanPhone,
      phoneCodeHash: null,
      client,
      label: String(label || '').trim(),
      proxy: normalizedProxy,
      isDefault,
      status: 'initializing',
      error: null,
      accountId: null,
      account: null,
      completed: false,
      createdAt: Date.now(),
    };
    sessions.set(authId, sess);

    try {
      await client.connect();
      const apiId = Number(process.env.TELEGRAM_API_ID || 0);
      const apiHash = (process.env.TELEGRAM_API_HASH || '').trim();
      const sent = await client.invoke(
        new Api.auth.SendCode({
          phoneNumber: cleanPhone,
          apiId,
          apiHash,
          settings: new Api.CodeSettings({}),
        }),
      );
      sess.phoneCodeHash = sent.phoneCodeHash;
      sess.status = 'need_code';
      return getAuthStatus(authId);
    } catch (err) {
      const msg = redactSecrets(err?.errorMessage || err?.message || String(err));
      sess.status = 'error';
      sess.error = msg;
      await destroySession(authId);
      throw Object.assign(new Error(msg), { status: 400 });
    }
  }

  async function verifyPhoneCode(authId, code) {
    const sess = sessions.get(authId);
    if (!sess || sess.mode !== 'phone') {
      throw Object.assign(new Error('Сессия авторизации не найдена или истекла'), { status: 404 });
    }
    const cleanCode = String(code || '').replace(/\s+/g, '');
    if (!cleanCode) {
      throw Object.assign(new Error('Введите код из Telegram'), { status: 400 });
    }
    try {
      await sess.client.invoke(
        new Api.auth.SignIn({
          phoneNumber: sess.phone,
          phoneCodeHash: sess.phoneCodeHash,
          phoneCode: cleanCode,
        }),
      );
      await finalizeLogin(sess);
      return getAuthStatus(authId);
    } catch (err) {
      const msg = String(err?.errorMessage || err?.message || err);
      if (/SESSION_PASSWORD_NEEDED/i.test(msg)) {
        sess.status = 'need_2fa';
        sess.error = null;
        return getAuthStatus(authId);
      }
      throw Object.assign(new Error(redactSecrets(msg)), { status: 400 });
    }
  }

  async function submit2faPassword(authId, password) {
    const sess = sessions.get(authId);
    if (!sess) {
      throw Object.assign(new Error('Сессия авторизации не найдена или истекла'), { status: 404 });
    }
    if (!password) {
      throw Object.assign(new Error('Введите облачный пароль (2FA)'), { status: 400 });
    }
    try {
      const pwdInfo = await sess.client.invoke(new Api.account.GetPassword());
      const check = await computeCheck(pwdInfo, String(password));
      await sess.client.invoke(new Api.auth.CheckPassword({ password: check }));
      await finalizeLogin(sess);
      return getAuthStatus(authId);
    } catch (err) {
      const msg = redactSecrets(err?.errorMessage || err?.message || String(err));
      throw Object.assign(new Error(msg), { status: 400 });
    }
  }

  return {
    startQrLogin,
    getAuthStatus,
    startPhoneLogin,
    verifyPhoneCode,
    submit2faPassword,
    destroySession,
  };
}
