import { db } from '../db.js';
import { escapeTelegramHtml } from './telegram-message-format.js';

const KEY = 'delivery_notification_settings';
const defaults = Object.freeze({
  accepted_enabled: false,
  accepted_text: '',
  assembled_enabled: false,
  assembled_text: '',
  payment_details: '',
  paid_enabled: false,
  paid_text: '',
  issued_enabled: false,
  issued_text: '',
});

const TEXT_KEYS = [
  'accepted_text',
  'assembled_text',
  'payment_details',
  'paid_text',
  'issued_text',
];

const BOOL_KEYS = [
  'accepted_enabled',
  'assembled_enabled',
  'paid_enabled',
  'issued_enabled',
];

const VARIABLE_PLACEHOLDER_RE =
  /\{(?:customer_name|customer_username|store_name|order_number|pickup_cell_number|total_amount|final_amount|payment_method|delivery_address|client_number|cashback|cashback_balance|edit_order_link|referral_link|reviews_link|required_amount|reward_amount|review_count|reward_byn)\}/gi;

export function getDeliverySettings() {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(KEY);
  if (!row) return { ...defaults };
  try {
    return { ...defaults, ...JSON.parse(row.value) };
  } catch {
    return { ...defaults };
  }
}

export function saveDeliverySettings(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('invalid_delivery_settings');
  }
  const current = getDeliverySettings();
  const result = { ...defaults };

  for (const key of BOOL_KEYS) {
    if (input[key] === undefined) {
      result[key] = Boolean(current[key]);
    } else if (typeof input[key] === 'boolean') {
      result[key] = input[key];
    } else {
      throw new Error('invalid_delivery_settings');
    }
  }

  for (const key of TEXT_KEYS) {
    const val = input[key] === undefined ? current[key] : input[key];
    if (typeof val !== 'string' || val.length > 4000) {
      throw new Error('invalid_delivery_settings');
    }
    result[key] = val.trim();
  }

  // Reserve room for substituted order details and Telegram HTML markup.
  const escapedDetails = escapeTelegramHtml(result.payment_details);
  const expandOtherVariables = (text) => text.replace(VARIABLE_PLACEHOLDER_RE, 'x'.repeat(128));
  const hasDetailsPlaceholder = /\{payment_details\}/i.test(result.assembled_text);
  const assembledLength =
    expandOtherVariables(result.assembled_text.replace(/\{payment_details\}/gi, escapedDetails)).length +
    (hasDetailsPlaceholder || !result.payment_details ? 0 : escapedDetails.length + 2);

  if (
    expandOtherVariables(result.accepted_text).length > 3500 ||
    assembledLength > 3500 ||
    expandOtherVariables(result.paid_text).length > 3500 ||
    expandOtherVariables(result.issued_text).length > 3500
  ) {
    throw new Error('delivery_settings_too_long');
  }

  if (
    (result.accepted_enabled && !result.accepted_text) ||
    (result.assembled_enabled && !result.assembled_text) ||
    (result.paid_enabled && !result.paid_text) ||
    (result.issued_enabled && !result.issued_text)
  ) {
    throw new Error('delivery_settings_incomplete');
  }

  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(KEY, JSON.stringify(result));
  return result;
}
