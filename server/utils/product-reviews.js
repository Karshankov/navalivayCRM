import { randomUUID } from 'node:crypto';
import { db } from '../db.js';
import { addCashbackMinor, getCustomerCashbackSummary } from './cashback-service.js';
import { resolvePublicCustomerPhotoUrl } from './customer-photo.js';
import { hasCustomerPhotoOnDisk } from './customer-photo-disk.js';
import { getBusinessPeriodRange, getUtcDateForTimeZoneLocalTime } from './business-time.js';
import { sendViaUserbot } from './userbot-client.js';
import { getActiveBlockForCustomerId } from './customer-blocks.js';
import { assertOutgoingRecipientAllowed } from './beta-guard.js';
import {
  convertLegacyTelegramMarkup,
  escapeTelegramHtml,
  TELEGRAM_HTML_PARSE_MODE,
} from './telegram-message-format.js';
import { buildBalanceMiniAppUrl, replaceNotificationActionLinks } from './business-bot.js';

export const REVIEW_REWARD_TARGET = 10;
export const REVIEW_REWARD_MINOR = 300;
export const DEFAULT_REVIEW_REWARD_MESSAGE =
  '🎉 <b>Спасибо за {review_count} отзывов!</b>\n\nМы начислили вам <b>{reward_byn} BYN</b> кэшбэка. Текущий баланс: <b>{cashback_balance} BYN</b>.\n\n👉 <a href="{app_link}">Открыть мой кэшбэк</a>';

/** First day the customer order history + reviews cabinet went live on prod. */
export const CUSTOMER_ORDER_HISTORY_LAUNCH = Object.freeze({
  year: 2026,
  month: 6,
  day: 22,
});

/** Earliest purchase date eligible for leaving new product reviews (Europe/Minsk). */
export const REVIEW_ELIGIBLE_ORDER_SINCE = Object.freeze({
  year: 2026,
  month: 12,
  day: 10,
});

export const DEFAULT_REVIEW_COOLDOWN_DAYS = 30;

export function getCustomerOrderHistoryLaunchIso() {
  const override = getReviewSetting('customer_history_since', '');
  if (override) {
    const match = String(override).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      return getUtcDateForTimeZoneLocalTime(
        Number(match[1]),
        Number(match[2]),
        Number(match[3]),
      ).toISOString();
    }
  }

  return getUtcDateForTimeZoneLocalTime(
    CUSTOMER_ORDER_HISTORY_LAUNCH.year,
    CUSTOMER_ORDER_HISTORY_LAUNCH.month,
    CUSTOMER_ORDER_HISTORY_LAUNCH.day,
  ).toISOString();
}

export function getReviewEligibleSinceIso() {
  const override = getReviewSetting('review_eligible_since', '');
  if (override) {
    const match = String(override).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      return getUtcDateForTimeZoneLocalTime(
        Number(match[1]),
        Number(match[2]),
        Number(match[3]),
      ).toISOString();
    }
  }

  return getUtcDateForTimeZoneLocalTime(
    REVIEW_ELIGIBLE_ORDER_SINCE.year,
    REVIEW_ELIGIBLE_ORDER_SINCE.month,
    REVIEW_ELIGIBLE_ORDER_SINCE.day,
  ).toISOString();
}

function normalizeOrderTimestampSqlExpr(timestampExpr) {
  // Compare SQLite UTC and ISO UTC timestamps without truncating milliseconds.
  return `REPLACE(REPLACE(${timestampExpr}, 'T', ' '), 'Z', '')`;
}

function customerHistoryTimestampSqlExpr(alias) {
  const changedAt = normalizeOrderTimestampSqlExpr('osh.changed_at');
  return normalizeOrderTimestampSqlExpr(`
    CASE WHEN ${alias}.status = 'cancelled' THEN COALESCE(
      ${alias}.cancelled_at,
      (SELECT osh.changed_at FROM order_status_history osh
        WHERE osh.order_id = ${alias}.id AND osh.new_status = 'cancelled'
        ORDER BY ${changedAt} DESC, osh.rowid DESC LIMIT 1),
      ${alias}.updated_at, ${alias}.created_at
    ) ELSE COALESCE(${alias}.completed_at, ${alias}.issued_at, ${alias}.updated_at, ${alias}.created_at) END
  `);
}

function buildCustomerHistoryVisibilityClause(alias = 'o') {
  const launchParam = getCustomerOrderHistoryLaunchIso()
    .replace('T', ' ')
    .replace('Z', '')
    .replace(/\.000$/, '');

  return {
    sql: `${customerHistoryTimestampSqlExpr(alias)} >= ?`,
    param: launchParam,
  };
}

function buildReviewEligibilitySinceClause(alias = 'o') {
  const sinceParam = getReviewEligibleSinceIso()
    .replace('T', ' ')
    .replace('Z', '')
    .replace(/\.000$/, '');

  return {
    sql: `${customerHistoryTimestampSqlExpr(alias)} >= ?`,
    param: sinceParam,
  };
}

/** Keep in sync with normalizeTelegramUsername(): trim, strip leading @, lowercase. */
export function normalizeTelegramUsernameSqlExpr(valueExpr) {
  return `LOWER(LTRIM(TRIM(COALESCE(${valueExpr}, '')), '@'))`;
}

function buildCustomerOwnershipClause({ telegramId = '', telegramUsername = '' } = {}) {
  const normalizedUsername = normalizeTelegramUsername(telegramUsername).toLowerCase();
  const parts = [];
  const params = [];

  if (telegramId) {
    parts.push('c.telegram_id = ?');
    params.push(String(telegramId));
  }

  if (normalizedUsername) {
    parts.push(
      `((c.telegram_id IS NULL OR c.telegram_id = '')
        AND ${normalizeTelegramUsernameSqlExpr('o.telegram_username, c.telegram_username')} = ?)`,
    );
    params.push(normalizedUsername);
  }

  if (parts.length === 0) {
    return { sql: '0 = 1', params: [] };
  }

  return {
    sql: `(${parts.join(' OR ')})`,
    params,
  };
}

export const REVIEW_CATEGORY_KEYS = Object.freeze({
  LIQUIDS: 'liquids',
  SNUS: 'snus',
  CONSUMABLES: 'consumables',
  DISPOSABLES: 'disposables',
  DEVICES: 'devices',
  OTHER: 'other',
});

export const REVIEW_STATUSES = Object.freeze({
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
});

const COMPLETED_ORDER_STATUSES = new Set(['delivered', 'completed']);
/* Минимума по длине нет: отзыв можно оставить одной оценкой без слов.
   Ограничение сверху остаётся, чтобы не хранить простыни. */
const MIN_REVIEW_BODY_LENGTH = 0;
const MAX_REVIEW_BODY_LENGTH = 4000;

export { MIN_REVIEW_BODY_LENGTH, MAX_REVIEW_BODY_LENGTH };

export const REVIEW_ERROR_MESSAGES = Object.freeze({
  pending_moderation:
    'Вы уже отправили отзыв на этот товар. Мы проверим его и опубликуем после одобрения.',
  cooldown:
    'Недавно вы уже оставляли отзыв на этот товар. Подождите, прежде чем писать снова.',
  already_reviewed: 'Вы уже оставили отзыв на эту покупку.',
  order_too_old: 'Отзыв можно оставить только на покупки с 10 декабря.',
  not_purchased: 'Отзыв можно оставить только на товары, которые вы уже покупали.',
  order_not_reviewable: 'Отзыв можно оставить только после выдачи заказа.',
  review_body_too_short: 'Напишите отзыв подробнее - минимум 20 символов.',
  review_body_too_long: 'Слишком длинный отзыв. Сократите текст и попробуйте снова.',
  invalid_rating: 'Поставьте оценку от 1 до 5 звёзд.',
  invalid_quick_tags: 'Не удалось добавить выбранные теги. Обновите страницу и попробуйте снова.',
  not_eligible: 'Сейчас нельзя оставить отзыв на эту позицию.',
  order_not_found: 'Заказ не найден. Обновите страницу и попробуйте снова.',
  group_not_found: 'Линейка не найдена. Обновите страницу и попробуйте снова.',
});

export function getReviewErrorMessage(code, fallback = 'Не удалось отправить отзыв') {
  return REVIEW_ERROR_MESSAGES[code] || fallback;
}

export function createReviewError(code, details = null) {
  const err = new Error(getReviewErrorMessage(code, code));
  err.code = code;
  if (details) err.details = details;
  return err;
}

export function normalizeTelegramUsername(value) {
  return typeof value === 'string'
    ? value.trim().replace(/^@+/, '').toLowerCase()
    : '';
}

