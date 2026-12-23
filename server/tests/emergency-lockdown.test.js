import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'navalivay-lockdown-test-'));
process.env.DATABASE_FILE = path.join(tmpDir, 'test.db');
process.env.NODE_ENV = 'test';

const { db, initDb } = await import('../db.js');
initDb();

const {
  saveEmergencyLockdownConfig,
  getEmergencyLockdownConfig,
  isEmergencyLockdownActive,
  isAuthorizedLockdownActor,
  matchLockdownCommand,
  activateEmergencyLockdown,
  deactivateEmergencyLockdown,
} = await import('../utils/emergency-lockdown.js');

const { authMiddleware, posAuthMiddleware } = await import('../auth.js');

test('emergency lockdown: config validation, actor auth, commands, and assembled order recipients', () => {
  const saved = saveEmergencyLockdownConfig({
    allowed_users: ['111222333', '@Boss_User', '  @SecondAdmin '],
    stop_command: 'Стоп',
    start_command: 'Поехали',
    stop_message: 'Временно закрыты',
    start_message: 'Снова открыты',
    miniapp_notice: 'Технические работы',
  });

  assert.deepEqual(saved.allowed_users, ['111222333', '@boss_user', '@secondadmin']);
  assert.equal(saved.active, false);

  // Authorized by numeric ID and by @username (case-insensitive)
  assert.equal(isAuthorizedLockdownActor({ id: 111222333, username: 'other' }, saved), true);
  assert.equal(isAuthorizedLockdownActor({ id: 999999999, username: 'BOSS_USER' }, saved), true);
  // Unauthorized outsider rejected
  assert.equal(isAuthorizedLockdownActor({ id: 555555555, username: 'random_client' }, saved), false);

  // Command matching (with or without leading slash, case-insensitive)
  assert.equal(matchLockdownCommand('стоп', saved), 'stop');
  assert.equal(matchLockdownCommand('/СТОП', saved), 'stop');
  assert.equal(matchLockdownCommand('/поехали@navalivay_bot', saved), 'start');
  assert.equal(matchLockdownCommand('привет', saved), null);

  // Reject identical commands or /start
  assert.throws(() => saveEmergencyLockdownConfig({ stop_command: 'стоп', start_command: 'стоп' }));
  assert.throws(() => saveEmergencyLockdownConfig({ stop_command: 'стоп', start_command: '/start' }));

  // Seed customers & orders: only status = 'in_progress' should be notified
  db.prepare(`
    INSERT INTO customers (id, telegram_id, telegram_username, first_name)
    VALUES
      ('c1', '100001', 'u1', 'One'),
      ('c2', '100002', 'u2', 'Two'),
      ('c3', '100003', 'u3', 'Three')
  `).run();

  db.prepare(`
    INSERT INTO orders (id, order_number, customer_id, status, total_amount, final_amount, archived)
    VALUES
      ('o1', 1001, 'c1', 'in_progress', 25, 25, 0),
      ('o2', 1002, 'c1', 'in_progress', 30, 30, 0),
      ('o3', 1003, 'c2', 'new', 20, 20, 0),
      ('o4', 1004, 'c3', 'completed', 40, 40, 0)
  `).run();

  // Activate lockdown
  const stopRes = activateEmergencyLockdown({ id: 111222333, username: 'boss_user' });
  assert.equal(stopRes.alreadyActive, false);
  assert.deepEqual(stopRes.recipientIds, ['100001']);
  assert.equal(stopRes.messageText, 'Временно закрыты');
  assert.equal(isEmergencyLockdownActive({ bypassCache: true }), true);

  // Verify authMiddleware and posAuthMiddleware both reject with 503 emergency_lockdown
  let authStatus = null;
  let authBody = null;
  authMiddleware(
    { method: 'GET', path: '/api/admin/orders', headers: {}, cookies: {} },
    {
      status(code) {
        authStatus = code;
        return { json(body) { authBody = body; } };
      },
    },
    () => {
      assert.fail('authMiddleware must not call next() during lockdown');
    },
  );
  assert.equal(authStatus, 503);
  assert.equal(authBody?.error, 'emergency_lockdown');

  // Verify posAuthMiddleware stays operational during lockdown (returns 401 without token, NOT 503)
  let posStatus = null;
  posAuthMiddleware(
    { method: 'GET', path: '/api/admin/pos/catalog', headers: {}, cookies: {} },
    {
      status(code) {
        posStatus = code;
        return { json() {} };
      },
    },
    () => {
      assert.fail('posAuthMiddleware requires a valid POS token');
    },
  );
  assert.equal(posStatus, 401);

  // Deactivate lockdown -> notifies the saved recipient list and clears active flag
  const startRes = deactivateEmergencyLockdown({ id: 111222333, username: 'boss_user' });
  assert.equal(startRes.wasActive, true);
  assert.deepEqual(startRes.recipientIds, ['100001']);
  assert.equal(startRes.messageText, 'Снова открыты');
  assert.equal(isEmergencyLockdownActive({ bypassCache: true }), false);
  assert.equal(getEmergencyLockdownConfig().active, false);
});
