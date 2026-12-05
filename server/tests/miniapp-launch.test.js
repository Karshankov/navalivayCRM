import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { telegramHeaders } from './helpers/telegram-auth.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rezonance-launch-'));
process.env.DATABASE_FILE = path.join(dir, 'launch.sqlite');
process.env.BOT_TOKEN = 'local-launch-test-token';
process.env.NODE_ENV = 'test';
const { db, initDb } = await import('../db.js');
const { publicRouter } = await import('../routes/public.js');
const { loyaltyRouter } = await import('../routes/loyalty.js');
const { wheelRouter } = await import('../routes/wheel.js');
const { createBlock } = await import('../utils/customer-blocks.js');
const { setReferralAuthorizationEnabled } = await import('../utils/referral-authorization.js');
initDb();
const app = express().use(express.json(), publicRouter, loyaltyRouter, wheelRouter);
const server = await new Promise(resolve => {
  const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
});
const root = 'http://127.0.0.1:' + server.address().port;
const localFetch = globalThis.fetch;
let telegramResponse;
let liveChecks = 0;
globalThis.fetch = async (input) => {
  const url = new URL(input);
  assert.equal(url.origin, 'https://api.telegram.org');
  assert.match(url.pathname, /\/getChat$/);
  assert.equal(url.searchParams.get('chat_id'), '9101');
  liveChecks++;
  return Response.json(telegramResponse);
};
const status = '/api/referral-authorization/status';
const refresh = '/api/telegram/username-status';
const me = { id: 9101, first_name: 'Павел' };
function get(route, identity) {
  return localFetch(root + route, { headers: identity && telegramHeaders(identity) });
}
try {
  setReferralAuthorizationEnabled(true);
  assert.equal((await get(status)).status, 401);
  const initial = await get(status, me);
  assert.match(initial.headers.get('cache-control'), /no-store/);
  const launch = await initial.json();
  assert.equal(launch.first_name, me.first_name);
  assert.equal(launch.telegram_username, null);
  assert.equal(launch.required, true);
  assert.equal(liveChecks, 0);

  telegramResponse = { ok: false };
  assert.equal((await (await get(refresh, me)).json()).status, 'retry');
  telegramResponse = { ok: true, result: { id: 9101 } };
  assert.equal((await (await get(refresh, me)).json()).status, 'missing');
  const missingAtSubmit = await localFetch(root + '/api/referral-authorization/authorize', {
    method: 'POST', headers: { ...telegramHeaders({ ...me, username: 'stale_name' }), 'Content-Type': 'application/json' },
    body: JSON.stringify({ inviter_username: 'some_inviter' }),
  });
  assert.equal(missingAtSubmit.status, 428);
  assert.equal((await missingAtSubmit.json()).error, 'telegram_username_required');
  telegramResponse.result.username = 'fresh_person';
  assert.equal((await (await get(refresh, me)).json()).username, 'fresh_person');
  assert.equal((await (await get(status, { ...me, username: 'fresh_person' })).json()).telegram_username, 'fresh_person');

  createBlock({ telegram_username: 'fresh_person', reason: 'Причина из CRM', blocked_by: 'qa' });
  assert.equal((await get(refresh, me)).status, 403);
  createBlock({ telegram_username: 'old_username', reason: 'Signed name matched', blocked_by: 'qa' });
  const signed = { id: 9202, username: 'OLD_USERNAME' };
  const responses = await Promise.all([get(status, signed), get('/api/customer/me', signed)]);
  assert.deepEqual(responses.map(r => r.status), [403, 403]);
  assert.equal((await get('/api/loyalty/me', { ...signed, username: 'new_username' })).status, 403);
  const renamed = await (await get(status, { id: 9202 })).json();
  assert.equal(renamed.block.reason, 'Signed name matched');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pending_customer_bans WHERE telegram_username = 'old_username'").get().n, 0);
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS n FROM customer_blocks b JOIN customers c ON c.id = b.customer_id
    WHERE c.telegram_id = '9202' AND b.active = 1
  `).get().n, 1);
  assert.equal((await get(status, { id: 9203, username: 'old_username' })).status, 200);
  const checked = liveChecks;
  for (const route of [status, refresh, '/api/customer/me', '/api/loyalty/me', '/api/wheel/state']) {
    const response = await get(route, me);
    assert.equal(response.status, 403, route);
    const data = await response.json();
    assert.equal(data.error, 'customer_blocked');
    assert.equal(data.block.reason, 'Причина из CRM');
    assert.equal(data.block.block_until, null);
  }
  assert.equal(liveChecks, checked);
  console.log('Mini App launch and protected API checks passed');
} finally {
  globalThis.fetch = localFetch;
  await new Promise(resolve => server.close(resolve));
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