export function resolveReviewCategoryKey({ slug = '', storefrontFiltersProfile = '' } = {}) {
  const normalizedSlug = String(slug || '').toLowerCase();
  const profile = String(storefrontFiltersProfile || '').toLowerCase();

  if (
    profile === 'liquids' ||
    normalizedSlug.includes('liquid') ||
    normalizedSlug.includes('zhidk')
  ) {
    return REVIEW_CATEGORY_KEYS.LIQUIDS;
  }
  if (
    profile === 'snus_plates' ||
    normalizedSlug.includes('snus') ||
    normalizedSlug.includes('snyus') ||
    normalizedSlug.includes('plastin')
  ) {
    return REVIEW_CATEGORY_KEYS.SNUS;
  }
  if (
    normalizedSlug.includes('disposable') ||
    normalizedSlug.includes('odnoraz') ||
    normalizedSlug.includes('razk')
  ) {
    return REVIEW_CATEGORY_KEYS.DISPOSABLES;
  }
  if (
    normalizedSlug.includes('pod-system') ||
    normalizedSlug.includes('device') ||
    normalizedSlug.includes('ustroistv') ||
    normalizedSlug.includes('pod_system')
  ) {
    return REVIEW_CATEGORY_KEYS.DEVICES;
  }
  if (
    normalizedSlug.includes('accessor') ||
    normalizedSlug.includes('rashod') ||
    normalizedSlug.includes('consum')
  ) {
    return REVIEW_CATEGORY_KEYS.CONSUMABLES;
  }
  return REVIEW_CATEGORY_KEYS.OTHER;
}

function normalizePurchasedVariantToken(value) {
  return String(value || '').trim().toLocaleLowerCase('ru-RU');
}

/**
 * Resolves the customer-facing flavor/color label for reviews and order detail.
 * Uses variant_name when present; otherwise falls back to flavor-as-product titles.
 */
export function resolvePurchasedVariantName({
  variantName = null,
  productTitle = null,
  baseProductTitle = null,
  groupName = null,
} = {}) {
  const variant = String(variantName || '').trim();
  if (variant) return variant;

  const title = String(productTitle || '').trim();
  const base = String(baseProductTitle || '').trim();
  const group = String(groupName || '').trim();
  if (!title) return null;

  const normalizedTitle = normalizePurchasedVariantToken(title);
  const normalizedBase = normalizePurchasedVariantToken(base);
  const normalizedGroup = normalizePurchasedVariantToken(group);

  if (base && normalizedTitle !== normalizedBase) {
    const dashPrefix = `${base} - `;
    if (title.startsWith(dashPrefix)) {
      const extracted = title.slice(dashPrefix.length).trim();
      if (extracted) return extracted;
    }
    const parenPrefix = `${base} (`;
    if (title.startsWith(parenPrefix) && title.endsWith(')')) {
      const extracted = title.slice(parenPrefix.length, -1).trim();
      if (extracted) return extracted;
    }
  }

  if (group && normalizedTitle !== normalizedGroup) {
    return title;
  }

  if (base && normalizedTitle === normalizedBase) {
    return null;
  }

  return null;
}

function resolvePurchasedVariantFromOrderItem(row, groupName = null) {
  if (!row) return null;
  return resolvePurchasedVariantName({
    variantName: row.variant_name,
    productTitle: row.product_title,
    baseProductTitle: row.base_product_title,
    groupName: row.group_name || groupName,
  });
}

export function getReviewSetting(key, fallback = null) {
  const row = db.prepare('SELECT value FROM review_settings WHERE key = ?').get(key);
  return row?.value ?? fallback;
}

