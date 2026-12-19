import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import express from 'express';
import { telegramHeaders } from './helpers/telegram-auth.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onboarding-flags-test-'));
process.env.DATABASE_FILE = path.join(tmpDir, 'test.db');
process.env.BOT_TOKEN = 'test-bot-token';
process.env.NODE_ENV = 'test';

const { db, initDb } = await import('../db.js');
initDb();

const { publicRouter } = await import('../routes/public.js');

const app = express();
app.use(express.json());
app.use(publicRouter);

const server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

function devHeaders(telegramId, username) {
  return {
    'Content-Type': 'application/json',
    ...telegramHeaders({ telegram_id: String(telegramId), telegram_username: String(username) }),
  };
}

test('onboarding_flags: unseen by default, persisted by POST /api/onboarding/seen, idempotent', async () => {
  const tgId = '777001';

  const rowBefore = db
    .prepare("SELECT * FROM onboarding_flags WHERE telegram_id = ? AND flag_key = 'gestures_v2'")
    .get(tgId);
  assert.equal(rowBefore, undefined);

  const invalidRes = await fetch(`${baseUrl}/api/onboarding/seen`, {
    method: 'POST',
    headers: devHeaders(tgId, 'test_onb_1'),
    body: JSON.stringify({ key: 'unknown_flag' }),
  });
  assert.equal(invalidRes.status, 400);

  const markRes = await fetch(`${baseUrl}/api/onboarding/seen`, {
    method: 'POST',
    headers: devHeaders(tgId, 'test_onb_1'),
    body: JSON.stringify({ key: 'gestures_v2' }),
  });
  assert.equal(markRes.status, 200);
  const markJson = await markRes.json();
  assert.deepEqual(markJson, { ok: true, key: 'gestures_v2', seen: true });

  // Second call is idempotent
  const markAgain = await fetch(`${baseUrl}/api/onboarding/seen`, {
    method: 'POST',
    headers: devHeaders(tgId, 'test_onb_1'),
    body: JSON.stringify({ key: 'gestures_v2' }),
  });
  assert.equal(markAgain.status, 200);

  const rowAfter = db
    .prepare("SELECT * FROM onboarding_flags WHERE telegram_id = ? AND flag_key = 'gestures_v2'")
    .get(tgId);
  assert.ok(rowAfter);
  assert.equal(rowAfter.telegram_id, tgId);
  assert.equal(rowAfter.flag_key, 'gestures_v2');

  // Another user still has no flag
  const otherRow = db
    .prepare("SELECT * FROM onboarding_flags WHERE telegram_id = ? AND flag_key = 'gestures_v2'")
    .get('777002');
  assert.equal(otherRow, undefined);
});

test.after(() => {
  server.close();
});
