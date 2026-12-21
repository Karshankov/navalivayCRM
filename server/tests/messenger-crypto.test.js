import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptSecret, decryptSecret, encryptJson, decryptJson } from '../userbot/session-crypto.js';
import {
  _resetMessengerHubForTests,
  consumeMessengerSseTicket,
  getPresenceSnapshot,
  issueMessengerSseTicket,
  updateStaffPresence,
} from '../utils/crm-messenger-hub.js';

test('session-crypto encrypts and decrypts StringSession & proxy JSON with AES-256-GCM', () => {
  const secret = 'unit-test-super-secret-key-32bytes';
  const session = '1BVtsOHoBuExampleGramJsSessionStringWithLotsOfCharacters1234567890==';
  const enc = encryptSecret(session, secret);
  assert.ok(enc.startsWith('v1:'));
  assert.notEqual(enc, session);
  assert.equal(decryptSecret(enc, secret), session);

  const proxy = { type: 'socks5', ip: '1.2.3.4', port: 1080, username: 'u', password: 'p' };
  const encProxy = encryptJson(proxy, secret);
  assert.deepEqual(decryptJson(encProxy, secret), proxy);
});

test('messenger-hub SSE tickets are single-use and presence switches cleanly between chats', () => {
  _resetMessengerHubForTests();
  const ticket = issueMessengerSseTicket({ employeeId: 'emp1', name: 'Анна' });
  assert.ok(ticket.length >= 32);
  const consumed = consumeMessengerSseTicket(ticket);
  assert.equal(consumed.employee.name, 'Анна');
  assert.equal(consumeMessengerSseTicket(ticket), null);

  updateStaffPresence({ accountId: 'acc1', peerId: '100', staffKey: 's1', name: 'Анна', typing: false });
  assert.equal(getPresenceSnapshot('acc1', '100').length, 1);

  // Переключение в другой чат убирает сотрудника из предыдущего
  updateStaffPresence({ accountId: 'acc1', peerId: '200', staffKey: 's1', name: 'Анна', typing: true });
  assert.equal(getPresenceSnapshot('acc1', '100').length, 0);
  const viewers200 = getPresenceSnapshot('acc1', '200');
  assert.equal(viewers200.length, 1);
  assert.equal(viewers200[0].typing, true);
});