export function setReviewSetting(key, value) {
  db.prepare(
    `INSERT INTO review_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, String(value));
}

export function getCooldownDays() {
  const raw = Number(getReviewSetting('cooldown_days', String(DEFAULT_REVIEW_COOLDOWN_DAYS)));
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : DEFAULT_REVIEW_COOLDOWN_DAYS;
}

export function isDevTestModeEnabled() {
  return getReviewSetting('dev_test_mode', '0') === '1';
}

export const MAX_QA_USERNAMES = 20;

export function parseQaUsernames(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((entry) => normalizeTelegramUsername(entry))
      .filter(Boolean)
      .slice(0, MAX_QA_USERNAMES);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .map((entry) => normalizeTelegramUsername(entry))
          .filter(Boolean)
          .slice(0, MAX_QA_USERNAMES);
      }
    } catch {
      // fall through to delimiter split
    }
    return trimmed
      .split(/[\n,;]+/)
      .map((entry) => normalizeTelegramUsername(entry))
      .filter(Boolean)
      .slice(0, MAX_QA_USERNAMES);
  }
  return [];
}

export function getQaUsernames() {
  return parseQaUsernames(getReviewSetting('qa_usernames', '[]'));
}

export function isQaReviewModeActive() {
  return getReviewSetting('qa_active', '0') === '1';
}

export function isQaReviewUser(customer) {
  if (!customer || !isQaReviewModeActive()) return false;
  const username = normalizeTelegramUsername(customer.telegram_username);
  if (!username) return false;
  return getQaUsernames().includes(username);
}

export function shouldDevBypassForCustomer(customer) {
  return isDevTestModeEnabled() || isQaReviewUser(customer);
}

export function setQaUsernames(value) {
  const usernames = parseQaUsernames(value);
  setReviewSetting('qa_usernames', JSON.stringify(usernames));
  return usernames;
}

export function disableReviewQaModes() {
  setReviewSetting('qa_active', '0');
  setReviewSetting('dev_test_mode', '0');
}

export function getReviewSettingsResponse() {
  return {
    cooldown_days: getCooldownDays(),
    lottery_hint_text: getReviewSetting('lottery_hint_text', ''),
    dev_test_mode: isDevTestModeEnabled(),
    qa_active: isQaReviewModeActive(),
    qa_usernames: getQaUsernames(),
    manager_display_name: getReviewSetting('manager_display_name', 'Manager Rezonsky'),
    manager_avatar_url: getReviewSetting('manager_avatar_url', '/favicon.png'),
  };
}

export function getManagerReviewBlock() {
  const avatarUrl = getReviewSetting('manager_avatar_url', '/favicon.png');
  return {
    display_name: getReviewSetting('manager_display_name', 'Manager Rezonsky'),
    avatar_url: avatarUrl ? String(avatarUrl) : '/favicon.png',
  };
}

export function validateReviewBodyText(bodyText) {
  const trimmed = String(bodyText || '').trim();
  // Пустой текст допустим: клиент может оценить товар без комментария.
  if (trimmed.length > MAX_REVIEW_BODY_LENGTH) {
    const err = new Error('review_body_too_long');
    err.code = 'review_body_too_long';
    err.maxLength = MAX_REVIEW_BODY_LENGTH;
    throw err;
  }
  return trimmed;
}

function buildReviewPreferencesPayload(customer) {
  return {
    // Настройка отключения предложений отзывов убрана из UI — показываем всем всегда.
    reviews_opt_out: false,
    reviews_prefer_anonymous: Number(customer?.reviews_prefer_anonymous || 0) === 1,
  };
}

export function findCustomerByTelegram({ telegramId = '', telegramUsername = '' } = {}) {
  const normalizedUsername = normalizeTelegramUsername(telegramUsername).toLowerCase();

  if (telegramId) {
    const byId = db.prepare(`
      SELECT id, telegram_id, telegram_username, first_name, last_name,
             photo_url, reviews_opt_out, reviews_prefer_anonymous
      FROM customers
      WHERE telegram_id = ?
    `).get(String(telegramId));
    if (byId) return byId;
  }

  if (normalizedUsername) {
    return db.prepare(`
      SELECT id, telegram_id, telegram_username, first_name, last_name,
             photo_url, reviews_opt_out, reviews_prefer_anonymous
      FROM customers
      WHERE LOWER(COALESCE(telegram_username, '')) = LOWER(?)
      LIMIT 1
    `).get(normalizedUsername) || null;
  }

  return null;
}

function orderBelongsToCustomer(order, { telegramId = '', telegramUsername = '' } = {}) {
  const normalizedUsername = normalizeTelegramUsername(telegramUsername).toLowerCase();

  if (order.customer_telegram_id) {
    return Boolean(telegramId) && String(order.customer_telegram_id) === String(telegramId);
  }

  if (!normalizedUsername) return false;

  const candidateUsername = normalizeTelegramUsername(
    order.resolved_telegram_username || order.telegram_username,
  ).toLowerCase();
  return Boolean(candidateUsername) && candidateUsername === normalizedUsername;
}

function loadOwnedOrdersBaseSql() {
  const visibility = buildCustomerHistoryVisibilityClause('o');
  // `archived` hides delivered orders from the CRM kanban only.
  // Customer history keeps archived orders from the cabinet launch date onward.
  return {
    sql: `
      SELECT
        o.*,
        c.telegram_id AS customer_telegram_id,
        c.first_name AS customer_first_name,
        c.last_name AS customer_last_name,
        COALESCE(o.telegram_username, c.telegram_username) AS resolved_telegram_username
      FROM orders o
      LEFT JOIN customers c ON c.id = o.customer_id
      WHERE ${visibility.sql}
    `,
    params: [visibility.param],
  };
}

export function findOwnedOrders({
  telegramId = '',
  telegramUsername = '',
  statuses = null,
  orderId = null,
  limit = 50,
  beforeCreatedAt = null,
} = {}) {
  const base = loadOwnedOrdersBaseSql();
  const ownership = buildCustomerOwnershipClause({ telegramId, telegramUsername });
  const params = [...base.params, ...ownership.params];
  let sql = `${base.sql} AND ${ownership.sql}`;

  if (orderId) {
    sql += ' AND o.id = ?';
    params.push(orderId);
  }

  if (Array.isArray(statuses) && statuses.length > 0) {
    sql += ` AND o.status IN (${statuses.map(() => '?').join(', ')})`;
    params.push(...statuses);
  }

  if (beforeCreatedAt) {
    sql += ' AND o.created_at < ?';
    params.push(beforeCreatedAt);
  }

  const resolvedAt = customerHistoryTimestampSqlExpr('o');
  const created = normalizeOrderTimestampSqlExpr('o.created_at');
  sql += ` ORDER BY ${resolvedAt} DESC, ${created} DESC, o.id DESC`;

  if (limit) {
    sql += ' LIMIT ?';
    params.push(limit);
  }

  const candidates = db.prepare(sql).all(...params);
  return candidates.filter((order) =>
    orderBelongsToCustomer(order, { telegramId, telegramUsername }),
  );
}

function getLatestReviewForGroup(customerId, groupId) {
  return db.prepare(`
    SELECT *
    FROM product_reviews
    WHERE customer_id = ? AND group_id = ?
    ORDER BY created_at DESC
    LIMIT 1
  `).get(customerId, groupId);
}

function resolveFlavorIdentity(item, groupId, groupName = null) {
  const productId = item?.product_id ? String(item.product_id) : null;
  const variantId = item?.variant_id ? String(item.variant_id) : '';
  const variantName = resolvePurchasedVariantFromOrderItem(item, groupName);
  const normalizedVariantName = normalizePurchasedVariantToken(variantName);
  const dedupeKey = productId
    ? `prod:${productId}:${variantId}`
    : normalizedVariantName
      ? `group:${groupId}:var:${normalizedVariantName}`
      : `group:${groupId}`;
  return {
    productId,
    variantId,
    variantName,
    normalizedVariantName,
    dedupeKey,
  };
}

/**
 * Находит последний отзыв клиента на тот же конкретный вкус/вариант товара
 * (в пределах линейки `groupId`) среди указанных статусов.
 * Разные вкусы или сопротивления одной линейки (разные `product_id` или
 * `variant_id`) не блокируют друг друга.
 */
function findLatestFlavorReview({
  customerId,
  groupId,
  productId = null,
  variantId = '',
  normalizedVariantName = '',
  statuses = [REVIEW_STATUSES.PENDING, REVIEW_STATUSES.APPROVED],
}) {
  if (!statuses.length) return null;
  const statusPlaceholders = statuses.map(() => '?').join(', ');

  if (productId) {
    return db.prepare(`
      SELECT pr.*
      FROM product_reviews pr
      LEFT JOIN order_items oi ON oi.id = pr.order_item_id
      WHERE pr.customer_id = ?
        AND pr.group_id = ?
        AND pr.status IN (${statusPlaceholders})
        AND (
          (oi.product_id = ? AND COALESCE(oi.variant_id, '') = ?)
          OR (
            oi.id IS NULL
            AND (
              (? != '' AND COALESCE(pr.purchased_variant_id, '') = ?)
              OR (? != '' AND LOWER(TRIM(COALESCE(pr.purchased_variant_name, ''))) = ?)
              OR (COALESCE(pr.purchased_variant_id, '') = '' AND COALESCE(TRIM(pr.purchased_variant_name), '') = '')
            )
          )
        )
      ORDER BY pr.created_at DESC, pr.rowid DESC
      LIMIT 1
    `).get(
      customerId,
      groupId,
      ...statuses,
      productId,
      variantId,
      variantId,
      variantId,
      normalizedVariantName,
      normalizedVariantName,
    );
  }

  if (normalizedVariantName) {
    return db.prepare(`
      SELECT pr.*
      FROM product_reviews pr
      WHERE pr.customer_id = ?
        AND pr.group_id = ?
        AND pr.status IN (${statusPlaceholders})
        AND (
          LOWER(TRIM(COALESCE(pr.purchased_variant_name, ''))) = ?
          OR COALESCE(TRIM(pr.purchased_variant_name), '') = ''
        )
      ORDER BY pr.created_at DESC, pr.rowid DESC
      LIMIT 1
    `).get(customerId, groupId, ...statuses, normalizedVariantName);
  }

  return db.prepare(`
    SELECT pr.*
    FROM product_reviews pr
    WHERE pr.customer_id = ?
      AND pr.group_id = ?
      AND pr.status IN (${statusPlaceholders})
    ORDER BY pr.created_at DESC, pr.rowid DESC
    LIMIT 1
  `).get(customerId, groupId, ...statuses);
}

function getLatestReviewForOrderItem(customerId, orderItemId) {
  if (!orderItemId) return null;
  return db.prepare(`
    SELECT *
    FROM product_reviews
    WHERE customer_id = ? AND order_item_id = ? AND status != ?
    ORDER BY created_at DESC, rowid DESC
    LIMIT 1
  `).get(customerId, orderItemId, REVIEW_STATUSES.REJECTED);
}

function resolvePendingModerationBlock({ customerId, groupId, orderId = null, orderItemId = null }) {
  if (orderItemId) {
    const itemReview = getLatestReviewForOrderItem(customerId, orderItemId);
    if (itemReview) {
      return {
        canReview: false,
        reason: itemReview.status === REVIEW_STATUSES.PENDING ? 'pending_moderation' : 'already_reviewed',
        reviewId: itemReview.id,
        existingReview: itemReview,
      };
    }
    return null;
  }

  if (orderId) {
    const scoped = db.prepare(`
      SELECT *
      FROM product_reviews
      WHERE customer_id = ? AND group_id = ? AND order_id = ? AND status = ?
      ORDER BY created_at DESC, rowid DESC
      LIMIT 1
    `).get(customerId, groupId, orderId, REVIEW_STATUSES.PENDING);

    if (scoped) {
      return {
        canReview: false,
        reason: 'pending_moderation',
        reviewId: scoped.id,
        existingReview: scoped,
      };
    }
  }

  const latest = getLatestReviewForGroup(customerId, groupId);
  if (latest?.status === REVIEW_STATUSES.PENDING) {
    return {
      canReview: false,
      reason: 'pending_moderation',
      reviewId: latest.id,
      existingReview: latest,
    };
  }

  return null;
}

function resolveScopedOrderItem(orderId, groupId, orderItemId = null) {
  if (!orderId) return null;
  return orderItemId
    ? db.prepare(`
        SELECT
          oi.id,
          oi.product_id,
          oi.variant_id,
          oi.variant_name,
          oi.product_title,
          oi.group_name,
          oi.base_product_title
        FROM order_items oi
        INNER JOIN products p ON p.id = oi.product_id
        WHERE oi.id = ? AND oi.order_id = ? AND p.groupId = ?
      `).get(orderItemId, orderId, groupId)
    : db.prepare(`
        SELECT
          oi.id,
          oi.product_id,
          oi.variant_id,
          oi.variant_name,
          oi.product_title,
          oi.group_name,
          oi.base_product_title
        FROM order_items oi
        INNER JOIN products p ON p.id = oi.product_id
        WHERE oi.order_id = ? AND p.groupId = ?
        ORDER BY oi.rowid ASC
        LIMIT 1
      `).get(orderId, groupId);
}

function resolveDevBypassEligibility({
  customerId,
  groupId,
  orderId = null,
  orderItemId = null,
}) {
  let scopedOrderId = orderId;
  let scopedItem = null;

  if (orderId) {
    scopedItem = resolveScopedOrderItem(orderId, groupId, orderItemId);
  } else {
    const purchase = db.prepare(`
      SELECT
        oi.id AS order_item_id,
        oi.order_id,
        oi.product_id,
        oi.variant_id,
        oi.variant_name,
        oi.product_title,
        oi.group_name,
        oi.base_product_title
      FROM order_items oi
      INNER JOIN orders o ON o.id = oi.order_id
      INNER JOIN products p ON p.id = oi.product_id
      WHERE o.customer_id = ?
        AND p.groupId = ?
      ORDER BY COALESCE(o.completed_at, o.updated_at, o.created_at) DESC
      LIMIT 1
    `).get(customerId, groupId);

    if (purchase) {
      scopedOrderId = purchase.order_id;
      scopedItem = {
        id: purchase.order_item_id,
        product_id: purchase.product_id,
        variant_id: purchase.variant_id,
        variant_name: purchase.variant_name,
        product_title: purchase.product_title,
        group_name: purchase.group_name,
        base_product_title: purchase.base_product_title,
      };
    }
  }

  const groupName = db.prepare('SELECT name FROM category_groups WHERE id = ?').get(groupId)?.name || null;

  return {
    canReview: true,
    reason: 'dev_test_mode',
    orderId: scopedOrderId,
    orderItemId: scopedItem?.id || orderItemId || null,
    purchasedVariantId: scopedItem?.variant_id || null,
    purchasedVariantName: resolvePurchasedVariantFromOrderItem(scopedItem, groupName),
  };
}

export function getGroupReviewEligibility({
  customerId,
  groupId,
  orderId = null,
  orderItemId = null,
  devBypass = false,
} = {}) {
  if (!customerId || !groupId) {
    return { canReview: false, reason: 'missing_context' };
  }

  // 1) Конкретная строка заказа уже оценена (pending или approved) —
  //    проверяем первой, чтобы старые уже оценённые заказы показывали свой отзыв.
  if (orderItemId) {
    const exactItemBlock = resolvePendingModerationBlock({ customerId, groupId, orderId, orderItemId });
    if (exactItemBlock) return exactItemBlock;
  }

  if (devBypass) {
    if (!orderItemId) {
      const pendingBlock = resolvePendingModerationBlock({ customerId, groupId, orderId });
      if (pendingBlock) return pendingBlock;
    }
    return resolveDevBypassEligibility({ customerId, groupId, orderId, orderItemId });
  }

  const reviewSince = buildReviewEligibilitySinceClause('o');
  let scopedOrderId = orderId;
  let scopedItem = null;

  if (orderId) {
    const targetOrder = db.prepare(`
      SELECT
        o.id,
        o.customer_id,
        o.status,
        CASE WHEN ${reviewSince.sql} THEN 1 ELSE 0 END AS within_review_window
      FROM orders o
      WHERE o.id = ?
    `).get(reviewSince.param, orderId);

    if (!targetOrder || targetOrder.customer_id !== customerId || !COMPLETED_ORDER_STATUSES.has(targetOrder.status)) {
      return { canReview: false, reason: 'not_purchased' };
    }

    scopedItem = resolveScopedOrderItem(orderId, groupId, orderItemId);
    if (!scopedItem) {
      return { canReview: false, reason: 'not_purchased' };
    }

    if (!Number(targetOrder.within_review_window)) {
      return { canReview: false, reason: 'order_too_old' };
    }
  } else {
    const purchase = db.prepare(`
      SELECT
        oi.id AS order_item_id,
        oi.order_id,
        oi.product_id,
        oi.variant_id,
        oi.variant_name,
        oi.product_title,
        oi.group_name,
        oi.base_product_title
      FROM order_items oi
      INNER JOIN orders o ON o.id = oi.order_id
      INNER JOIN products p ON p.id = oi.product_id
      WHERE o.customer_id = ?
        AND p.groupId = ?
        AND o.status IN ('delivered', 'completed')
        AND ${reviewSince.sql}
      ORDER BY ${customerHistoryTimestampSqlExpr('o')} DESC, oi.rowid ASC
      LIMIT 1
    `).get(customerId, groupId, reviewSince.param);

    if (!purchase) {
      const olderPurchase = db.prepare(`
        SELECT 1
        FROM order_items oi
        INNER JOIN orders o ON o.id = oi.order_id
        INNER JOIN products p ON p.id = oi.product_id
        WHERE o.customer_id = ?
          AND p.groupId = ?
          AND o.status IN ('delivered', 'completed')
        LIMIT 1
      `).get(customerId, groupId);
      return { canReview: false, reason: olderPurchase ? 'order_too_old' : 'not_purchased' };
    }

    scopedOrderId = purchase.order_id;
    scopedItem = {
      id: purchase.order_item_id,
      product_id: purchase.product_id,
      variant_id: purchase.variant_id,
      variant_name: purchase.variant_name,
      product_title: purchase.product_title,
      group_name: purchase.group_name,
      base_product_title: purchase.base_product_title,
    };
  }

  // Если orderItemId не передавали явно, проверяем найденную позицию на уже оставленный отзыв.
  if (!orderItemId && scopedItem?.id) {
    const exactItemReview = getLatestReviewForOrderItem(customerId, scopedItem.id);
    if (exactItemReview) {
      return {
        canReview: false,
        reason: exactItemReview.status === REVIEW_STATUSES.PENDING ? 'pending_moderation' : 'already_reviewed',
        reviewId: exactItemReview.id,
        existingReview: exactItemReview,
      };
    }
  }

  const groupName = db.prepare('SELECT name FROM category_groups WHERE id = ?').get(groupId)?.name || null;
  const flavor = resolveFlavorIdentity(scopedItem, groupId, groupName);

  // 2) Pending-отзыв на тот же вкус/вариант (даже из другого заказа) блокирует повторную отправку.
  const pendingFlavorReview = findLatestFlavorReview({
    customerId,
    groupId,
    productId: flavor.productId,
    variantId: flavor.variantId,
    normalizedVariantName: flavor.normalizedVariantName,
    statuses: [REVIEW_STATUSES.PENDING],
  });
  if (pendingFlavorReview) {
    return {
      canReview: false,
      reason: 'pending_moderation',
      reviewId: pendingFlavorReview.id,
      existingReview: pendingFlavorReview,
    };
  }

  // 3) Одобренный отзыв на тот же вкус/вариант включает паузу cooldown_days (по умолчанию 30 дней).
  const cooldownDays = getCooldownDays();
  if (cooldownDays > 0) {
    const latestApproved = findLatestFlavorReview({
      customerId,
      groupId,
      productId: flavor.productId,
      variantId: flavor.variantId,
      normalizedVariantName: flavor.normalizedVariantName,
      statuses: [REVIEW_STATUSES.APPROVED],
    });
    if (latestApproved) {
      const createdAt = new Date(latestApproved.created_at);
      if (!Number.isNaN(createdAt.getTime())) {
        const cooldownEnds = new Date(createdAt.getTime() + cooldownDays * 24 * 60 * 60 * 1000);
        if (Date.now() < cooldownEnds.getTime()) {
          return {
            canReview: false,
            reason: 'cooldown',
            cooldownEndsAt: cooldownEnds.toISOString(),
            reviewId: latestApproved.id,
            existingReview: latestApproved,
          };
        }
      }
    }
  }

  return {
    canReview: true,
    reason: 'eligible',
    orderId: scopedOrderId,
    orderItemId: scopedItem?.id || null,
    purchasedVariantId: scopedItem?.variant_id || null,
    purchasedVariantName: flavor.variantName,
  };
}

function loadOrderItemsGrouped(orderId) {
  const rows = db.prepare(`
    SELECT
      oi.*,
      p.groupId AS group_id,
      p.categoryId AS category_id,
      g.name AS resolved_group_name,
      g.cover_image AS group_cover_image,
      c.slug AS category_slug,
      c.name AS category_name,
      c.cover_image AS category_cover_image,
      c.storefront_filters_profile
    FROM order_items oi
    LEFT JOIN products p ON p.id = oi.product_id
    LEFT JOIN category_groups g ON g.id = p.groupId
    LEFT JOIN categories c ON c.id = p.categoryId
    WHERE oi.order_id = ?
    ORDER BY oi.rowid ASC
  `).all(orderId);

  const byItem = new Map();
  for (const row of rows) {
    // Каждый отдельный товар/вкус в заказе оценивается независимо.
    const itemKey = row.product_id
      ? `prod:${row.product_id}:${row.variant_id || ''}`
      : `item:${row.id}`;
    if (!byItem.has(itemKey)) {
      byItem.set(itemKey, {
        group_id: row.group_id,
        group_name: row.group_name || row.resolved_group_name || null,
        category_id: row.category_id || null,
        category_name: row.category_name || null,
        category_slug: row.category_slug || null,
        category_cover_image: row.category_cover_image || null,
        group_cover_image: row.group_cover_image || null,
        review_category_key: resolveReviewCategoryKey({
          slug: row.category_slug,
          storefrontFiltersProfile: row.storefront_filters_profile,
        }),
        items: [],
      });
    }
    byItem.get(itemKey).items.push({
      id: row.id,
      product_id: row.product_id,
      product_title: row.product_title,
      base_product_title: row.base_product_title || row.product_title,
      group_name: row.group_name || row.resolved_group_name || null,
      variant_id: row.variant_id || null,
      variant_name: row.variant_name || null,
      quantity: Number(row.quantity || 0),
      total_price: Number(row.total_price || 0),
      image: row.group_cover_image || row.category_cover_image || null,
    });
  }
  return [...byItem.values()];
}

function loadOrderStatusTimeline(orderId) {
  return db.prepare(`
    SELECT previous_status, new_status, changed_at, note
    FROM order_status_history
    WHERE order_id = ?
    ORDER BY ${normalizeOrderTimestampSqlExpr('changed_at')} ASC, rowid ASC
  `).all(orderId);
}

function findLastStatusEnteredAt(timeline, status) {
  return timeline.findLast((entry) => entry.new_status === status && entry.changed_at)?.changed_at || null;
}

export function buildOrderFulfillmentMilestones(order, timeline = null) {
  const history = timeline ?? loadOrderStatusTimeline(order.id);
  const submittedAt = order.created_at || null;
  const readyAt = findLastStatusEnteredAt(history, 'in_progress') || order.assembled_at || null;
  // Status history uses SQLite UTC timestamps; completed_at is often ISO UTC.
  // Prefer history so "Собран" and "Выдан" stay on the same clock in the UI.
  let issuedAt = null;

  if (['delivered', 'completed'].includes(order.status)) {
    issuedAt =
      findLastStatusEnteredAt(history, order.status) ||
      order.issued_at ||
      order.completed_at ||
      null;
  }

  const cancelledAt =
    order.status === 'cancelled'
      ? order.cancelled_at || findLastStatusEnteredAt(history, 'cancelled')
      : null;

  return {
    submitted_at: submittedAt,
    ready_at: readyAt,
    issued_at: issuedAt,
    cancelled_at: cancelledAt,
  };
}

function computeFulfillmentDuration(order, timeline) {
  const createdAt = order.created_at ? new Date(order.created_at) : null;
  const completedAt = order.completed_at
    ? new Date(order.completed_at)
    : timeline.length
      ? new Date(timeline[timeline.length - 1].changed_at)
      : null;

  if (!createdAt || !completedAt || Number.isNaN(createdAt.getTime()) || Number.isNaN(completedAt.getTime())) {
    return null;
  }

  const diffMs = Math.max(0, completedAt.getTime() - createdAt.getTime());
  return {
    created_at: order.created_at,
    completed_at: order.completed_at || completedAt.toISOString(),
    duration_minutes: Math.round(diffMs / 60000),
  };
}

export function buildReviewableLinesForOrder(order, customerId, { devBypass = false } = {}) {
  const groups = loadOrderItemsGrouped(order.id);
  return groups
    .filter((group) => group.group_id)
    .map((group) => {
      const primaryItem = group.items[0];
      const eligibility = getGroupReviewEligibility({
        customerId,
        groupId: group.group_id,
        orderId: order.id,
        orderItemId: primaryItem?.id || null,
        devBypass,
      });

      const latestReview = primaryItem?.id
        ? db.prepare(`
            SELECT id, status, rating, created_at
            FROM product_reviews
            WHERE customer_id = ? AND order_id = ? AND (order_item_id = ? OR (order_item_id IS NULL AND group_id = ?))
            ORDER BY created_at DESC
            LIMIT 1
          `).get(customerId, order.id, primaryItem.id, group.group_id)
        : db.prepare(`
            SELECT id, status, rating, created_at
            FROM product_reviews
            WHERE customer_id = ? AND group_id = ? AND order_id = ?
            ORDER BY created_at DESC
            LIMIT 1
          `).get(customerId, group.group_id, order.id);

      return {
        group_id: group.group_id,
        group_name: group.group_name,
        category_id: group.category_id,
        category_name: group.category_name,
        category_cover_image: group.category_cover_image,
        group_cover_image: group.group_cover_image,
        review_category_key: group.review_category_key,
        order_item_id: primaryItem?.id || null,
        purchased_variant_id: primaryItem?.variant_id || null,
        purchased_variant_name: resolvePurchasedVariantFromOrderItem(primaryItem, group.group_name),
        items: group.items,
        eligibility,
        latest_review: latestReview || null,
      };
    });
}

export function buildOrderLineIconsFromGroups(groups, maxVisible = 4) {
  const icons = [];
  const seen = new Set();

  for (const group of groups) {
    const key = group.group_id || group.category_id;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    icons.push({
      category_id: group.category_id,
      group_id: group.group_id,
      category_name: group.category_name,
      group_name: group.group_name,
      image: group.group_cover_image || group.category_cover_image || null,
    });
  }

  return {
    icons: icons.slice(0, maxVisible),
    overflow: Math.max(0, icons.length - maxVisible),
  };
}

function buildOrderHistoryReviewHint(order, customerId, { devBypass = false } = {}) {
  if (!customerId || !['delivered', 'completed'].includes(order.status)) {
    return null;
  }

  const lines = buildReviewableLinesForOrder(order, customerId, { devBypass });
  if (!lines.length) return null;

  const hasReviewable = lines.some((line) => line.eligibility.canReview);
  if (hasReviewable) return null;

  const hasCooldown = lines.some((line) => line.eligibility.reason === 'cooldown');
  if (!hasCooldown) return null;

  return 'Отзыв на этот товар уже оставлен';
}

export function serializeOrderHistoryCard(order, customerId = null, { devBypass = false } = {}) {
  const groups = loadOrderItemsGrouped(order.id);
  const { icons: categoryIcons, overflow: categoryIconsOverflow } =
    buildOrderLineIconsFromGroups(groups);

  const card = {
    id: order.id,
    order_number: order.order_number,
    status: order.status,
    delivery_type: order.delivery_type || 'pickup',
    created_at: order.created_at,
    completed_at: order.completed_at || null,
    final_amount: Number(order.final_amount || 0),
    category_icons: categoryIcons,
    category_icons_overflow: categoryIconsOverflow,
    fulfillment_milestones: buildOrderFulfillmentMilestones(order),
  };

  const reviewHint = buildOrderHistoryReviewHint(order, customerId, { devBypass });
  if (reviewHint) {
    card.review_hint = reviewHint;
  }

  return card;
}

export function serializeOrderDetail(order, customerId, { devBypass = false } = {}) {
  const reviewableLines = buildReviewableLinesForOrder(order, customerId, { devBypass });

  return {
    id: order.id,
    order_number: order.order_number,
    status: order.status,
    delivery_type: order.delivery_type,
    delivery_address: order.delivery_address || null,
    phone: order.phone || null,
    notes: order.notes || null,
    total_amount: Number(order.total_amount || 0),
    discount_amount: Number(order.discount_amount || 0),
    final_amount: Number(order.final_amount || 0),
    created_at: order.created_at,
    updated_at: order.updated_at,
    completed_at: order.completed_at || null,
    fulfillment_milestones: buildOrderFulfillmentMilestones(order),
    reviewable_lines: reviewableLines,
    lottery_hint_text: getReviewSetting('lottery_hint_text', ''),
  };
}

export function getReviewRewardSettings() {
  const rawTarget = Number.parseInt(String(getReviewSetting('review_reward_target', REVIEW_REWARD_TARGET)), 10);
  const target = Number.isInteger(rawTarget) && rawTarget >= 1 && rawTarget <= 1000 ? rawTarget : REVIEW_REWARD_TARGET;

  const rawMinor = Number.parseInt(String(getReviewSetting('review_reward_minor', REVIEW_REWARD_MINOR)), 10);
  const rewardMinor = Number.isInteger(rawMinor) && rawMinor >= 1 ? rawMinor : REVIEW_REWARD_MINOR;

  const rawNotifyEnabled = getReviewSetting('review_reward_notify_enabled', '1');
  const notifyEnabled = rawNotifyEnabled !== '0' && rawNotifyEnabled !== 'false';

  const rawMessage = getReviewSetting('review_reward_notify_message', DEFAULT_REVIEW_REWARD_MESSAGE);
  const notifyMessage =
    typeof rawMessage === 'string' && rawMessage.trim()
      ? rawMessage
      : DEFAULT_REVIEW_REWARD_MESSAGE;

  return {
    target,
    reward_minor: rewardMinor,
    reward_byn: Math.round(rewardMinor) / 100,
    notify_enabled: notifyEnabled,
    notify_message: notifyMessage,
  };
}

export function updateReviewRewardSettings(payload = {}) {
  const target = Number(payload.target);
  if (!Number.isInteger(target) || target < 1 || target > 1000) {
    const err = new Error('Количество отзывов должно быть целым числом от 1 до 1000');
    err.status = 400;
    err.code = 'invalid_review_reward_target';
    throw err;
  }

  const rewardMinor = Number(payload.reward_minor);
  if (!Number.isInteger(rewardMinor) || rewardMinor <= 0) {
    const err = new Error('Сумма вознаграждения должна быть больше 0');
    err.status = 400;
    err.code = 'invalid_review_reward_minor';
    throw err;
  }

  const notifyEnabled = payload.notify_enabled !== false;
  const rawMessage = typeof payload.notify_message === 'string' ? payload.notify_message.trim() : '';
  const notifyMessage = rawMessage || DEFAULT_REVIEW_REWARD_MESSAGE;

  setReviewSetting('review_reward_target', String(target));
  setReviewSetting('review_reward_minor', String(rewardMinor));
  setReviewSetting('review_reward_notify_enabled', notifyEnabled ? '1' : '0');
  setReviewSetting('review_reward_notify_message', notifyMessage);

  return getReviewRewardSettings();
}

function formatBynAmount(minor) {
  const byn = Math.round(Number(minor || 0)) / 100;
  return Number.isInteger(byn) ? String(byn) : byn.toFixed(2).replace(/\.?0+$/, '');
}

export function renderReviewMilestoneMessage({
  template,
  target,
  rewardMinor,
  cashbackBalanceMinor,
  appLink,
  customerName = '',
  customerUsername = '',
  storeName = 'НАВАЛИВАЙ',
}) {
  const base = convertLegacyTelegramMarkup(
    typeof template === 'string' && template.trim() ? template : DEFAULT_REVIEW_REWARD_MESSAGE,
  );
  const resolvedLink = appLink || '';
  const rewardStr = formatBynAmount(rewardMinor);
  const rendered = base
    .replace(/\{review_count\}/gi, escapeTelegramHtml(String(target)))
    .replace(/\{reward_byn\}/gi, escapeTelegramHtml(rewardStr))
    .replace(/\{cashback\}/gi, escapeTelegramHtml(rewardStr))
    .replace(/\{cashback_amount\}/gi, escapeTelegramHtml(rewardStr))
    .replace(/\{cashback_balance\}/gi, escapeTelegramHtml(formatBynAmount(cashbackBalanceMinor)))
    .replace(/\{customer_name\}/gi, escapeTelegramHtml(customerName || 'клиент'))
    .replace(/\{customer_username\}/gi, escapeTelegramHtml(customerUsername || ''))
    .replace(/\{store_name\}/gi, escapeTelegramHtml(storeName || 'НАВАЛИВАЙ'))
    .replace(/\{app_link\}/gi, escapeTelegramHtml(resolvedLink));
  return replaceNotificationActionLinks(rendered);
}

export async function notifyCustomerReviewMilestone({
  customerId,
  rewardProgress = null,
  cashback = null,
  sender = sendViaUserbot,
}) {
  if (!customerId) return { sent: false, reason: 'missing_customer' };
  const settings = getReviewRewardSettings();
  if (!settings.notify_enabled) return { sent: false, reason: 'disabled' };
  if (getActiveBlockForCustomerId(String(customerId))) return { sent: false, reason: 'customer_blocked' };

  const customer = db
    .prepare('SELECT id, telegram_id, telegram_username, first_name, last_name FROM customers WHERE id = ? AND deleted_at IS NULL')
    .get(String(customerId));
  const chatId = customer?.telegram_id ? String(customer.telegram_id).trim() : '';
  if (!chatId) return { sent: false, reason: 'missing_telegram_id' };

  try {
    assertOutgoingRecipientAllowed({
      chatId,
      username: customer.telegram_username,
      context: 'reviews.milestone',
    });
  } catch (err) {
    return { sent: false, reason: err?.code || 'beta_blocked' };
  }

  const summary = cashback || getCustomerCashbackSummary(customerId);
  const appLink = buildBalanceMiniAppUrl();
  const fullName = [customer.first_name, customer.last_name].filter(Boolean).join(' ').trim();
  const text = renderReviewMilestoneMessage({
    template: settings.notify_message,
    target: rewardProgress?.target ?? settings.target,
    rewardMinor: rewardProgress?.reward_minor ?? settings.reward_minor,
    cashbackBalanceMinor: summary?.balanceMinor ?? summary?.balance_minor ?? 0,
    appLink,
    customerName: fullName || customer.telegram_username || 'клиент',
    customerUsername: customer.telegram_username || '',
  });

  const res = await sender({
    chatId,
    text,
    parseMode: TELEGRAM_HTML_PARSE_MODE,
    username: customer.telegram_username || undefined,
    auto: true,
  });

  if (res && res.ok === false) {
    return { sent: false, reason: res.error || 'send_failed' };
  }

  return { sent: true, telegram_message_id: res?.telegram_message_id || null };
}

export function getReviewRewardProgress(customerId) {
  const settings = getReviewRewardSettings();
  let submittedCount = 0;
  if (customerId) {
    const row = db
      .prepare("SELECT COUNT(*) AS cnt FROM product_reviews WHERE customer_id = ? AND status = 'approved'")
      .get(customerId);
    submittedCount = Math.max(0, Number(row?.cnt || 0));
  }
  const remainder = submittedCount % settings.target;
  const remaining = settings.target - remainder;
  return {
    target: settings.target,
    reward_minor: settings.reward_minor,
    reward_byn: settings.reward_byn,
    submitted_count: submittedCount,
    remaining,
  };
}

export function getReviewPromptForCustomer(customer, { devBypass = false } = {}) {
  const rewardProgress = getReviewRewardProgress(customer?.id ?? null);
  if (!customer) return { show: false, reason: 'no_customer', reward_progress: rewardProgress };
  const preferences = buildReviewPreferencesPayload(customer);
  // Предложение оставить отзыв показывается всегда всем клиентам (включая ранее отключавших).

  const orders = findOwnedOrders({
    telegramId: customer.telegram_id,
    telegramUsername: customer.telegram_username,
    statuses: [...COMPLETED_ORDER_STATUSES],
    limit: 20,
  });

  /* Позиции собираем со ВСЕХ заказов, а не с первого попавшегося:
     иначе счётчик показывал «ждёт 1», даже когда на оценку ждут
     несколько покупок из разных заказов. Порядок — от свежих заказов
     к старым, поэтому первым в очереди идёт последний полученный.
     Одинаковый вкус/вариант из разных заказов дедуплицируем — один
     товар не должен появляться в очереди дважды подряд. */
  const queue = [];
  const seenFlavorKeys = new Set();
  for (const order of orders) {
    const lines = buildReviewableLinesForOrder(order, customer.id, { devBypass });
    for (const line of lines) {
      if (!line.eligibility.canReview) continue;
      const primaryItem = line.items?.[0] || null;
      const { dedupeKey } = resolveFlavorIdentity(primaryItem, line.group_id, line.group_name);
      if (seenFlavorKeys.has(dedupeKey)) continue;
      seenFlavorKeys.add(dedupeKey);
      queue.push({ order, line });
    }
  }

  if (queue.length > 0) {
    const primary = queue[0];
    const pendingGroups = queue.map((entry) => ({
      group_id: entry.line.group_id,
      category_id: entry.line.category_id,
      category_name: entry.line.category_name,
      group_name: entry.line.group_name,
      group_cover_image: entry.line.group_cover_image,
      category_cover_image: entry.line.category_cover_image,
    }));
    const { icons: previewIcons, overflow: previewIconsOverflow } =
      buildOrderLineIconsFromGroups(pendingGroups, 5);

    return {
      show: true,
      reason: 'pending_reviews',
      order_id: primary.order.id,
      order_number: primary.order.order_number,
      group_id: primary.line.group_id,
      group_name: primary.line.group_name,
      purchased_variant_name: primary.line.purchased_variant_name,
      order_item_id: primary.line.order_item_id || null,
      pending_review_count: queue.length,
      pending_items: queue.slice(0, 20).map((entry) => ({
        order_id: entry.order.id,
        order_number: entry.order.order_number,
        group_id: entry.line.group_id,
        group_name: entry.line.group_name,
        purchased_variant_name: entry.line.purchased_variant_name,
        order_item_id: entry.line.order_item_id || null,
      })),
      preview_icons: previewIcons,
      preview_icons_overflow: previewIconsOverflow,
      lottery_hint_text: getReviewSetting('lottery_hint_text', ''),
      preferences,
      reward_progress: rewardProgress,
    };
  }

  return { show: false, reason: 'nothing_to_review', preferences, reward_progress: rewardProgress };
}

export function listQuickTags(categoryKey, starRating) {
  return db.prepare(`
    SELECT id, label, insert_text, sort_order
    FROM review_quick_tags
    WHERE category_key = ? AND star_rating = ? AND is_active = 1
    ORDER BY sort_order ASC, label ASC
  `).all(categoryKey, starRating);
}

export function createProductReview({
  customerId,
  orderId,
  groupId,
  orderItemId = null,
  rating,
  bodyText,
  quickTagIds = [],
  isAnonymous = false,
  devBypass = false,
} = {}) {
  const normalizedRating = Number(rating);
  if (!Number.isInteger(normalizedRating) || normalizedRating < 1 || normalizedRating > 5) {
    const err = new Error('invalid_rating');
    err.code = 'invalid_rating';
    throw err;
  }

  const trimmedBody = validateReviewBodyText(bodyText);

  const order = db.prepare(`
    SELECT o.*, c.telegram_id AS customer_telegram_id
    FROM orders o
    LEFT JOIN customers c ON c.id = o.customer_id
    WHERE o.id = ?
  `).get(orderId);

  if (!order || order.customer_id !== customerId) {
    const err = new Error('order_not_found');
    err.code = 'order_not_found';
    throw err;
  }

  if (!COMPLETED_ORDER_STATUSES.has(order.status) && !devBypass) {
    const err = new Error('order_not_reviewable');
    err.code = 'order_not_reviewable';
    throw err;
  }

  const reviewId = randomUUID();
  const now = new Date().toISOString();

  // Проверяем eligibility и вставляем отзыв в одной IMMEDIATE-транзакции,
  // чтобы два одновременных клика не смогли обойти паузу/модерацию.
  const insertReview = db.transaction(() => {
    const eligibility = getGroupReviewEligibility({
      customerId,
      groupId,
      orderId,
      orderItemId,
      devBypass,
    });

    if (!eligibility.canReview) {
      throw createReviewError(eligibility.reason || 'not_eligible', eligibility);
    }

    const groupMeta = db.prepare(`
      SELECT g.id, g.categoryId AS category_id, c.slug, c.storefront_filters_profile
      FROM category_groups g
      LEFT JOIN categories c ON c.id = g.categoryId
      WHERE g.id = ?
    `).get(groupId);

    if (!groupMeta) {
      const err = new Error('group_not_found');
      err.code = 'group_not_found';
      throw err;
    }

    const tagIds = Array.isArray(quickTagIds) ? [...new Set(quickTagIds.map(String))] : [];
    if (tagIds.length > 0) {
      const expectedCategoryKey = resolveReviewCategoryKey({
        slug: groupMeta.slug,
        storefrontFiltersProfile: groupMeta.storefront_filters_profile,
      });
      const placeholders = tagIds.map(() => '?').join(', ');
      const found = db.prepare(
        `SELECT id FROM review_quick_tags
         WHERE id IN (${placeholders}) AND is_active = 1
           AND category_key = ? AND star_rating = ?`,
      ).all(...tagIds, expectedCategoryKey, normalizedRating);
      if (found.length !== tagIds.length) {
        const err = new Error('invalid_quick_tags');
        err.code = 'invalid_quick_tags';
        throw err;
      }
    }

    db.prepare(`
      INSERT INTO product_reviews (
        id, customer_id, order_id, order_item_id, group_id, category_id,
        purchased_variant_id, purchased_variant_name,
        rating, body_text, quick_tag_ids, status, is_anonymous,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      reviewId,
      customerId,
      orderId,
      eligibility.orderItemId || orderItemId || null,
      groupId,
      groupMeta.category_id || null,
      eligibility.purchasedVariantId || null,
      eligibility.purchasedVariantName || null,
      normalizedRating,
      trimmedBody,
      JSON.stringify(tagIds),
      REVIEW_STATUSES.PENDING,
      isAnonymous ? 1 : 0,
      now,
      now,
    );

    return db.prepare('SELECT * FROM product_reviews WHERE id = ?').get(reviewId);
  });

  return insertReview.immediate();
}

