import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {
  evaluateIncomingAutomations,
  isOutsideWorkingHours,
} from '../userbot/messenger-automations.js';

test('isOutsideWorkingHours evaluates Europe/Minsk (UTC+3) schedule accurately', () => {
  // 09:00 UTC = 12:00 Minsk (inside 10:30-21:00)
  assert.equal(isOutsideWorkingHours('10:30', '21:00', new Date('2026-12-22T09:00:00Z')), false);
  // 19:00 UTC = 22:00 Minsk (outside 10:30-21:00)
  assert.equal(isOutsideWorkingHours('10:30', '21:00', new Date('2026-12-22T19:00:00Z')), true);
  // 07:00 UTC = 10:00 Minsk (outside 10:30-21:00)
  assert.equal(isOutsideWorkingHours('10:30', '21:00', new Date('2026-12-22T07:00:00Z')), true);
});

test('evaluateIncomingAutomations applies keyword_tag and deduplicates keyword_reply via cooldown', async () => {
  const memDb = new Database(':memory:');
  memDb.exec(`
    CREATE TABLE tg_automations (
      id TEXT PRIMARY KEY, name TEXT, trigger_type TEXT, is_enabled INTEGER,
      account_id TEXT, config_json TEXT
    );
    CREATE TABLE tg_automation_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, rule_id TEXT, account_id TEXT,
      peer_id TEXT, action_summary TEXT, created_at TEXT DEFAULT (DATETIME('now'))
    );
    CREATE TABLE tg_dialog_tags (
      account_id TEXT, peer_id TEXT, tag_id TEXT,
      PRIMARY KEY (account_id, peer_id, tag_id)
    );
  `);

  memDb.prepare(`INSERT INTO tg_automations VALUES (?, ?, ?, ?, ?, ?)`).run(
    'r_tag', 'Tag опт', 'keyword_tag', 1, null, JSON.stringify({ keywords: ['опт'], tagId: 'tag_wholesale' }),
  );
  memDb.prepare(`INSERT INTO tg_automations VALUES (?, ?, ?, ?, ?, ?)`).run(
    'r_reply', 'Reply адрес', 'keyword_reply', 1, null, JSON.stringify({ keywords: ['адрес'], cooldownHours: 4, replyText: 'Минск, центр' }),
  );

  const sent = [];
  const runOnce = () => evaluateIncomingAutomations({
    accountEntry: { id: 'acc_default' },
    peerId: '5000670859',
    text: 'Привет, нужен опт и ваш адрес!',
    db: memDb,
    sendReply: async (t) => { sent.push(t); },
  });

  await runOnce();
  await runOnce(); // Второй раз в пределах cooldown — не должен дублировать ответ

  const tags = memDb.prepare(`SELECT tag_id FROM tg_dialog_tags WHERE peer_id = '5000670859'`).all();
  assert.equal(tags.length, 1);
  assert.equal(tags[0].tag_id, 'tag_wholesale');
  assert.deepEqual(sent, ['Минск, центр']);
  memDb.close();
});
