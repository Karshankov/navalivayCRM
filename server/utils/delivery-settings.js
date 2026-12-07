import { db } from '../db.js';
import { escapeTelegramHtml } from './telegram-message-format.js';

const KEY = 'delivery_notification_settings';
const defaults = Object.freeze({ accepted_enabled: false, accepted_text: '', assembled_enabled: false, assembled_text: '', payment_details: '' });

export function getDeliverySettings() {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(KEY);
  if (!row) return { ...defaults };
  try { return { ...defaults, ...JSON.parse(row.value) }; } catch { return { ...defaults }; }
}

export function saveDeliverySettings(input) {
  if (!input || typeof input !== 'object' || typeof input.accepted_enabled !== 'boolean' || typeof input.assembled_enabled !== 'boolean') throw new Error('invalid_delivery_settings');
  const result = { accepted_enabled: input.accepted_enabled, assembled_enabled: input.assembled_enabled };
  for (const key of ['accepted_text', 'assembled_text', 'payment_details']) {
    if (typeof input[key] !== 'string' || input[key].length > 4000) throw new Error('invalid_delivery_settings');
    result[key] = input[key].trim();
  }
  // Reserve room for substituted order details and Telegram HTML markup.
  const escapedDetails = escapeTelegramHtml(result.payment_details);
  const expandOtherVariables = text => text.replace(/\{(?:customer_name|customer_username|store_name|order_number|pickup_cell_number|total_amount|final_amount|payment_method)\}/gi, 'x'.repeat(256));
  const hasDetailsPlaceholder = /\{payment_details\}/i.test(result.assembled_text);
  const assembledLength = expandOtherVariables(result.assembled_text.replace(/\{payment_details\}/gi, escapedDetails)).length + (hasDetailsPlaceholder ? 0 : escapedDetails.length + 2);
  if (expandOtherVariables(result.accepted_text).length > 3500 || assembledLength > 3500) throw new Error('delivery_settings_too_long');
  if ((result.accepted_enabled && !result.accepted_text) || (result.assembled_enabled && (!result.assembled_text || !result.payment_details))) throw new Error('delivery_settings_incomplete');
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(KEY, JSON.stringify(result));
  return result;
}