/**
 * Одобрить отзыв (pending → approved).
 * Кэшбэк за серию отзывов начисляется строго после одобрения:
 * «оставленным» считается только одобренный отзыв.
 */
export function approveProductReview(reviewId) {
  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    const result = db.prepare(`
      UPDATE product_reviews
      SET status = ?, approved_at = ?, updated_at = ?
      WHERE id = ? AND status = ?
    `).run(REVIEW_STATUSES.APPROVED, now, now, String(reviewId), REVIEW_STATUSES.PENDING);

    if (!result.changes) {
      return null;
    }

    const review = db.prepare('SELECT * FROM product_reviews WHERE id = ?').get(String(reviewId));
    const rewardProgress = getReviewRewardProgress(review?.customer_id ?? null);
    let justAwarded = false;

    if (
      review?.customer_id &&
      rewardProgress.submitted_count > 0 &&
      rewardProgress.submitted_count % rewardProgress.target === 0
    ) {
      addCashbackMinor({
        customerId: review.customer_id,
        deltaMinor: rewardProgress.reward_minor,
        reason: 'review_milestone',
        actor: 'system.review_milestone',
        note: `Кэшбэк за ${rewardProgress.submitted_count} одобренных отзывов`,
      });
      justAwarded = true;
    }

    const cashback = review?.customer_id ? getCustomerCashbackSummary(review.customer_id) : null;
    return {
      review,
      rewardProgress,
      justAwarded,
      cashback,
    };
  });

  return tx();
}

