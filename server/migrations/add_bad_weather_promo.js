/**
 * Миграция: акция «Плохая погода» (автоскидка от суммы заказа,
 * пересчёт активных заказов и промо-экран в мини-приложении).
 */
import { db } from '../db.js';

export const DEFAULT_BAD_WEATHER_TIERS = [
  { min_order_byn: 75, discount_byn: 5 },
  { min_order_byn: 150, discount_byn: 10 },
];

export const DEFAULT_BAD_WEATHER_TITLE = 'Сегодня плохая погода';
export const DEFAULT_BAD_WEATHER_SUBTITLE =
  'Чуть поднимем вам настроение: скидки на заказы с доставкой и самовывозом.';
export const DEFAULT_BAD_WEATHER_READ_SECONDS = 6;
export const DEFAULT_BAD_WEATHER_MESSAGE = [
  '🌧 <b>Привет! Сегодня плохая погода — мы дарим тебе скидку!</b>',
  '',
  'К твоему заказу <b>№{order_number}</b> автоматически применена скидка <b>−{discount} BYN</b>.',
  'Сумма к оплате пересчитана: {old_total} BYN → <b>{new_total} BYN</b>.',
].join('\n');

export const DEFAULT_BAD_WEATHER_STORY_CAPTION = [
  '🌧 <b>Сегодня плохая погода — держим настроение на уровне!</b>',
  '',
  'Автоматические скидки на заказы с доставкой и самовывозом:',
  '{tiers}',
].join('\n');

export function migrateBadWeatherPromo() {
  const cols = db.prepare('PRAGMA table_info(orders)').all();
  const hasDiscount = cols.some((col) => col.name === 'bad_weather_discount_amount');
  if (!hasDiscount) {
    db.exec(`ALTER TABLE orders ADD COLUMN bad_weather_discount_amount REAL NOT NULL DEFAULT 0`);
    console.log('[migration] Added orders.bad_weather_discount_amount');
  }

  const hasNotified = cols.some((col) => col.name === 'bad_weather_notified_at');
  if (!hasNotified) {
    db.exec(`ALTER TABLE orders ADD COLUMN bad_weather_notified_at TEXT DEFAULT NULL`);
    console.log('[migration] Added orders.bad_weather_notified_at');
  }

  const defaults = [
    ['bad_weather_enabled', '0'],
    ['bad_weather_tiers', JSON.stringify(DEFAULT_BAD_WEATHER_TIERS)],
    ['bad_weather_screen_title', DEFAULT_BAD_WEATHER_TITLE],
    ['bad_weather_screen_subtitle', DEFAULT_BAD_WEATHER_SUBTITLE],
    ['bad_weather_read_seconds', String(DEFAULT_BAD_WEATHER_READ_SECONDS)],
    ['bad_weather_notification_message', DEFAULT_BAD_WEATHER_MESSAGE],
    ['bad_weather_story_enabled', '0'],
    ['bad_weather_story_channel', ''],
    ['bad_weather_story_channel_title', ''],
    ['bad_weather_story_image', ''],
    ['bad_weather_story_caption', DEFAULT_BAD_WEATHER_STORY_CAPTION],
    ['bad_weather_story_link_url', ''],
    ['bad_weather_story_link_label', 'Открыть магазин'],
    ['bad_weather_story_period_hours', '24'],
    ['bad_weather_story_delete_on_disable', '1'],
    ['bad_weather_last_story_id', ''],
    ['bad_weather_last_story_peer', ''],
    ['bad_weather_last_story_posted_at', ''],
    ['bad_weather_last_story_expires_at', ''],
  ];

  const insertSetting = db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`);
  for (const [key, value] of defaults) {
    insertSetting.run(key, value);
  }
}
