import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bad-weather-test-'));
process.env.DATABASE_FILE = path.join(tmpDir, 'test.db');
process.env.UPLOADS_DIR = path.join(tmpDir, 'uploads');

const { db, initDb } = await import('../db.js');
initDb();

const {
  getBadWeatherSettings,
  saveBadWeatherSettings,
  setBadWeatherEnabledFlag,
  getPublicBadWeatherConfig,
  calculateBadWeatherDiscount,
  renderBadWeatherMessage,
  previewActiveOrdersForBadWeather,
  applyBadWeatherToActiveOrders,
  renderBadWeatherStoryCaption,
  publishBadWeatherStory,
  deleteActiveBadWeatherStory,
} = await import('../utils/bad-weather-service.js');

test('default bad weather settings and tier calculation', () => {
  const settings = getBadWeatherSettings();
  assert.equal(settings.enabled, false);
  assert.deepEqual(settings.tiers, [
    { min_order_byn: 75, discount_byn: 5 },
    { min_order_byn: 150, discount_byn: 10 },
  ]);

  assert.equal(calculateBadWeatherDiscount(50, settings.tiers), 0);
  assert.equal(calculateBadWeatherDiscount(74.99, settings.tiers), 0);
  assert.equal(calculateBadWeatherDiscount(75, settings.tiers), 5);
  assert.equal(calculateBadWeatherDiscount(149.99, settings.tiers), 5);
  assert.equal(calculateBadWeatherDiscount(150, settings.tiers), 10);
  assert.equal(calculateBadWeatherDiscount(300, settings.tiers), 10);
});

test('saveBadWeatherSettings normalizes and sorts tiers and updates public config', () => {
  const saved = saveBadWeatherSettings({
    tiers: [
      { min_order_byn: 200, discount_byn: 15 },
      { min_order_byn: 80, discount_byn: 6 },
    ],
    screen_title: 'Гроза в городе',
    screen_subtitle: 'Дарим скидки всем',
    read_seconds: 4,
    notification_message: '<tg-emoji emoji-id="5368324170671202286">🌧</tg-emoji> Привет! Заказ №{order_number}: −{discount} BYN ({old_total} → {new_total})',
  });

  assert.deepEqual(saved.tiers, [
    { min_order_byn: 80, discount_byn: 6 },
    { min_order_byn: 200, discount_byn: 15 },
  ]);
  assert.equal(saved.read_seconds, 4);

  const pub = getPublicBadWeatherConfig();
  assert.equal(pub.screen_title, 'Гроза в городе');
  assert.equal(pub.tiers.length, 2);

  const rendered = renderBadWeatherMessage(saved.notification_message, {
    discount: 6,
    oldTotal: 90,
    newTotal: 84,
    orderNumber: 777,
    tiers: saved.tiers,
  });
  assert.ok(rendered.includes('<tg-emoji emoji-id="5368324170671202286">🌧</tg-emoji>'));
  assert.ok(rendered.includes('№777'));
  assert.ok(rendered.includes('−6 BYN'));
  assert.ok(rendered.includes('90 → 84'));

  // Restore defaults for subsequent tests
  saveBadWeatherSettings({
    tiers: [
      { min_order_byn: 75, discount_byn: 5 },
      { min_order_byn: 150, discount_byn: 10 },
    ],
    read_seconds: 6,
  });
});