function maskReviewer(customer, review, { viewerCustomerId = null } = {}) {
  if (Number(review.is_anonymous || 0) === 1) {
    return {
      display_name: 'Покупатель',
      photo_url: null,
      is_anonymous: true,
      is_viewer: false,
    };
  }

  const firstName = customer?.first_name || 'Покупатель';
  const lastName = customer?.last_name ? `${customer.last_name.charAt(0)}.` : '';
  return {
    display_name: `${firstName}${lastName ? ` ${lastName}` : ''}`.trim(),
    photo_url: resolvePublicCustomerPhotoUrl(customer, {
      hasDiskCache: hasCustomerPhotoOnDisk(customer?.id),
    }),
    is_anonymous: false,
    is_viewer: Boolean(
      viewerCustomerId
      && customer?.id
      && viewerCustomerId === customer.id,
    ),
  };
}

/**
 * Линейка и все её вложенные на любую глубину.
 *
 * Родительская линейка своих товаров не продаёт, но под ней лежат
 * линейки с товарами. Для счётчика отзывов этого мало: у PODONKI
 * своих отзывов ноль, а у его вложенных — больше сотни, и покупатель
 * видел пустую строку. UNION, а не UNION ALL: если линейка окажется
 * вложенной сама в себя, повтор строки оборвёт рекурсию.
 */
