import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {
  assertEnvironmentIsolation,
  isBetaEnv,
  resolveBaseUrl,
  resolveCookieNames,
  resolveTelegramBotUsername,
} from '../utils/env-config.js';
import { migrateBetaAccess } from '../migrations/add_beta_access.js';
import {
  addBetaTester,
  assertOutgoingRecipientAllowed,
  isBetaTesterAllowed,
  listRecentBlockedBetaSends,
  removeBetaTester,
  seedBetaTestersFromEnv,
} from '../utils/beta-guard.js';

function validBetaEnv(overrides = {}) {
  return {
    NODE_ENV: 'production',
    APP_ENV: 'beta',
    BASE_URL: 'https://beta.navalivay.store',
    DATABASE_FILE: '/var/www/NAVALIVAY-BETA/shared/data/navalivay.db',
    ADMIN_CONFIG: '/var/www/NAVALIVAY-BETA/shared/secrets/admin.json',
    SESSION_SECRET: 'b'.repeat(40),
    STAFF_PIN_PEPPER: 'p'.repeat(40),
    BETA_ALLOWED_TELEGRAM_IDS: '2035055116,5000670859',
    TELEGRAM_BOT_USERNAME: 'navalivay_beta_bot',
    ALLOW_TEST_TELEGRAM_AUTH: '0',
    ALLOW_INSECURE_TELEGRAM_AUTH: '0',
    ...overrides,
  };
}

test('assertEnvironmentIsolation passes for valid BETA config', () => {
  const res = assertEnvironmentIsolation({ env: validBetaEnv() });
  assert.equal(res.appEnv, 'beta');
  assert.deepEqual(res.allowedIds, ['2035055116', '5000670859']);
});

test('assertEnvironmentIsolation blocks production DB path, prod host, auth bypass, and empty allowlist', () => {
  assert.throws(
    () =>
      assertEnvironmentIsolation({
        env: validBetaEnv({ DATABASE_FILE: '/var/www/NAVALIVAY/server/data/navalivay.db' }),
      }),
    /production path/,
  );

  assert.throws(
    () =>
      assertEnvironmentIsolation({
        env: validBetaEnv({ BASE_URL: 'https://navalivay.store' }),
      }),
    /production host/,
  );

  assert.throws(
    () =>
      assertEnvironmentIsolation({
        env: validBetaEnv({ ALLOW_TEST_TELEGRAM_AUTH: '1' }),
      }),
    /ALLOW_TEST_TELEGRAM_AUTH=1/,
  );

  assert.throws(
    () =>
      assertEnvironmentIsolation({
        env: validBetaEnv({ BETA_ALLOWED_TELEGRAM_IDS: '' }),
      }),
    /BETA_ALLOWED_TELEGRAM_IDS/,
  );

  assert.throws(
    () =>
      assertEnvironmentIsolation({
        env: validBetaEnv({ TELEGRAM_BOT_USERNAME: 'navalivay_bot' }),
      }),
    /production bot/,
  );
});

test('cookie names, base URL, and bot username are isolated in BETA', () => {
  const betaEnv = validBetaEnv();
  assert.equal(isBetaEnv(betaEnv), true);
  assert.equal(resolveBaseUrl(betaEnv), 'https://beta.navalivay.store');
  assert.equal(resolveTelegramBotUsername(betaEnv), 'navalivay_beta_bot');
  assert.deepEqual(resolveCookieNames(betaEnv), {
    admin: 'navalivay_beta',
    pos: 'navalivay_beta_pos',
  });

  const prodEnv = { NODE_ENV: 'production', APP_ENV: 'production' };
  assert.equal(isBetaEnv(prodEnv), false);
  assert.deepEqual(resolveCookieNames(prodEnv), {
    admin: 'navalivay',
    pos: 'navalivay_pos',
  });
});

test('beta-guard enforces fail-closed tester allowlist and outgoing whitelist', () => {
  const db = new Database(':memory:');
  migrateBetaAccess(db);

  const envDisabled = validBetaEnv({ BETA_OUTGOING_ENABLED: '0' });
  seedBetaTestersFromEnv(db, envDisabled);

  // Allowed tester check
  assert.equal(isBetaTesterAllowed('2035055116', { db, env: envDisabled }), true);
  assert.equal(isBetaTesterAllowed('5000670859', { db, env: envDisabled }), true);
  assert.equal(isBetaTesterAllowed('999999999', { db, env: envDisabled }), false);
  assert.equal(isBetaTesterAllowed('', { db, env: envDisabled }), false);

  // Outgoing blocked globally when BETA_OUTGOING_ENABLED=0
  const disabledRes = assertOutgoingRecipientAllowed('2035055116', {
    db,
    env: envDisabled,
    channel: 'userbot_client',
    context: 'test_disabled',
  });
  assert.equal(disabledRes.allowed, false);
  assert.equal(disabledRes.reason, 'beta_outgoing_disabled');

  // Outgoing enabled: whitelisted allowed, unknown blocked & logged
  const envEnabled = validBetaEnv({ BETA_OUTGOING_ENABLED: '1' });
  const allowedRes = assertOutgoingRecipientAllowed('2035055116', {
    db,
    env: envEnabled,
    channel: 'userbot_client',
    context: 'test_allowed',
  });
  assert.equal(allowedRes.allowed, true);

  const blockedRes = assertOutgoingRecipientAllowed('123456789', {
    db,
    env: envEnabled,
    channel: 'auto_notify',
    context: 'order_123',
  });
  assert.equal(blockedRes.allowed, false);
  assert.equal(blockedRes.reason, 'recipient_not_in_beta_whitelist');

  // Dynamic tester add & remove
  addBetaTester(db, { telegramId: '777888999', label: 'QA', allowOutgoing: true });
  assert.equal(isBetaTesterAllowed('777888999', { db, env: envEnabled }), true);
  assert.equal(
    assertOutgoingRecipientAllowed('777888999', { db, env: envEnabled, channel: 'test' }).allowed,
    true,
  );

  // Cannot remove env-pinned tester
  assert.throws(() => removeBetaTester(db, '2035055116', envEnabled));
  removeBetaTester(db, '777888999', envEnabled);
  assert.equal(isBetaTesterAllowed('777888999', { db, env: envEnabled }), false);

  const logs = listRecentBlockedBetaSends(db, 10);
  assert.equal(logs.length, 2);
  assert.equal(logs[0].recipient_telegram_id, '123456789');
  db.close();
});