test('applyBadWeatherToActiveOrders recalculates active retail orders and notifies customers once', async () => {
  db.prepare(
    `INSERT INTO customers (id, telegram_id, telegram_username, first_name)
     VALUES ('c_bw_1', '100001', 'client_one', 'Иван'),
            ('c_bw_2', '100002', 'client_two', 'Пётр'),
            ('c_bw_3', '100003', 'client_three', 'Олег')`,
  ).run();

  const insertOrder = db.prepare(
    `INSERT INTO orders (
      id, order_number, customer_id, status, delivery_type,
      total_amount, discount_amount, discount_percent, final_amount, profit,
      is_wholesale, payment_type, card_amount_minor, cash_due_minor, cashback_redeemed_minor
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  // 1) Собранный розничный заказ на 100 BYN (наличные) -> скидка 5 BYN
  insertOrder.run('o_in_progress', 501, 'c_bw_1', 'in_progress', 'pickup', 100, 0, 0, 100, 40, 0, null, 0, 10000, 0);
  // 2) Новый розничный заказ на 160 BYN с ручной скидкой 10 BYN и списанием кэшбэка 20 BYN -> final 130 -> станет 120 (скидка 10 BYN суммируется)
  insertOrder.run('o_new_stacked', 502, 'c_bw_2', 'new', 'delivery', 160, 10, 0, 130, 50, 0, 'card', 13000, 0, 2000);
  // 3) Оптовый заказ на 200 BYN -> НЕ должен пересчитываться
  insertOrder.run('o_wholesale', 503, 'c_bw_3', 'in_progress', 'pickup', 200, 0, 0, 200, 30, 1, null, 0, 20000, 0);
  // 4) Выданный розничный заказ на 150 BYN -> НЕ должен пересчитываться
  insertOrder.run('o_delivered', 504, 'c_bw_1', 'delivered', 'pickup', 150, 0, 0, 150, 50, 0, null, 0, 15000, 0);
  // 5) Новый заказ на 50 BYN (ниже порога 75 BYN) -> НЕ должен пересчитываться
  insertOrder.run('o_below_tier', 505, 'c_bw_1', 'new', 'pickup', 50, 0, 0, 50, 20, 0, null, 0, 5000, 0);

  const preview = previewActiveOrdersForBadWeather();
  assert.equal(preview.eligible_count, 2);
  assert.equal(preview.total_discount_byn, 15);

  const sentMessages = [];
  const fakeSender = async (payload) => {
    sentMessages.push(payload);
    return { ok: true, telegram_message_id: 999 };
  };

  setBadWeatherEnabledFlag(true);
  const result = await applyBadWeatherToActiveOrders({ sender: fakeSender });

  assert.equal(result.recalculated_count, 2);
  assert.equal(result.total_discount_byn, 15);
  assert.equal(result.notified_count, 2);
  assert.equal(sentMessages.length, 2);

  const o1 = db.prepare('SELECT * FROM orders WHERE id = ?').get('o_in_progress');
  assert.equal(Number(o1.bad_weather_discount_amount), 5);
  assert.equal(Number(o1.final_amount), 95);
  assert.equal(Number(o1.cash_due_minor), 9500);
  assert.ok(o1.bad_weather_notified_at);

  const o2 = db.prepare('SELECT * FROM orders WHERE id = ?').get('o_new_stacked');
  assert.equal(Number(o2.bad_weather_discount_amount), 10);
  assert.equal(Number(o2.final_amount), 120);
  assert.equal(Number(o2.card_amount_minor), 12000);
  assert.ok(o2.bad_weather_notified_at);

  const o3 = db.prepare('SELECT * FROM orders WHERE id = ?').get('o_wholesale');
  assert.equal(Number(o3.bad_weather_discount_amount), 0);
  assert.equal(Number(o3.final_amount), 200);

  const o4 = db.prepare('SELECT * FROM orders WHERE id = ?').get('o_delivered');
  assert.equal(Number(o4.bad_weather_discount_amount), 0);
  assert.equal(Number(o4.final_amount), 150);

  const o5 = db.prepare('SELECT * FROM orders WHERE id = ?').get('o_below_tier');
  assert.equal(Number(o5.bad_weather_discount_amount), 0);
  assert.equal(Number(o5.final_amount), 50);

  // Повторный запуск не должен дублировать скидку или сообщения
  const secondRun = await applyBadWeatherToActiveOrders({ sender: fakeSender });
  assert.equal(secondRun.recalculated_count, 0);
  assert.equal(sentMessages.length, 2);

  // Выключение тумблера не снимает уже начисленные скидки
  setBadWeatherEnabledFlag(false);
  assert.equal(getBadWeatherSettings().enabled, false);
  const o1AfterOff = db.prepare('SELECT bad_weather_discount_amount, final_amount FROM orders WHERE id = ?').get('o_in_progress');
  assert.equal(Number(o1AfterOff.bad_weather_discount_amount), 5);
  assert.equal(Number(o1AfterOff.final_amount), 95);
});

test('bad weather story settings, caption rendering, publish duplicate guard, and auto-delete', async () => {
  const storyDir = path.join(tmpDir, 'uploads', 'bad-weather');
  fs.mkdirSync(storyDir, { recursive: true });
  const dummyImgPath = path.join(storyDir, 'story_test.jpg');
  fs.writeFileSync(dummyImgPath, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]));

  const saved = saveBadWeatherSettings({
    story: {
      enabled: true,
      channel: '@test_channel',
      image: '/uploads/bad-weather/story_test.jpg',
      caption: '<tg-emoji emoji-id="5368324170671202286">🌧</tg-emoji> Скидки:\n{tiers}\n{app_link}',
      link_url: 'https://t.me/navalivay_bot/app',
      period_hours: 12,
      delete_on_disable: true,
    },
  });

  assert.equal(saved.story.enabled, true);
  assert.equal(saved.story.channel, '@test_channel');
  assert.equal(saved.story.period_hours, 12);

  const renderedCaption = renderBadWeatherStoryCaption(saved.story.caption, {
    tiers: saved.tiers,
    appLink: saved.story.link_url,
  });
  assert.ok(renderedCaption.includes('<tg-emoji emoji-id="5368324170671202286">🌧</tg-emoji>'));
  assert.ok(renderedCaption.includes('Заказ от 75 BYN'));
  assert.ok(renderedCaption.includes('https://t.me/navalivay_bot/app'));

  const sentStories = [];
  const fakeStorySender = async (payload) => {
    sentStories.push(payload);
    return {
      ok: true,
      story_id: 420 + sentStories.length,
      channel_id: '-100999888777',
      channel_title: 'Тестовый канал',
      period_hours: payload.periodHours,
      link_area_fallback: false,
    };
  };

  // Первая публикация проходит
  const first = await publishBadWeatherStory({ force: false, sender: fakeStorySender });
  assert.equal(first.published, true);
  assert.equal(first.story_id, 421);
  assert.equal(sentStories.length, 1);
  assert.equal(sentStories[0].periodHours, 12);
  assert.equal(sentStories[0].linkUrl, 'https://t.me/navalivay_bot/app');

  // Защита от дублей пока история активна
  const duplicate = await publishBadWeatherStory({ force: false, sender: fakeStorySender });
  assert.equal(duplicate.published, false);
  assert.equal(duplicate.reason, 'already_active');
  assert.equal(sentStories.length, 1);

  // Принудительная (тестовая) публикация проходит
  const forced = await publishBadWeatherStory({ force: true, sender: fakeStorySender });
  assert.equal(forced.published, true);
  assert.equal(forced.story_id, 422);
  assert.equal(sentStories.length, 2);

  // Автоудаление при выключении тумблера
  const deletedCalls = [];
  const fakeDeleter = async (payload) => {
    deletedCalls.push(payload);
    return { ok: true, deleted_story_id: payload.storyId };
  };
  const delRes = await deleteActiveBadWeatherStory({ deleter: fakeDeleter });
  assert.equal(delRes.deleted, true);
  assert.equal(delRes.story_id, 422);
  assert.equal(deletedCalls.length, 1);
  assert.equal(deletedCalls[0].channel, '-100999888777');

  // После удаления last_story_id очищен
  const afterDel = getBadWeatherSettings();
  assert.equal(afterDel.story.last_story_id, null);
});