const GROUP_WITH_DESCENDANTS_SQL = `
  WITH RECURSIVE tree(id) AS (
    SELECT id FROM category_groups WHERE id = ?

    UNION

    SELECT child.id
    FROM category_groups child
    JOIN tree ON child.parent_group_id = tree.id
  )
  SELECT id FROM tree
`;

export function getPublicGroupReviews(
  groupId,
  { limit = 20, offset = 0, viewerCustomerId = null } = {},
) {
  /* Отзывы считаем по всей ветке, включая вложенные линейки: у
     родительской своих отзывов обычно нет. */
  const groupIds = db.prepare(GROUP_WITH_DESCENDANTS_SQL).all(groupId).map((row) => row.id);
  const placeholders = groupIds.map(() => "?").join(", ");
  const summary = db.prepare(`
    SELECT
      COUNT(*) AS review_count,
      AVG(rating) AS average_rating
    FROM product_reviews
    WHERE group_id IN (${placeholders}) AND status = ?
  `).get(...groupIds, REVIEW_STATUSES.APPROVED);

  /* Сколько линеек в ветке дали отзывы — для подписи в родительской. */
  const reviewedGroups = db.prepare(`
    SELECT COUNT(DISTINCT group_id) AS cnt
    FROM product_reviews
    WHERE group_id IN (${placeholders}) AND status = ?
  `).get(...groupIds, REVIEW_STATUSES.APPROVED).cnt;

  const groupName = db.prepare('SELECT name FROM category_groups WHERE id = ?').get(groupId)?.name || null;

  const rows = db.prepare(`
    SELECT
      pr.*,
      c.id AS customer_id_ref,
      c.first_name,
      c.last_name,
      c.photo_url,
      oi.variant_name AS order_item_variant_name,
      oi.product_title AS order_item_product_title,
      oi.group_name AS order_item_group_name,
      oi.base_product_title AS order_item_base_product_title
    FROM product_reviews pr
    LEFT JOIN customers c ON c.id = pr.customer_id
    LEFT JOIN order_items oi ON oi.id = pr.order_item_id
    WHERE pr.group_id IN (${placeholders}) AND pr.status = ?
    ORDER BY pr.approved_at DESC, pr.created_at DESC
    LIMIT ? OFFSET ?
  `).all(...groupIds, REVIEW_STATUSES.APPROVED, limit, offset);

  /* Быстрые теги из выдачи убраны: раздел управления ими снят,
     и в интерфейсе их больше нет. */

  return {
    group_id: groupId,
    review_count: Number(summary?.review_count || 0),
    average_rating: summary?.average_rating ? Number(summary.average_rating) : null,
    /* Сколько линеек в ветке: у родительской отзывы приходят от
       вложенных, и подпись говорит об этом прямо. */
    reviewed_groups: Number(reviewedGroups || 0),
    nested_groups: groupIds.length - 1,
    manager: getManagerReviewBlock(),
    items: rows.map((row) => {

      const purchasedVariantName =
        row.purchased_variant_name
        || resolvePurchasedVariantName({
          variantName: row.order_item_variant_name,
          productTitle: row.order_item_product_title,
          baseProductTitle: row.order_item_base_product_title,
          groupName: row.order_item_group_name || groupName,
        });

      return {
        id: row.id,
        rating: row.rating,
        body_text: row.body_text,
        purchased_variant_name: purchasedVariantName || null,
        reviewer: maskReviewer(
          {
            id: row.customer_id_ref,
            first_name: row.first_name,
            last_name: row.last_name,
            photo_url: row.photo_url,
          },
          row,
          { viewerCustomerId },
        ),
        manager_reply: row.manager_reply || null,
        manager_replied_at: row.manager_replied_at || null,
        created_at: row.created_at,
        approved_at: row.approved_at || null,
      };
    }),
  };
}

export function updateCustomerReviewPreferences(customerId, { optOut, preferAnonymous } = {}) {
  const fields = [];
  const params = [];

  if (optOut !== undefined) {
    fields.push('reviews_opt_out = ?');
    params.push(optOut ? 1 : 0);
  }
  if (preferAnonymous !== undefined) {
    fields.push('reviews_prefer_anonymous = ?');
    params.push(preferAnonymous ? 1 : 0);
  }

  if (fields.length === 0) return null;

  fields.push("updated_at = DATETIME('now')");
  params.push(customerId);

  db.prepare(`UPDATE customers SET ${fields.join(', ')} WHERE id = ?`).run(...params);
  return db.prepare(`
    SELECT id, reviews_opt_out, reviews_prefer_anonymous
    FROM customers WHERE id = ?
  `).get(customerId);
}

export function countCustomerReviewsInBusinessMonth(customerId, monthOffset = 0) {
  const { start, end } = getBusinessPeriodRange('month', monthOffset);
  const startIso = start.toISOString();
  const endIso = end.toISOString();

  const row = db.prepare(`
    SELECT COUNT(*) AS count
    FROM product_reviews
    WHERE customer_id = ?
      AND status = ?
      AND COALESCE(approved_at, created_at) >= ?
      AND COALESCE(approved_at, created_at) < ?
  `).get(customerId, REVIEW_STATUSES.APPROVED, startIso, endIso);

  return Number(row?.count || 0);
}

/**
 * Плоский список всех одобренных отзывов по всем товарам + агрегат.
 *
 * Отличие от getPublicGroupReviews: тот отдаёт отзывы одного товара,
 * этот — общий поток для плашки на главной и экрана «все отзывы».
 * Считаются только APPROVED: pending ждут модерации, rejected
 * отклонены и в публичный список попадать не должны.
 *
 * Средняя оценка отбрасывается до одного знака, а не округляется:
 * 4.9529 даёт «4,9», а не «5,0». Так честнее — при восьми отзывах
 * ниже пятёрки «5,0» читалось бы как завышение.
 */
export function getPublicReviewsFeed({
  limit = 20,
  offset = 0,
  viewerCustomerId = null,
  groupId = null,
} = {}) {
  /* Фильтр по линейке: тот же список, что на главной, но для карточки
     товара. Вид и данные одинаковые — отличается только выборка. */
  const groupFilter = groupId ? ' AND group_id = ?' : '';
  const groupParams = groupId ? [groupId] : [];

  const summary = db.prepare(`
    SELECT
      COUNT(*) AS review_count,
      AVG(rating) AS average_rating
    FROM product_reviews
    WHERE status = ?${groupFilter}
  `).get(REVIEW_STATUSES.APPROVED, ...groupParams);

  const rows = db.prepare(`
    SELECT
      pr.*,
      c.id AS customer_id_ref,
      c.first_name,
      c.last_name,
      c.photo_url,
      cg.name AS group_name,
      oi.variant_name AS order_item_variant_name,
      oi.product_title AS order_item_product_title,
      oi.group_name AS order_item_group_name,
      oi.base_product_title AS order_item_base_product_title,
      /* Обложка товара (position = 0). Берём по base_product_id, а если
         его нет — по product_id: у вариантов фото лежит на базовом
         товаре, у обычных позиций — на самом товаре. */
      (SELECT url FROM product_images
        WHERE productId = COALESCE(oi.base_product_id, oi.product_id)
        ORDER BY position LIMIT 1) AS product_image_url,
      /* Признак, что у группы есть обложка: саму картинку в ответ не
         кладём — это base64 на десятки килобайт, и список из 20
         отзывов раздувался до 1.3 МБ. Клиент возьмёт её по адресу
         /api/category-groups/:id/cover. */
      CASE WHEN cg.cover_image IS NOT NULL AND cg.cover_image != ''
        THEN 1 ELSE 0 END AS has_group_cover
    FROM product_reviews pr
    LEFT JOIN customers c ON c.id = pr.customer_id
    LEFT JOIN category_groups cg ON cg.id = pr.group_id
    LEFT JOIN order_items oi ON oi.id = pr.order_item_id
    WHERE pr.status = ?${groupId ? ' AND pr.group_id = ?' : ''}
    ORDER BY COALESCE(pr.approved_at, pr.created_at) DESC, pr.created_at DESC
    LIMIT ? OFFSET ?
  `).all(REVIEW_STATUSES.APPROVED, ...groupParams, limit, offset);

  /* Быстрые теги из выдачи убраны: раздел управления ими снят,
     и в интерфейсе их больше нет. */

  const reviewCount = Number(summary?.review_count || 0);
  const rawAverage = summary?.average_rating ? Number(summary.average_rating) : null;

  return {
    review_count: reviewCount,
    // Отбрасывание, не округление: Math.trunc(49.529) / 10 = 4.9.
    average_rating: rawAverage === null ? null : Math.trunc(rawAverage * 10) / 10,
    items: rows.map((row) => {

      const purchasedVariantName =
        row.purchased_variant_name
        || resolvePurchasedVariantName({
          variantName: row.order_item_variant_name,
          productTitle: row.order_item_product_title,
          baseProductTitle: row.order_item_base_product_title,
          groupName: row.order_item_group_name || row.group_name,
        });

      return {
        id: row.id,
        rating: row.rating,
        body_text: row.body_text,
        group_id: row.group_id || null,
        group_name: row.group_name || null,
        // Картинка товара: своя, иначе обложка группы по её адресу.
        // null — нет ни того, ни другого, клиент покажет заглушку.
        product_image_url:
          row.product_image_url
          || (Number(row.has_group_cover) === 1 && row.group_id
            ? `/api/category-groups/${encodeURIComponent(row.group_id)}/cover`
            : null),
        purchased_variant_name: purchasedVariantName || null,
        reviewer: maskReviewer(
          {
            id: row.customer_id_ref,
            first_name: row.first_name,
            last_name: row.last_name,
            photo_url: row.photo_url,
          },
          row,
          { viewerCustomerId },
        ),
        created_at: row.created_at,
        approved_at: row.approved_at || null,
      };
    }),
  };
}
