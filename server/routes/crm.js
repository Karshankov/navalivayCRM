import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { resolveUploadsSubdir } from '../utils/uploads-dir.js';
import {
  listStoryChannelsViaUserbot,
  checkStoryChannelViaUserbot,
} from '../utils/userbot-client.js';
import { getDeliverySettings, saveDeliverySettings } from '../utils/delivery-settings.js';
import {
  getBadWeatherSettings,
  saveBadWeatherSettings,
  setBadWeatherEnabledFlag,
  previewActiveOrdersForBadWeather,
  applyBadWeatherToActiveOrders,
  publishBadWeatherStory,
  deleteActiveBadWeatherStory,
} from '../utils/bad-weather-service.js';
import { BAD_WEATHER_FEATURE_ENABLED } from '../../shared/feature-flags.js';
import {
  getCustomerCashbackSummary,
  getCustomerLoyaltyStamps,
  adjustCashbackManual,
  migrateStampsToCashback,
  migrateCustomerStampsToCashback,
  previewStampsMigration,
  getCashbackSettings,
  setCashbackSettings,
  notifyCustomerManualCashbackAdjust,
} from '../utils/cashback-service.js';
import express from 'express';
import { db } from '../db.js';
import { findCrmInviter } from '../utils/crm-inviter-lookup.js';
import { authMiddleware } from '../auth.js';
import { getActiveWholesaleTiers } from '../wholesale-service.js';
import {
  isDashboardLockActive,
  isDashboardTokenValid,
} from '../utils/dashboard-access.js';
import {
  getBusinessCalendarDayRange,
  getBusinessCalendarMonthRange,
  getBusinessDayLabel,
  getBusinessPeriodRange,
  shiftBusinessCalendarDate,
  toSqliteUtcString,
} from '../utils/business-time.js';
import { queryTopSalesGroups } from '../utils/top-sales-groups.js';
import { queryCrmFinancialStats } from '../utils/crm-financial-stats.js';
import { queryCrmCustomersAnalytics } from '../utils/crm-customers-analytics.js';
import { getLatestPickupCellAssignment } from '../utils/pickup-cells.js';
import {
  REVIEW_STATUSES,
  approveProductReview,
  disableReviewQaModes,
  getReviewRewardSettings,
  getReviewSetting,
  getReviewSettingsResponse,
  notifyCustomerReviewMilestone,
  setQaUsernames,
  setReviewSetting,
  updateReviewRewardSettings,
} from '../utils/product-reviews.js';
import { runReviewQaSeed } from '../utils/review-qa-seed.js';
import {
  PENDING_ACTIVE_PREDICATE,
  computeBlockUntil,
  createBlock,
  deletePendingBan,
  getActiveBlockForCustomerId,
  getActiveBlockForTelegramId,
  getCustomerBlockById,
  getPendingBanForUsername,
  serializeBlock,
  unblockCustomerBlock,
} from '../utils/customer-blocks.js';
import {
  clearCustomerNote,
  listPendingCustomerNotes,
  sanitizeCustomerNote,
  serializePendingNote,
  touchKanbanOrdersForCustomer,
  upsertCustomerNote,
} from '../utils/customer-notes.js';
import { formatBlockNotifyMessage } from '../utils/block-notify-message.js';
import {
  createOrMergePosCustomer,
  getCustomerPurchaseHistory,
  searchCustomers,
  softDeleteCustomer,
} from '../utils/pos-customers.js';
import {
  CLIENT_CODE_LOOKUP_RESULT,
  lookupClientCode,
} from '../utils/client-code-lookup.js';
import { normalizePickupBarcode } from '../utils/pickup-barcode.js';
import { createPermissionAccessMiddleware } from '../utils/staff-service.js';
import {
  getCrmCustomerReferralDetails,
  getReferralProgramSettings,
  setCustomerCustomReferralTerms,
  updateReferralProgramSettings,
} from '../utils/referral-program-service.js';
import {
  PAUSE_REASONS,
  computeLowStockGroups,
  getGroupStockItems,
  getLowStockSummary,
  pauseGroup,
  resumeGroup,
} from '../utils/low-stock-groups.js';
import {
  listAllAgreements,
  createAgreement,
  updateAgreement,
  deleteAgreement,
} from '../utils/agreements.js';
import { createStaffAccessMiddleware } from '../utils/staff-service.js';
import {
  addCardDailyIncrease,
  addManualCardOperation,
  deleteManualCardOperation,
  adjustCardDailyLimit,
  applyCardTariffToAccount,
  approveCardLimitRequest,
  clearCardAccountCooldown,
  findCardAccountProfileByUsername,
  fromMinorUnits,
  getCardAdminSnapshot,
  getCardCustomerSnapshot,
  getCardGlobalSettings,
  normalizeTelegramUsername,
  setCardAccount,
  setCardAccountCooldownDays,
  setCardGlobalSettings,
  setCardMonthlyLimit,
  toMinorUnits,
} from '../utils/card-payment-service.js';
import {
  BOT_STATUS_EVENTS,
  listBusinessConnections,
  getActiveBusinessConnection,
  listQuickReplies,
  createQuickReply,
  updateQuickReply,
  deleteQuickReply,
  matchQuickReply,
  normalizeForMatch,
  listStatusTemplates,
  upsertStatusTemplate,
  generateVerificationCode,
  attachVerificationCode,
  getStatusTemplate,
  renderTemplate,
  normalizeCustomerOrderTerminology,
  isAutoReplyEnabled,
  setAutoReplyEnabled,
  getAutoReplyCooldownMinutes,
  setAutoReplyCooldownMinutes,
  getAutoReplyBlockers,
  countAutoReplyHits,
  AUTO_REPLY_COOLDOWN_DEFAULT_MINUTES,
  AUTO_REPLY_COOLDOWN_MAX_MINUTES,
  getRecentLogCount,
  listBotLog,
  logBotMessage,
} from '../utils/business-bot.js';
import {
  sendBusinessMessage,
  checkBotTokenLive,
} from '../utils/telegram-business-api.js';
import {
  convertLegacyTelegramMarkup,
  TELEGRAM_HTML_PARSE_MODE,
} from '../utils/telegram-message-format.js';
import {
  sendViaUserbot,
  isUserbotAvailable,
  getUserbotHealth,
  fetchUserbotCustomEmojis,
  fetchUserbotCustomEmojiThumb,
  listUserbotQuickReplies,
} from '../utils/userbot-client.js';
import {
  DISCOUNT_BLOCK_NOTIFY_TEMPLATE_KEY,
} from '../migrations/add_customer_discount_block.js';
import {
  discountBlockUntilFromDate,
  getDiscountBlockNotifyTemplate,
  getDiscountBlockStatus,
  renderDiscountBlockMessage,
} from '../utils/customer-discount-block.js';
import { gateSendCustomTelegramForCrmBlock } from '../utils/crm-telegram-outbound.js';
import {
  addDisallowedInviterUsernames,
  createInviteBan,
  createInviteBanByUsername,
  grantStaffAccess,
  getCustomerAuthorizationInfo,
  isReferralAuthorizationEnabled,
  listDisallowedInviterUsernames,
  listDisallowedInviterUsernamesPage,
  listInviteBansPage,
  listReferralAuthorizationsPage,
  listStaffAccessGrantsPage,
  getCustomerListCounts,
  listInviteBans,
  listReferralAuthorizations,
  listStaffAccessGrants,
  removeDisallowedInviterUsername,
  removeInviteBan,
  removePendingInviteBan,
  removePendingStaffAccess,
  revokeStaffAccess,
  setReferralAuthorizationEnabled,
} from '../utils/referral-authorization.js';

import { parseListPaging } from '../utils/list-paging.js';
import { listBlocksPage } from '../utils/customer-blocks.js';
import { getGomelWeather } from '../utils/gomel-weather.js';

export const crmRouter = express.Router();
const staffManagerAccess = createStaffAccessMiddleware({ manager: true });

crmRouter.get('/api/admin/crm/weather', authMiddleware, requireBadWeatherFeature, async (req, res) => {
  try {
    const forceRefresh = req.query?.refresh === '1';
    const weather = await getGomelWeather({ forceRefresh });
    return res.json(weather);
  } catch (error) {
    console.error('[crm] Weather fetch error:', error?.message || error);
    return res.status(502).json({ error: 'weather_unavailable' });
  }
});

function requireBadWeatherFeature(_req, res, next) {
  if (!BAD_WEATHER_FEATURE_ENABLED) {
    return res.status(404).json({
      error: 'feature_disabled',
      message: 'Функция «Плохая погода» временно отключена',
    });
  }
  return next();
}

crmRouter.get('/api/admin/crm/bad-weather', authMiddleware, requireBadWeatherFeature, (_req, res) => {
  try {
    const settings = getBadWeatherSettings();
    const preview = previewActiveOrdersForBadWeather(settings);
    return res.json({
      ...settings,
      preview,
    });
  } catch (error) {
    console.error('[crm] Get bad weather settings error:', error);
    return res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.put('/api/admin/crm/bad-weather', authMiddleware, requireBadWeatherFeature, (req, res) => {
  try {
    const updated = saveBadWeatherSettings(req.body || {});
    const preview = previewActiveOrdersForBadWeather(updated);
    return res.json({
      ...updated,
      preview,
    });
  } catch (error) {
    const status = error?.status || 500;
    return res.status(status).json({ error: error?.code || 'failed', message: error.message });
  }
});

const badWeatherStoryStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = resolveUploadsSubdir('bad-weather');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.jpg';
    cb(null, `story_${Date.now()}_${randomUUID().slice(0, 8)}${safeExt}`);
  },
});

const badWeatherStoryUpload = multer({
  storage: badWeatherStoryStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(jpeg|jpg|png|webp)$/i.test(file.mimetype || '')) {
      cb(null, true);
    } else {
      cb(new Error('Поддерживаются только изображения JPG, PNG или WEBP'));
    }
  },
});

crmRouter.post(
  '/api/admin/crm/bad-weather/story-image',
  authMiddleware,
  requireBadWeatherFeature,
  (req, res) => {
    badWeatherStoryUpload.single('image')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ error: 'upload_failed', message: err.message });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'file_required', message: 'Выберите файл изображения' });
      }
      const url = `/uploads/bad-weather/${req.file.filename}`;
      return res.json({ ok: true, url });
    });
  },
);

crmRouter.get('/api/admin/crm/bad-weather/story-channels', authMiddleware, requireBadWeatherFeature, async (_req, res) => {
  try {
    const result = await listStoryChannelsViaUserbot();
    return res.json(result);
  } catch (error) {
    return res.status(502).json({ ok: false, error: error.message, channels: [] });
  }
});

crmRouter.post('/api/admin/crm/bad-weather/story-check', authMiddleware, requireBadWeatherFeature, async (req, res) => {
  try {
    const channel = String(req.body?.channel || '').trim();
    if (!channel) {
      return res.status(400).json({ ok: false, error: 'channel_required' });
    }
    const result = await checkStoryChannelViaUserbot(channel);
    return res.json(result);
  } catch (error) {
    return res.status(502).json({ ok: false, error: error.message });
  }
});

crmRouter.post('/api/admin/crm/bad-weather/story-publish', authMiddleware, requireBadWeatherFeature, async (_req, res) => {
  try {
    const storyResult = await publishBadWeatherStory({ force: true });
    const settings = getBadWeatherSettings();
    return res.json({
      ok: Boolean(storyResult.published),
      story_result: storyResult,
      story: settings.story,
    });
  } catch (error) {
    console.error('[crm] Manual bad weather story publish error:', error);
    return res.status(500).json({ ok: false, error: 'failed', message: error.message });
  }
});

crmRouter.post('/api/admin/crm/bad-weather/toggle', authMiddleware, requireBadWeatherFeature, async (req, res) => {
  try {
    const nextEnabled = Boolean(req.body?.enabled);
    const prevEnabled = getBadWeatherSettings().enabled;
    setBadWeatherEnabledFlag(nextEnabled);

    let applied = null;
    let storyResult = null;
    if (nextEnabled) {
      applied = await applyBadWeatherToActiveOrders();
      storyResult = await publishBadWeatherStory({ force: false });
    } else {
      storyResult = await deleteActiveBadWeatherStory();
    }

    const settings = getBadWeatherSettings();
    const preview = previewActiveOrdersForBadWeather(settings);
    return res.json({
      ...settings,
      prev_enabled: prevEnabled,
      applied,
      story_result: storyResult,
      preview,
    });
  } catch (error) {
    console.error('[crm] Toggle bad weather error:', error);
    return res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Card payments are intentionally available to every authenticated CRM user
// who is on the orders page. These routes do not use shift middleware and do
// not write staff activity events.
crmRouter.get('/api/admin/crm/card-payments', authMiddleware, (req, res) => {
  try {
    return res.json(getCardAdminSnapshot());
  } catch (error) {
    console.error('[crm] Card payments snapshot error:', error);
    return res.status(500).json({ error: 'card_payment_snapshot_failed' });
  }
});

crmRouter.put('/api/admin/crm/card-payments/settings', authMiddleware, (req, res) => {
  try {
    const payload = {};
    if (req.body?.max_order !== undefined) {
      const amountMinor = toMinorUnits(req.body.max_order);
      if (amountMinor <= 0) {
        return res.status(400).json({ error: 'invalid_max_order_limit' });
      }
      payload.maxOrderMinor = amountMinor;
    }
    if (req.body?.cooldown_hours !== undefined) {
      const hours = Number(req.body.cooldown_hours);
      if (!Number.isInteger(hours) || hours < 0 || hours > 720) {
        return res.status(400).json({ error: 'invalid_cooldown_hours' });
      }
      payload.cooldownHours = hours;
    }
    setCardGlobalSettings(payload);
    return res.json(getCardAdminSnapshot());
  } catch (error) {
    return res.status(400).json({ error: error.message || 'card_settings_update_failed' });
  }
});

crmRouter.put('/api/admin/crm/card-payments/monthly-limit', authMiddleware, (req, res) => {
  try {
    const monthKey = String(req.body?.month_key || '').trim();
    const amountMinor = toMinorUnits(req.body?.amount);
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      return res.status(400).json({ error: 'invalid_month_key' });
    }
    setCardMonthlyLimit(monthKey, amountMinor);
    return res.json(getCardAdminSnapshot());
  } catch (error) {
    return res.status(400).json({ error: error.message || 'invalid_monthly_limit' });
  }
});

// Корректировка дневного лимита дельтой: положительная = увеличить,
// отрицательная = уменьшить. Месячный лимит не меняется напрямую, но план
// будущих дней пересчитывается из остатка месяца автоматически.
crmRouter.post('/api/admin/crm/card-payments/daily-adjust', authMiddleware, (req, res) => {
  try {
    // Дельта может быть отрицательной (уменьшение) — валидируем знак сами,
    // toMinorUnits rejects < 0.
    const raw = Number(req.body?.delta);
    if (!Number.isFinite(raw) || raw === 0) {
      return res.status(400).json({ error: 'invalid_amount' });
    }
    const deltaMinor = Math.round((Math.abs(raw) + Number.EPSILON) * 100) * Math.sign(raw);
    adjustCardDailyLimit(deltaMinor, req.user?.u || 'admin');
    return res.json(getCardAdminSnapshot());
  } catch (error) {
    return res.status(400).json({ error: error.message || 'daily_adjust_failed' });
  }
});

// Поиск карточного профиля клиента по @username (для быстрой карточки в CRM).
crmRouter.get('/api/admin/crm/card-payments/profile/:username', authMiddleware, (req, res) => {
  try {
    const profile = findCardAccountProfileByUsername(req.params.username);
    if (!profile) return res.status(404).json({ error: 'card_profile_not_found' });
    return res.json(profile);
  } catch (error) {
    return res.status(400).json({ error: error.message || 'card_profile_search_failed' });
  }
});

// ── Настройки клиента: оптовый минимум ──────────────────────────────────────
// Персональный минимум опта по Telegram username. Ссылка и цены уровня
// не меняются — двигается только минимальное количество позиций.

function findCustomerByUsernameForWholesaleSettings(rawUsername) {
  const username = String(rawUsername || '').trim().replace(/^@/, '');
  if (!username) {
    return null;
  }

  // Username не уникален (уникален telegram_id): при совпадении берём
  // клиента с самым свежим заказом.
  return db.prepare(`
    SELECT c.id, c.telegram_id, c.telegram_username, c.first_name, c.last_name,
      c.wholesale_min_override, c.total_orders, c.notes,
      c.discount_blocked_until, c.discount_block_comment
    FROM customers c
    WHERE c.telegram_username = ? COLLATE NOCASE AND c.deleted_at IS NULL
    ORDER BY (SELECT MAX(o.created_at) FROM orders o WHERE o.customer_id = c.id) DESC
    LIMIT 1
  `).get(username) || null;
}

function serializeWholesaleCustomer(customerRow) {
  if (!customerRow) {
    return null;
  }

  return {
    id: customerRow.id,
    telegram_id: customerRow.telegram_id === null || customerRow.telegram_id === undefined
      ? null
      : String(customerRow.telegram_id),
    telegram_username: customerRow.telegram_username || null,
    first_name: customerRow.first_name || null,
    last_name: customerRow.last_name || null,
    wholesale_min_override: customerRow.wholesale_min_override === null
      || customerRow.wholesale_min_override === undefined
      ? null
      : Number(customerRow.wholesale_min_override),
    discount_block: getDiscountBlockStatus(customerRow),
  };
}

crmRouter.get('/api/admin/crm/wholesale-settings/:username', authMiddleware, (req, res) => {
  try {
    const customerRow = findCustomerByUsernameForWholesaleSettings(req.params.username);
    if (!customerRow) {
      return res.status(404).json({ error: 'customer_not_found', message: 'Клиент с таким username не найден' });
    }

    const tiers = getActiveWholesaleTiers().map((tier) => ({
      id: tier.id,
      code: tier.code,
      label: tier.label,
      min_order_quantity: tier.minOrderQuantity === null || tier.minOrderQuantity === undefined
        ? null
        : Number(tier.minOrderQuantity),
      sort_order: Number(tier.sortOrder ?? 0),
    }));

    const activeWholesaleOrder = db.prepare(`
      SELECT id, order_number, wholesale_tier_label, wholesale_min_quantity
      FROM orders
      WHERE customer_id = ? AND is_wholesale = 1 AND status IN ('new', 'in_progress')
      ORDER BY created_at DESC
      LIMIT 1
    `).get(customerRow.id) || null;

    return res.json({
      customer: serializeWholesaleCustomer(customerRow),
      tiers,
      active_wholesale_order: activeWholesaleOrder
        ? {
          id: activeWholesaleOrder.id,
          order_number: activeWholesaleOrder.order_number,
          wholesale_tier_label: activeWholesaleOrder.wholesale_tier_label || null,
          wholesale_min_quantity: activeWholesaleOrder.wholesale_min_quantity === null
            || activeWholesaleOrder.wholesale_min_quantity === undefined
            ? null
            : Number(activeWholesaleOrder.wholesale_min_quantity),
        }
        : null,
    });
  } catch (error) {
    console.error('[crm] Failed to load wholesale settings:', error);
    return res.status(500).json({ error: 'wholesale_settings_failed', message: error.message });
  }
});

crmRouter.put('/api/admin/crm/wholesale-settings/:username', authMiddleware, (req, res) => {
  try {
    const customerRow = findCustomerByUsernameForWholesaleSettings(req.params.username);
    if (!customerRow) {
      return res.status(404).json({ error: 'customer_not_found', message: 'Клиент с таким username не найден' });
    }

    const { min_quantity: minQuantity } = req.body || {};

    if (minQuantity !== null && minQuantity !== undefined) {
      if (typeof minQuantity !== 'number' || !Number.isInteger(minQuantity) || minQuantity < 1 || minQuantity > 10000) {
        return res.status(400).json({ error: 'invalid_min_quantity', message: 'Минимум — целое число от 1 до 10000 позиций' });
      }
    }

    const normalized = minQuantity === null || minQuantity === undefined ? null : Number(minQuantity);
    db.prepare(`
      UPDATE customers
      SET wholesale_min_override = ?, updated_at = DATETIME('now')
      WHERE id = ?
    `).run(normalized, customerRow.id);

    const updated = db
      .prepare('SELECT id, telegram_id, telegram_username, first_name, last_name, wholesale_min_override FROM customers WHERE id = ?')
      .get(customerRow.id);

    return res.json({ ok: true, customer: serializeWholesaleCustomer(updated) });
  } catch (error) {
    console.error('[crm] Failed to save wholesale settings:', error);
    return res.status(500).json({ error: 'wholesale_settings_save_failed', message: error.message });
  }
});

// Единый хаб действий с клиентом: агрегирует всё, что CRM показывает в
// карточке клиента — блокировку, авторизацию, запрет приглашений, пригласившего,
// карточный профиль, оптовый минимум и последние заказы. Всё читается точечно
// по одному клиенту. Принимает @username, username или числовой Telegram ID.
// Если клиента ещё нет в базе («призрак»), собирает ответ из отложенных записей.
const HUB_USERNAME_RE = /^[a-zA-Z0-9_]{5,32}$/;

function findCustomerByTelegramIdForHub(telegramId) {
  return db.prepare(`
    SELECT c.id, c.telegram_id, c.telegram_username, c.first_name, c.last_name,
      c.wholesale_min_override, c.total_orders, c.notes,
      c.discount_blocked_until, c.discount_block_comment,
      c.access_authorized_at, c.access_authorization_source, c.access_authorized_by,
      c.bot_verified_at
    FROM customers c
    WHERE c.telegram_id = ? AND c.deleted_at IS NULL
    LIMIT 1
  `).get(String(telegramId)) || null;
}

function loadHubAuthorizationFields(customerRow) {
  return db.prepare(`
    SELECT access_authorized_at, access_authorization_source, access_authorized_by, bot_verified_at
    FROM customers WHERE id = ?
  `).get(customerRow.id) || {};
}

function serializeHubTiers() {
  return getActiveWholesaleTiers().map((tier) => ({
    id: tier.id,
    code: tier.code,
    label: tier.label,
    min_order_quantity: tier.minOrderQuantity === null || tier.minOrderQuantity === undefined
      ? null
      : Number(tier.minOrderQuantity),
    sort_order: Number(tier.sortOrder ?? 0),
  }));
}

// Сводка по клиенту для блока «Статистика»: только выданные заказы считаются покупками.
function loadCustomerHubStats(customerId) {
  const orders = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status IN ('new', 'in_progress') THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN status IN ('delivered', 'completed') THEN 1 ELSE 0 END) AS delivered,
      SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
      SUM(CASE WHEN status IN ('delivered', 'completed') THEN COALESCE(final_amount, total_amount, 0) ELSE 0 END) AS spent,
      MIN(CASE WHEN status IN ('delivered', 'completed') THEN created_at END) AS first_order_at,
      MAX(CASE WHEN status IN ('delivered', 'completed') THEN created_at END) AS last_order_at
    FROM orders
    WHERE customer_id = ?
  `).get(customerId) || {};
  const invites = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN EXISTS (
        SELECT 1 FROM orders o
        WHERE o.customer_id = cr.invitee_customer_id AND o.status IN ('delivered', 'completed')
      ) THEN 1 ELSE 0 END) AS with_orders
    FROM customer_referrals cr
    WHERE cr.inviter_customer_id = ?
  `).get(customerId) || {};
  const favorite = db.prepare(`
    SELECT COALESCE(NULLIF(TRIM(oi.base_product_title), ''), oi.product_title) AS title,
           SUM(oi.quantity) AS quantity
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    WHERE o.customer_id = ? AND o.status IN ('delivered', 'completed')
    GROUP BY title
    ORDER BY quantity DESC, title ASC
    LIMIT 1
  `).get(customerId) || null;
  const delivered = Number(orders.delivered || 0);
  const spent = Math.round(Number(orders.spent || 0) * 100) / 100;
  return {
    orders_total: Number(orders.total || 0),
    orders_active: Number(orders.active || 0),
    orders_delivered: delivered,
    orders_cancelled: Number(orders.cancelled || 0),
    total_spent: spent,
    average_check: delivered > 0 ? Math.round((spent / delivered) * 100) / 100 : 0,
    first_order_at: orders.first_order_at || null,
    last_order_at: orders.last_order_at || null,
    invited_total: Number(invites.total || 0),
    invited_with_orders: Number(invites.with_orders || 0),
    favorite_product: favorite?.title
      ? { title: favorite.title, quantity: Number(favorite.quantity || 0) }
      : null,
  };
}

// Строки заказов клиента для хаба: последние N или вся история (limit = HUB_ORDER_HISTORY_LIMIT).
const HUB_RECENT_ORDERS_LIMIT = 5;
const HUB_ORDER_HISTORY_LIMIT = 500;
function loadCustomerHubOrders(customerId, limit) {
  return db.prepare(`
    SELECT id, order_number, created_at, status, COALESCE(final_amount, total_amount, 0) AS amount
    FROM orders
    WHERE customer_id = ?
    ORDER BY created_at DESC
    LIMIT ?
  `).all(customerId, limit).map((row) => ({
    id: row.id,
    order_number: row.order_number,
    created_at: row.created_at,
    status: row.status,
    amount: Number(row.amount || 0),
  }));
}

// Вся история заказов клиента — раскрывается в блоке «Последние заказы».
crmRouter.get('/api/admin/crm/customer-hub/:customerId/orders', authMiddleware, (req, res) => {
  try {
    const customerId = String(req.params.customerId || '').trim();
    const exists = customerId && db.prepare('SELECT 1 FROM customers WHERE id = ?').get(customerId);
    if (!exists) {
      return res.status(404).json({ error: 'customer_not_found', message: 'Клиент не найден' });
    }
    return res.json({ orders: loadCustomerHubOrders(customerId, HUB_ORDER_HISTORY_LIMIT) });
  } catch (error) {
    console.error('[crm] Failed to load customer hub orders:', error);
    return res.status(500).json({ error: 'customer_hub_orders_failed', message: error.message });
  }
});

crmRouter.get('/api/admin/crm/customer-hub/:query', authMiddleware, (req, res) => {
  try {
    const raw = String(req.params.query || '').trim().replace(/^@+/, '');
    const byTelegramId = /^\d{3,20}$/.test(raw);
    if (!byTelegramId && !HUB_USERNAME_RE.test(raw)) {
      return res.status(404).json({ error: 'invalid_query', message: 'Укажите @username или Telegram ID' });
    }

    let customerRow = byTelegramId
      ? findCustomerByTelegramIdForHub(raw)
      : findCustomerByUsernameForWholesaleSettings(raw);

    if (!customerRow && byTelegramId) {
      // Клиента нет, но по этому TG ID могла остаться запись авторизации.
      const authState = db.prepare('SELECT 1 FROM referral_auth_states WHERE telegram_id = ?').get(raw);
      if (!authState) {
        return res.status(404).json({ error: 'customer_not_found', message: 'Клиент с таким Telegram ID не найден' });
      }
    }

    if (!customerRow) {
      // «Призрак»: клиента нет в базе — показываем только отложенные записи.
      const username = byTelegramId ? null : raw.toLowerCase();
      const pendingBlock = username ? getPendingBanForUsername(username) : null;
      const pendingInviteBan = username
        ? db.prepare(`
            SELECT id, reason, banned_by, created_at
            FROM pending_customer_invite_bans
            WHERE telegram_username = ? COLLATE NOCASE
          `).get(username) || null
        : null;
      return res.json({
        ghost: true,
        customer: null,
        username,
        telegram_id: byTelegramId ? raw : null,
        block: pendingBlock ? serializeBlock(pendingBlock, 'pending') : null,
        invite_ban: null,
        pending_invite_ban: pendingInviteBan,
        authorization: getCustomerAuthorizationInfo({ customer: null, username, telegramId: byTelegramId ? raw : null }),
        inviter: null,
        card_profile: null,
        tiers: [],
        active_wholesale_order: null,
        recent_orders: [],
        last_order_at: null,
        stats: null,
      });
    }

    // findCustomerByUsernameForWholesaleSettings не отдаёт поля доступа.
    customerRow = { ...customerRow, ...loadHubAuthorizationFields(customerRow) };

    const activeBlock = getActiveBlockForCustomerId(customerRow.id);
    const pendingBlock = activeBlock
      ? null
      : getPendingBanForUsername(customerRow.telegram_username || '');

    const inviteBan = db.prepare(`
      SELECT id, reason, banned_by, banned_at
      FROM customer_invite_bans
      WHERE customer_id = ? AND active = 1
      LIMIT 1
    `).get(customerRow.id) || null;

    const pendingInviteBan = inviteBan || !customerRow.telegram_username
      ? null
      : db.prepare(`
          SELECT id, reason, banned_by, created_at
          FROM pending_customer_invite_bans
          WHERE telegram_username = ? COLLATE NOCASE
        `).get(customerRow.telegram_username) || null;

    // Пригласивший — как в crm-order-enrichment (одна запись на клиента).
    const referralRow = db.prepare(`
      SELECT
        cr.inviter_customer_id,
        cr.authorized_at AS invited_at,
        COALESCE(NULLIF(TRIM(ic.telegram_username), ''), cr.inviter_username_snapshot) AS inviter_username,
        ic.first_name AS inviter_first_name,
        ic.last_name AS inviter_last_name,
        cib.id AS inviter_invite_ban_id,
        CASE WHEN cib.id IS NOT NULL THEN 1 ELSE 0 END AS inviter_is_invite_banned
      FROM customer_referrals cr
      LEFT JOIN customers ic ON ic.id = cr.inviter_customer_id
      LEFT JOIN customer_invite_bans cib
        ON cib.customer_id = cr.inviter_customer_id AND cib.active = 1
      WHERE cr.invitee_customer_id = ?
      LIMIT 1
    `).get(customerRow.id) || null;

    const cardProfile = findCardAccountProfileByUsername(
      customerRow.telegram_username || (customerRow.telegram_id ? String(customerRow.telegram_id) : raw),
    );

    const activeWholesaleOrder = db.prepare(`
      SELECT id, order_number, wholesale_tier_label, wholesale_min_quantity
      FROM orders
      WHERE customer_id = ? AND is_wholesale = 1 AND status IN ('new', 'in_progress')
      ORDER BY created_at DESC
      LIMIT 1
    `).get(customerRow.id) || null;

    const recentOrders = loadCustomerHubOrders(customerRow.id, HUB_RECENT_ORDERS_LIMIT);

    const stats = loadCustomerHubStats(customerRow.id);

    return res.json({
      ghost: false,
      customer: {
        ...serializeWholesaleCustomer(customerRow),
        total_orders: Number(customerRow.total_orders || 0),
        notes: customerRow.notes ?? null,
      },
      cashback: getCustomerCashbackSummary(customerRow.id),
      loyalty_stamps: getCustomerLoyaltyStamps(customerRow.id),
      block: activeBlock
        ? serializeBlock(activeBlock)
        : (pendingBlock ? serializeBlock(pendingBlock, 'pending') : null),
      invite_ban: inviteBan,
      pending_invite_ban: pendingInviteBan,
      authorization: getCustomerAuthorizationInfo({ customer: customerRow }),
      inviter: referralRow && (referralRow.inviter_customer_id || referralRow.inviter_username)
        ? {
          customer_id: referralRow.inviter_customer_id || null,
          username: referralRow.inviter_username || null,
          first_name: referralRow.inviter_first_name || null,
          last_name: referralRow.inviter_last_name || null,
          invite_ban_id: referralRow.inviter_invite_ban_id || null,
          is_invite_banned: Number(referralRow.inviter_is_invite_banned || 0) === 1,
          invited_at: referralRow.invited_at || null,
        }
        : null,
      card_profile: cardProfile,
      tiers: serializeHubTiers(),
      active_wholesale_order: activeWholesaleOrder
        ? {
          id: activeWholesaleOrder.id,
          order_number: activeWholesaleOrder.order_number,
          wholesale_tier_label: activeWholesaleOrder.wholesale_tier_label || null,
          wholesale_min_quantity: activeWholesaleOrder.wholesale_min_quantity === null
            || activeWholesaleOrder.wholesale_min_quantity === undefined
            ? null
            : Number(activeWholesaleOrder.wholesale_min_quantity),
        }
        : null,
      recent_orders: recentOrders,
      last_order_at: recentOrders[0]?.created_at ?? null,
      stats,
      referral_program: getCrmCustomerReferralDetails(customerRow.id),
    });
  } catch (error) {
    console.error('[crm] Failed to load customer hub:', error);
    return res.status(500).json({ error: 'customer_hub_failed', message: error.message });
  }
});

// Только COUNT — бейджи вкладки «Списки» в модалке «Клиент».
crmRouter.get('/api/admin/crm/customer-lists/counts', authMiddleware, (_req, res) => {
  try {
    return res.json(getCustomerListCounts());
  } catch (error) {
    console.error('[crm] customer list counts error:', error);
    return res.status(500).json({ error: 'failed' });
  }
});


crmRouter.post('/api/admin/crm/card-payments/manual', authMiddleware, (req, res) => {
  try {
    const amountMinor = toMinorUnits(req.body?.amount);
    if (amountMinor <= 0) return res.status(400).json({ error: 'invalid_amount' });
    addManualCardOperation({
      amountMinor,
      note: String(req.body?.note || '').trim() || null,
      actorUsername: req.user?.u || 'admin',
    });
    return res.status(201).json(getCardAdminSnapshot());
  } catch (error) {
    return res.status(400).json({ error: error.message || 'manual_card_operation_failed' });
  }
});

crmRouter.delete('/api/admin/crm/card-payments/manual/:id', authMiddleware, (req, res) => {
  try {
    const deleted = deleteManualCardOperation(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'manual_card_operation_not_found' });
    return res.json(getCardAdminSnapshot());
  } catch (error) {
    return res.status(400).json({ error: error.message || 'manual_card_operation_delete_failed' });
  }
});

crmRouter.post('/api/admin/crm/card-payments/accounts', authMiddleware, (req, res) => {
  try {
    const username = normalizeTelegramUsername(req.body?.telegram_username);
    const telegramId = String(req.body?.telegram_id || '').trim() || null;
    const enabled = req.body?.enabled !== false;
    const maxOrderMinor = req.body?.max_order === undefined
      ? getCardGlobalSettings().max_order_minor
      : toMinorUnits(req.body.max_order);
    if (!username && !telegramId) return res.status(400).json({ error: 'telegram_identity_required' });
    setCardAccount({
      telegramId,
      telegramUsername: username,
      enabled,
      monthlyLimitMinor: toMinorUnits(req.body?.monthly_limit ?? 250),
      maxOrderMinor,
    });
    return res.status(201).json(getCardAdminSnapshot());
  } catch (error) {
    return res.status(400).json({ error: error.message || 'card_account_save_failed' });
  }
});

crmRouter.patch('/api/admin/crm/card-payments/accounts/:telegramId', authMiddleware, (req, res) => {
  try {
    const accountId = String(req.params.telegramId || '').trim();
    const current = db.prepare('SELECT * FROM card_payment_accounts WHERE telegram_id = ?').get(accountId);
    if (!current) return res.status(404).json({ error: 'card_account_not_found' });
    setCardAccount({
      telegramId: accountId,
      telegramUsername: req.body?.telegram_username ?? current.telegram_username,
      enabled: req.body?.enabled === undefined ? Boolean(current.enabled) : req.body.enabled !== false,
      monthlyLimitMinor: req.body?.monthly_limit === undefined
        ? Number(current.monthly_limit_minor)
        : toMinorUnits(req.body.monthly_limit),
      maxOrderMinor: req.body?.max_order === undefined
        ? Number(current.max_order_minor)
        : toMinorUnits(req.body.max_order),
    });
    return res.json(getCardAdminSnapshot());
  } catch (error) {
    return res.status(400).json({ error: error.message || 'card_account_update_failed' });
  }
});

crmRouter.put('/api/admin/crm/card-payments/accounts/by-telegram-id/:telegramId', authMiddleware, (req, res) => {
  try {
    const telegramId = String(req.params.telegramId || '').trim();
    if (!telegramId) return res.status(400).json({ error: 'telegram_identity_required' });
    const customer = db.prepare(`
      SELECT telegram_username FROM customers WHERE telegram_id = ?
    `).get(telegramId);
    const current = db.prepare('SELECT * FROM card_payment_accounts WHERE telegram_id = ?').get(telegramId);
    const enabled = req.body?.enabled === true;
    setCardAccount({
      telegramId,
      telegramUsername: current?.telegram_username || customer?.telegram_username || req.body?.telegram_username,
      enabled,
      monthlyLimitMinor: Number(current?.monthly_limit_minor ?? 25000),
      maxOrderMinor: Number(current?.max_order_minor ?? getCardGlobalSettings().max_order_minor),
    });
    return res.json(getCardAdminSnapshot());
  } catch (error) {
    return res.status(400).json({ error: error.message || 'card_account_update_failed' });
  }
});

// Смена тарифа аккаунта: лимиты применяются автоматически.
// tariff_id: null | '' — сброс на стандарт 250/45, иначе id активного тарифа.
crmRouter.put('/api/admin/crm/card-payments/accounts/:telegramId/tariff', authMiddleware, (req, res) => {
  try {
    const telegramId = String(req.params.telegramId || '').trim();
    const tariffId = req.body?.tariff_id == null ? '' : String(req.body.tariff_id).trim();
    if (!telegramId) return res.status(400).json({ error: 'invalid_telegram_id' });
    applyCardTariffToAccount(telegramId, tariffId || null);
    return res.json(getCardAdminSnapshot());
  } catch (error) {
    return res.status(400).json({ error: error.message || 'card_tariff_apply_failed' });
  }
});

// Длительность паузы после выдачи для аккаунта (0 = паузы нет).
crmRouter.put('/api/admin/crm/card-payments/accounts/:telegramId/cooldown-days', authMiddleware, (req, res) => {
  try {
    const telegramId = String(req.params.telegramId || '').trim();
    if (!telegramId) return res.status(400).json({ error: 'invalid_telegram_id' });
    setCardAccountCooldownDays(telegramId, req.body?.days);
    const account = db.prepare('SELECT telegram_username FROM card_payment_accounts WHERE telegram_id = ?').get(telegramId);
    const profile = findCardAccountProfileByUsername(account?.telegram_username || telegramId);
    return res.json({ ok: true, profile });
  } catch (error) {
    return res.status(400).json({ error: error.message || 'card_cooldown_days_failed' });
  }
});

// Принудительно снять активную паузу (как будто срок прошёл).
crmRouter.post('/api/admin/crm/card-payments/accounts/:telegramId/clear-cooldown', authMiddleware, (req, res) => {
  try {
    const telegramId = String(req.params.telegramId || '').trim();
    if (!telegramId) return res.status(400).json({ error: 'invalid_telegram_id' });
    clearCardAccountCooldown(telegramId, req.user?.u || 'admin');
    const account = db.prepare('SELECT telegram_username FROM card_payment_accounts WHERE telegram_id = ?').get(telegramId);
    const profile = findCardAccountProfileByUsername(account?.telegram_username || telegramId);
    return res.json({ cleared: true, profile });
  } catch (error) {
    return res.status(400).json({ error: error.message || 'card_cooldown_clear_failed' });
  }
});

// Одобрить заявку: лимиты тарифа заявки применяются к аккаунту автоматически.
crmRouter.post('/api/admin/crm/card-payments/requests/:id/approve', authMiddleware, (req, res) => {
  try {
    approveCardLimitRequest(req.params.id, req.user?.u || 'admin');
    return res.json(getCardAdminSnapshot());
  } catch (error) {
    return res.status(400).json({ error: error.message || 'card_request_approve_failed' });
  }
});

crmRouter.patch('/api/admin/crm/card-payments/requests/:id', authMiddleware, (req, res) => {
  try {
    const status = String(req.body?.status || '').trim();
    if (!['new', 'processed', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'invalid_request_status' });
    }
    const changed = db.prepare(`
      UPDATE card_payment_limit_requests
      SET status = ?, resolved_at = CASE WHEN ? = 'new' THEN NULL ELSE DATETIME('now') END,
          resolved_by = CASE WHEN ? = 'new' THEN NULL ELSE ? END,
          resolution_note = ?
      WHERE id = ?
    `).run(
      status,
      status,
      status,
      req.user?.u || 'admin',
      String(req.body?.note || '').trim() || null,
      req.params.id,
    );
    if (!changed.changes) return res.status(404).json({ error: 'request_not_found' });
    return res.json(getCardAdminSnapshot());
  } catch (error) {
    return res.status(400).json({ error: error.message || 'card_request_update_failed' });
  }
});

crmRouter.post('/api/admin/crm/card-payments/tariffs', authMiddleware, (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    // Тариф задаёт лимит одного заказа и (опционально) длительность паузы
    // после выдачи. Персонального месячного лимита больше нет; поле limit
    // принимается как alias лимита заказа для совместимости со старыми
    // клиентами и тестами.
    const perOrderLimitMinor = req.body?.per_order_limit === undefined
      ? toMinorUnits(req.body?.limit)
      : toMinorUnits(req.body.per_order_limit);
    const cooldownDays = req.body?.cooldown_days === undefined || req.body?.cooldown_days === null || req.body?.cooldown_days === ''
      ? null
      : Number(req.body.cooldown_days);
    const position = Number(req.body?.position ?? 0);
    if (
      !title || !Number.isFinite(perOrderLimitMinor) || perOrderLimitMinor <= 0
      || (cooldownDays !== null && (!Number.isInteger(cooldownDays) || cooldownDays < 0 || cooldownDays > 365))
      || !Number.isInteger(position) || position < 0
    ) {
      return res.status(400).json({ error: 'invalid_tariff' });
    }
    const id = `tariff_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    db.prepare(`
      INSERT INTO card_payment_tariffs
        (id, title, limit_minor, monthly_limit_minor, per_order_limit_minor,
         cooldown_days, transition_cost_text, position, active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      title,
      perOrderLimitMinor,
      perOrderLimitMinor,
      perOrderLimitMinor,
      cooldownDays,
      String(req.body?.transition_cost_text || '').trim() || null,
      position,
      req.body?.active === false ? 0 : 1,
    );
    return res.status(201).json(getCardAdminSnapshot());
  } catch (error) {
    return res.status(400).json({ error: error.message || 'card_tariff_create_failed' });
  }
});

crmRouter.patch('/api/admin/crm/card-payments/tariffs/:id', authMiddleware, (req, res) => {
  try {
    const current = db.prepare('SELECT * FROM card_payment_tariffs WHERE id = ?').get(req.params.id);
    if (!current) return res.status(404).json({ error: 'tariff_not_found' });
    const title = String(req.body?.title ?? current.title).trim();
    const perOrderLimitMinor = req.body?.per_order_limit === undefined
      ? (req.body?.limit === undefined
        ? Number(current.per_order_limit_minor ?? current.limit_minor)
        : toMinorUnits(req.body.limit))
      : toMinorUnits(req.body.per_order_limit);
    const cooldownDays = req.body?.cooldown_days === undefined
      ? (current.cooldown_days ?? null)
      : (req.body?.cooldown_days === null || req.body?.cooldown_days === ''
        ? null
        : Number(req.body.cooldown_days));
    const position = req.body?.position === undefined
      ? Number(current.position)
      : Number(req.body.position);
    if (
      !title || !Number.isFinite(perOrderLimitMinor) || perOrderLimitMinor <= 0
      || (cooldownDays !== null && (!Number.isInteger(cooldownDays) || cooldownDays < 0 || cooldownDays > 365))
      || !Number.isInteger(position) || position < 0
    ) {
      return res.status(400).json({ error: 'invalid_tariff' });
    }
    db.prepare(`
      UPDATE card_payment_tariffs
      SET title = ?, limit_minor = ?, monthly_limit_minor = ?, per_order_limit_minor = ?,
          cooldown_days = ?, transition_cost_text = ?, position = ?, active = ?
      WHERE id = ?
    `).run(
      title,
      perOrderLimitMinor,
      perOrderLimitMinor,
      perOrderLimitMinor,
      cooldownDays,
      String(req.body?.transition_cost_text ?? current.transition_cost_text ?? '').trim() || null,
      position,
      req.body?.active === undefined ? current.active : (req.body.active === false ? 0 : 1),
      req.params.id,
    );
    return res.json(getCardAdminSnapshot());
  } catch (error) {
    return res.status(400).json({ error: error.message || 'card_tariff_update_failed' });
  }
});

crmRouter.delete('/api/admin/crm/card-payments/tariffs/:id', authMiddleware, (req, res) => {
  try {
    const removed = db.prepare('DELETE FROM card_payment_tariffs WHERE id = ?').run(req.params.id);
    if (!removed.changes) return res.status(404).json({ error: 'tariff_not_found' });
    return res.json(getCardAdminSnapshot());
  } catch (error) {
    return res.status(400).json({ error: error.message || 'card_tariff_delete_failed' });
  }
});

// Helper для генерации ID
function generateId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// Helper для получения следующего номера
function getNextNumber(table, field) {
  const row = db.prepare(`SELECT MAX(${field}) as maxNum FROM ${table}`).get();
  return (row?.maxNum || 0) + 1;
}

// =========================
/**
 * Внутри окна проверок сводку отдаём только по пропуску из
 * /api/admin/dashboard-access/verify. Без этого замок был бы декоративным:
 * данные всё равно приезжали бы в браузер, и их было бы видно через консоль.
 */
function requireDashboardAccess(req, res, next) {
  if (!isDashboardLockActive()) return next();
  const token = String(req.get('X-Dashboard-Token') || '').trim();
  if (!isDashboardTokenValid(token)) {
    return res.status(403).json({ error: 'dashboard_locked' });
  }
  return next();
}

// DASHBOARD (Главная CRM)
// =========================
crmRouter.get('/api/admin/crm/dashboard', authMiddleware, requireDashboardAccess, (req, res) => {
  try {
    const { period = 'today' } = req.query;
    const offset = Number(req.query.offset || 0) || 0;

    // Произвольный диапазон дат (period=custom): from/to в формате YYYY-MM-DD.
    // Парсим строго как business-tz даты, чтобы границы суток совпадали с
    // остальными ветками (иначе UTC-смещение режет/добавляет ~3 часа).
    let start, end;
    const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
    if (period === 'custom') {
      const m1 = ISO_DATE.exec(String(req.query.from || ''));
      const m2 = ISO_DATE.exec(String(req.query.to || ''));
      if (!m1 || !m2) {
        return res.status(400).json({ error: 'invalid_custom_range', message: 'from/to must be YYYY-MM-DD' });
      }
      const fromRange = getBusinessCalendarDayRange(+m1[1], +m1[2], +m1[3]);
      const toRange = getBusinessCalendarDayRange(+m2[1], +m2[2], +m2[3]);
      if (fromRange.start.getTime() >= toRange.end.getTime()) {
        return res.status(400).json({ error: 'invalid_custom_range', message: 'from must be earlier than to' });
      }
      start = fromRange.start;
      // toRange.end — это уже начало (to+1)-го дня (exclusive), что нам и нужно
      end = toRange.end;
    } else {
      ({ start, end } = getBusinessPeriodRange(period, offset));
    }

    // Параметры топ-линеек
    const topSort = req.query.top_sort === 'quantity' ? 'quantity' : 'profit';
    const topLimitRaw = Number(req.query.top_limit ?? 5);
    const topLimit = Number.isFinite(topLimitRaw) ? Math.min(Math.max(Math.trunc(topLimitRaw), 1), 1000) : 5;
    // Эскейпим LIKE-метасимволы, чтобы поиск по «5_unit» / «100%» не превращался в wildcard
    const rawTopSearch = typeof req.query.top_search === 'string' ? req.query.top_search.trim() : '';
    const topSearch = rawTopSearch.replace(/[\\%_]/g, (ch) => '\\' + ch);

    // Функция для форматирования даты в SQLite-совместимый формат (YYYY-MM-DD HH:MM:SS)
    function toSqliteDate(date) {
      return toSqliteUtcString(date);
    }
    
    // Для статистики заказов используем created_at
    const createdAtFilter = `created_at >= '${toSqliteDate(start)}' AND created_at < '${toSqliteDate(end)}'`;
    // Для финансовой статистики используем paid_at (дата оплаты/выдачи)
    const paidAtFilter = `paid_at >= '${toSqliteDate(start)}' AND paid_at < '${toSqliteDate(end)}'`;

    // Общий источник финансовых итогов для «Обзора» и закрытия дня.
    const combinedStats = queryCrmFinancialStats(db, { start, end });

    const { items: topItems, hasMore: topProductsHasMore } = queryTopSalesGroups({
      start,
      end,
      sortBy: topSort,
      limit: topLimit,
      search: topSearch,
    });
    const topProducts = topItems.map((item) => ({
      group_id: item.groupId,
      group_name: item.groupName,
      has_cover_image: item.hasCoverImage,
      total_quantity: item.totalQuantity,
      total_revenue: item.totalRevenue,
      total_profit: item.totalProfit,
    }));

    // Статистика по статусам заказов - по дате СОЗДАНИЯ
    const ordersByStatus = db.prepare(`
      SELECT 
        status,
        COUNT(*) as count
      FROM orders
      WHERE ${createdAtFilter}
      GROUP BY status
    `).all();

    // Доставки - по дате выдачи/оплаты
    const deliveryDateExpr = `COALESCE(paid_at, completed_at, updated_at)`;
    const deliveryStats = db.prepare(`
      SELECT 
        COUNT(*) as deliveries,
        COALESCE(SUM(profit), 0) as delivery_profit
      FROM orders
      WHERE delivery_type = 'delivery'
        AND status IN ('completed', 'delivered')
        AND ${deliveryDateExpr} >= '${toSqliteDate(start)}'
        AND ${deliveryDateExpr} < '${toSqliteDate(end)}'
    `).get();

    // Самовывозы - по дате ОПЛАТЫ
    const pickupStats = db.prepare(`
      SELECT 
        COUNT(*) as pickups,
        COALESCE(SUM(profit), 0) as pickup_profit
      FROM orders
      WHERE delivery_type = 'pickup'
        AND status IN ('completed', 'delivered')
        AND paid_at IS NOT NULL
        AND ${paidAtFilter}
    `).get();

    res.json({
      period,
      stats: {
        totalSales: combinedStats.total_sales,
        revenue: combinedStats.revenue,
        profit: combinedStats.profit,
        averageCheck: combinedStats.total_sales > 0 ? combinedStats.revenue / combinedStats.total_sales : 0,
        uniqueCustomers: combinedStats.unique_customers || 0
      },
      topProducts,
      topProductsHasMore,
      ordersByStatus,
      deliveryStats: {
        deliveries: deliveryStats?.deliveries || 0,
        profit: deliveryStats?.delivery_profit || 0
      },
      pickupStats: {
        pickups: pickupStats?.pickups || 0,
        profit: pickupStats?.pickup_profit || 0
      }
    });
  } catch (error) {
    console.error('[crm] Dashboard error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Аналитика новых клиентов и рефералов (вкладка «Обзор» → «Клиенты»)
crmRouter.get('/api/admin/crm/dashboard-customers', authMiddleware, requireDashboardAccess, (req, res) => {
  try {
    const period = String(req.query.period || 'today');
    const offset = Number(req.query.offset || 0) || 0;
    let start;
    let end;
    const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
    if (period === 'custom') {
      const m1 = ISO_DATE.exec(String(req.query.from || ''));
      const m2 = ISO_DATE.exec(String(req.query.to || ''));
      if (!m1 || !m2) {
        return res.status(400).json({ error: 'invalid_custom_range', message: 'from/to must be YYYY-MM-DD' });
      }
      const fromRange = getBusinessCalendarDayRange(+m1[1], +m1[2], +m1[3]);
      const toRange = getBusinessCalendarDayRange(+m2[1], +m2[2], +m2[3]);
      if (fromRange.start.getTime() >= toRange.end.getTime()) {
        return res.status(400).json({ error: 'invalid_custom_range', message: 'from must be earlier than to' });
      }
      start = fromRange.start;
      end = toRange.end;
    } else {
      ({ start, end } = getBusinessPeriodRange(period, offset));
    }

    const payload = queryCrmCustomersAnalytics(db, { period, offset, start, end });
    return res.json(payload);
  } catch (error) {
    console.error('[crm] Dashboard customers analytics error:', error);
    return res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Dashboard Timeseries - детализированные данные для графиков
crmRouter.get('/api/admin/crm/dashboard-timeseries', authMiddleware, requireDashboardAccess, (req, res) => {
  try {
    const { period = 'month', year } = req.query;
    const offset = Number(req.query.offset || 0) || 0;

    function getPeriodRange(p, off, yr) {
      const now = new Date();
      function startOfUTCDay(d) {
        return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
      }
      
      if (p === 'today') {
        // Для дня - возвращаем данные по часам (упрощенно - один столбик)
        const base = startOfUTCDay(now);
        const start = new Date(base.getTime() + off * 24 * 60 * 60 * 1000);
        const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
        return { start, end, granularity: 'day' };
      }
      
      if (p === 'month') {
        const y = now.getUTCFullYear();
        const m = now.getUTCMonth();
        const start = new Date(Date.UTC(y, m + off, 1));
        const end = new Date(Date.UTC(y, m + off + 1, 1));
        return { start, end, granularity: 'day' };
      }
      
      if (p === 'year') {
        const targetYear = yr ? Number(yr) : now.getUTCFullYear() + off;
        const start = new Date(Date.UTC(targetYear, 0, 1));
        const end = new Date(Date.UTC(targetYear + 1, 0, 1));
        return { start, end, granularity: 'month' };
      }
      
      const base = startOfUTCDay(now);
      return { start: base, end: new Date(base.getTime() + 24 * 60 * 60 * 1000), granularity: 'day' };
    }

    const {
      start,
      end,
      granularity,
      calendarStart,
    } = getBusinessPeriodRange(period, offset, year);
    const data = [];
    
    // Функция для форматирования даты в SQLite-совместимый формат (YYYY-MM-DD HH:MM:SS)
    function toSqliteDate(date) {
      return toSqliteUtcString(date);
    }

    if (period === 'today') {
      // Исторический график сохраняет рабочие часы. Новые кассовые продажи
      // вне этого окна добавляем отдельными точками, не меняя прошлые дни.
      const WORK_DAY_START_HOUR = 10;
      const WORK_DAY_END_HOUR = 21; // последний отображаемый час включительно
      const POS_OUTSIDE_HOURS_FROM = '2026-12-09 23:32:56'; // UTC, граница внедрения исправления
      for (let h = 0; h < 24; h++) {
        const workingHour = h >= WORK_DAY_START_HOUR && h <= WORK_DAY_END_HOUR;
        // start - это начало календарного дня в UTC (например 21:00 UTC предыдущего дня). 
        // В Минске это 00:00 местного времени. Прибавляем h часов + 3 часа (для перехода к локальному времени Минска в UTC объекте Date для точного toSqliteUtcString).
        const hourStart = new Date(start.getTime() + h * 3600 * 1000);
        const hourEnd = new Date(hourStart.getTime() + 3600 * 1000);

        const stats = workingHour ? db.prepare(`
          SELECT 
            COALESCE(COUNT(o.id), 0)                              AS orders,
            COALESCE(SUM(COALESCE(o.final_amount, o.total_amount)), 0) AS revenue,
            COALESCE(SUM(COALESCE(o.profit, 0)), 0)               AS profit
          FROM orders o
          WHERE o.status IN ('completed', 'delivered')
            AND o.paid_at IS NOT NULL
            AND o.paid_at >= ?
            AND o.paid_at < ?
        `).get(toSqliteDate(hourStart), toSqliteDate(hourEnd)) : { orders: 0, revenue: 0, profit: 0 };

        const posStats = db.prepare(`
          SELECT 
            COALESCE(COUNT(*), 0) AS orders,
            COALESCE(SUM(price), 0) AS revenue,
            COALESCE(SUM(profit), 0) AS profit
          FROM pos_sales
          WHERE status = 'completed'
            AND datetime(completed_at) >= ?
            AND datetime(completed_at) < ?
            AND (? = 1 OR datetime(completed_at) >= ?)
        `).get(toSqliteDate(hourStart), toSqliteDate(hourEnd), workingHour ? 1 : 0, POS_OUTSIDE_HOURS_FROM);

        if (!workingHour && !posStats.orders) continue;

        data.push({
          label: `${String(h).padStart(2, '0')}:00`,
          orders: (stats?.orders || 0) + (posStats?.orders || 0),
          revenue: (stats?.revenue || 0) + (posStats?.revenue || 0),
          profit: (stats?.profit || 0) + (posStats?.profit || 0)
        });
      }
    } else if (granularity === 'month') {
      // По месяцам для года
      const monthNames = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
      
      for (let i = 0; i < 12; i++) {
        const { start: monthStart, end: monthEnd } = getBusinessCalendarMonthRange(
          Number(year || calendarStart.year),
          i + 1,
        );
        
        const stats = db.prepare(`
          SELECT 
            COALESCE(COUNT(o.id), 0)                              AS orders,
            COALESCE(SUM(COALESCE(o.final_amount, o.total_amount)), 0) AS revenue,
            COALESCE(SUM(COALESCE(o.profit, 0)), 0)               AS profit
          FROM orders o
          WHERE o.status IN ('completed', 'delivered')
            AND o.paid_at IS NOT NULL
            AND o.paid_at >= ?
            AND o.paid_at < ?
        `).get(toSqliteDate(monthStart), toSqliteDate(monthEnd));

        // POS продажи за этот месяц
        const posStats = db.prepare(`
          SELECT 
            COALESCE(COUNT(*), 0) AS orders,
            COALESCE(SUM(price), 0) AS revenue,
            COALESCE(SUM(profit), 0) AS profit
          FROM pos_sales
          WHERE status = 'completed'
            AND datetime(completed_at) >= ?
            AND datetime(completed_at) < ?
        `).get(toSqliteDate(monthStart), toSqliteDate(monthEnd));
        
        data.push({
          label: monthNames[i],
          orders: (stats?.orders || 0) + (posStats?.orders || 0),
          revenue: (stats?.revenue || 0) + (posStats?.revenue || 0),
          profit: (stats?.profit || 0) + (posStats?.profit || 0)
        });
      }
    } else if (granularity === 'day') {
      // По дням для месяца
      for (let i = 0; ; i++) {
        const dayParts = shiftBusinessCalendarDate(calendarStart, i);
        const { start: dayStart, end: dayEnd } = getBusinessCalendarDayRange(
          dayParts.year,
          dayParts.month,
          dayParts.day,
        );
        if (dayStart >= end) {
          break;
        }
        
        const stats = db.prepare(`
          SELECT 
            COALESCE(COUNT(o.id), 0)                              AS orders,
            COALESCE(SUM(COALESCE(o.final_amount, o.total_amount)), 0) AS revenue,
            COALESCE(SUM(COALESCE(o.profit, 0)), 0)               AS profit
          FROM orders o
          WHERE o.status IN ('completed', 'delivered')
            AND o.paid_at IS NOT NULL
            AND o.paid_at >= ?
            AND o.paid_at < ?
        `).get(toSqliteDate(dayStart), toSqliteDate(dayEnd));

        // POS продажи за этот день
        const posStats = db.prepare(`
          SELECT 
            COALESCE(COUNT(*), 0) AS orders,
            COALESCE(SUM(price), 0) AS revenue,
            COALESCE(SUM(profit), 0) AS profit
          FROM pos_sales
          WHERE status = 'completed'
            AND datetime(completed_at) >= ?
            AND datetime(completed_at) < ?
        `).get(toSqliteDate(dayStart), toSqliteDate(dayEnd));
        
        data.push({
          label: getBusinessDayLabel(dayStart),
          orders: (stats?.orders || 0) + (posStats?.orders || 0),
          revenue: (stats?.revenue || 0) + (posStats?.revenue || 0),
          profit: (stats?.profit || 0) + (posStats?.profit || 0)
        });
      }
    }

    res.json(data);
  } catch (error) {
    console.error('[crm] Dashboard timeseries error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// =========================
// EMPLOYEES (Сотрудники)
// =========================
crmRouter.get(
  '/api/admin/crm/employees',
  authMiddleware,
  staffManagerAccess,
  (req, res) => {
  try {
    const employees = db.prepare(`
      SELECT id, username, first_name, last_name, position, active, created_at, updated_at
      FROM employees
      ORDER BY created_at DESC
    `).all();
    res.json(employees);
  } catch (error) {
    console.error('[crm] Get employees error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
  },
);

function staffEndpointMoved(_req, res) {
  res.status(410).json({
    error: 'staff_endpoint_moved',
    replacement: '/api/admin/crm/staff/employees',
  });
}

crmRouter.post(
  '/api/admin/crm/employees',
  authMiddleware,
  staffManagerAccess,
  staffEndpointMoved,
);
crmRouter.patch(
  '/api/admin/crm/employees/:id',
  authMiddleware,
  staffManagerAccess,
  staffEndpointMoved,
);
crmRouter.delete(
  '/api/admin/crm/employees/:id',
  authMiddleware,
  staffManagerAccess,
  staffEndpointMoved,
);

// =========================
// CUSTOMERS (Клиенты)
// =========================
crmRouter.get('/api/admin/crm/customers', authMiddleware, (req, res) => {
  try {
    const { filter } = req.query;
    const requestedLimit = Number.parseInt(String(req.query.limit || ''), 10);
    const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : null;
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim().replace(/^@+/, '') : '';
    
    const conditions = [];
    const params = {};
    
    if (filter === 'cold') {
      conditions.push('COALESCE(c.total_orders, 0) = 0');
    }
    if (rawQuery) {
      params.query = `%${rawQuery}%`;
      conditions.push(`(
        c.telegram_username LIKE @query COLLATE NOCASE
        OR c.telegram_id LIKE @query
        OR c.first_name LIKE @query COLLATE NOCASE
        OR c.last_name LIKE @query COLLATE NOCASE
        OR c.phone LIKE @query
      )`);
    }
    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const limitClause = limit ? 'LIMIT @limit' : '';
    if (limit) params.limit = limit;

    // Pavel 11.05.2026: «блокировка снялась, но повторно заблокать не могу,
    // пишет старая ещё активна». Причина — этот подзапрос считал ВСЕ блоки
    // с active=1, не учитывая block_until. Истёкшие блоки (срок прошёл, но
    // active=1, потому что никто их не снимает автоматически) попадали в
    // blocked_count → фронт показывал «Разблокировать», а backend по
    // ACTIVE_BLOCK_PREDICATE уже их не видел и unblock возвращал no-op.
    // Та же логика должна быть и здесь: блок «активный» = active=1 И не истёк.
    const customers = db.prepare(`
      SELECT
        c.*,
        (SELECT COUNT(*) FROM customer_blocks
          WHERE customer_id = c.id
            AND active = 1
            AND (block_until IS NULL OR block_until > DATETIME('now'))) as blocked_count
      FROM customers c
      ${whereClause}
      ORDER BY c.last_visit_at DESC, c.created_at DESC
      ${limitClause}
    `).all(params);

    // Краткие списки раздела «Клиенты» не используют историю посещений.
    // Без неё исчезает отдельный запрос к БД на каждую строку.
    res.json(customers);
  } catch (error) {
    console.error('[crm] Get customers error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// ВНИМАНИЕ: статические сегменты пути (search, pos-customers) объявляются
// ДО ':id' маршрутов — иначе Express отдаст :id-обработчику и /search, и
// /pos-customers будут резолвиться как customer с id="search".

// =========================
// Заканчивающиеся линейки (плашка в Закупках + индикатор в сайдбаре)
// =========================

// Полный список линеек требующих закупки.
crmRouter.get('/api/admin/crm/low-stock-groups', authMiddleware, (req, res) => {
  try {
    const items = computeLowStockGroups();
    res.json({ items, reasons: PAUSE_REASONS });
  } catch (error) {
    console.error('[crm] List low-stock groups error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Lightweight-проверка: есть ли вообще заканчивающиеся (для красной точки в сайдбаре).
// Делает ту же работу что и list, но возвращает только { hasAny, count } —
// без сетевых костов передачи всего массива.
crmRouter.get('/api/admin/crm/low-stock-groups/summary', authMiddleware, (req, res) => {
  try {
    res.json(getLowStockSummary());
  } catch (error) {
    console.error('[crm] Low-stock summary error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Вкусы выбранной линейки: от нулевого остатка к самому большому.
crmRouter.get('/api/admin/crm/low-stock-groups/:groupId/flavors', authMiddleware, (req, res) => {
  try {
    res.json({ items: getGroupStockItems(req.params.groupId) });
  } catch (err) {
    if (err.code === 'group_not_found') {
      return res.status(404).json({ error: 'group_not_found' });
    }
    console.error('[crm] List low-stock group flavors error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});


// Скрыть линейку из плашки на N дней. reason: 'short' | 'no_supply' | 'not_produced'.
crmRouter.post('/api/admin/crm/low-stock-groups/:groupId/pause', authMiddleware, (req, res) => {
  try {
    const result = pauseGroup({
      groupId: req.params.groupId,
      reason: req.body?.reason,
      byUser: req.user?.u || 'admin',
    });
    res.json({ ok: true, pause: result });
  } catch (err) {
    if (err.code === 'invalid_pause_reason') {
      return res.status(400).json({ error: 'invalid_pause_reason' });
    }
    if (err.code === 'group_not_found') {
      return res.status(404).json({ error: 'group_not_found' });
    }
    console.error('[crm] Pause low-stock group error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

// Снять активную паузу (вернуть линейку в плашку до истечения срока).
crmRouter.delete('/api/admin/crm/low-stock-groups/:groupId/pause', authMiddleware, (req, res) => {
  try {
    const removed = resumeGroup(req.params.groupId);
    res.json({ ok: true, removed });
  } catch (error) {
    console.error('[crm] Resume low-stock group error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// =============================================================================
// Agreements (соглашения перед оформлением заказа)
//
// CRUD из CRM «Настройки». Публичный список — отдельный endpoint в public.js.
// Все handler'ы возвращают единый формат { item } / { items }.
// =============================================================================

crmRouter.get('/api/admin/crm/agreements', authMiddleware, (req, res) => {
  try {
    res.json({ items: listAllAgreements() });
  } catch (err) {
    console.error('[crm] List agreements error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

crmRouter.post('/api/admin/crm/agreements', authMiddleware, (req, res) => {
  try {
    const item = createAgreement({
      title: req.body?.title,
      body: req.body?.body,
      modal_title: req.body?.modal_title,
      is_active: req.body?.is_active,
      sort_order: req.body?.sort_order,
    });
    res.json({ ok: true, item });
  } catch (err) {
    if (
      err.code === 'title_required' ||
      err.code === 'title_too_long' ||
      err.code === 'body_too_long' ||
      err.code === 'modal_title_too_long'
    ) {
      return res.status(400).json({ error: err.code });
    }
    console.error('[crm] Create agreement error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

crmRouter.put('/api/admin/crm/agreements/:id', authMiddleware, (req, res) => {
  try {
    const item = updateAgreement(req.params.id, {
      title: req.body?.title,
      body: req.body?.body,
      modal_title: req.body?.modal_title,
      is_active: req.body?.is_active,
      sort_order: req.body?.sort_order,
    });
    res.json({ ok: true, item });
  } catch (err) {
    if (err.code === 'agreement_not_found') {
      return res.status(404).json({ error: err.code });
    }
    if (
      err.code === 'title_required' ||
      err.code === 'title_too_long' ||
      err.code === 'body_too_long' ||
      err.code === 'modal_title_too_long'
    ) {
      return res.status(400).json({ error: err.code });
    }
    console.error('[crm] Update agreement error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

crmRouter.delete('/api/admin/crm/agreements/:id', authMiddleware, (req, res) => {
  try {
    const removed = deleteAgreement(req.params.id);
    if (!removed) {
      // 404 чтобы UI второго админа (который тоже нажал Delete после первого)
      // увидел stale-data и мог сделать рефреш списка.
      return res.status(404).json({ error: 'agreement_not_found' });
    }
    res.json({ ok: true, removed });
  } catch (err) {
    console.error('[crm] Delete agreement error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

// =============================================================================
// Bot (Telegram Business mode)
//
// Все endpoints под authMiddleware. Исходящие сообщения отправляются прямым
// вызовом Telegram Bot API через utils/telegram-business-api.js — bot-процесс
// (long-polling Telegraf) и API-процесс (Express) на проде запущены отдельно
// через PM2 и не делят память, поэтому нельзя дёрнуть функцию из bot-процесса
// напрямую. Telegram сам синхронизирует delivery — ничего терять не будем.
// =============================================================================

crmRouter.get('/api/admin/crm/bot/status', authMiddleware, async (req, res) => {
  try {
    const connections = listBusinessConnections();
    const active = getActiveBusinessConnection();
    // bot_token_live = реально дёргаем Telegram getMe (с кэшем 60с) — это
    // надёжнее чем просто проверка наличия env-переменной.
    const tokenCheck = await checkBotTokenLive();
    // userbot_available = MTProto-клиент от лица аккаунта менеджера живой
    // (см. server/userbot/index.js + utils/userbot-client.js). Это сейчас
    // основной канал отправки, без 24-часового окна Telegram Business.
    const [userbotConnected, userbotHealth] = await Promise.all([
      isUserbotAvailable(),
      getUserbotHealth(),
    ]);
    res.json({
      auto_replies_enabled: isAutoReplyEnabled(),
      bot_token_configured: Boolean((process.env.BOT_TOKEN || '').trim()),
      bot_token_live: tokenCheck.ok,
      bot_token_error: tokenCheck.ok ? null : tokenCheck.reason,
      bot_process_online: tokenCheck.ok && Boolean(active),
      active_connection: active,
      connections,
      // Userbot: основной канал отправки. true = шлёт от лица менеджера
      // через MTProto, без 24-часового окна Business mode.
      userbot_connected: userbotConnected,
      userbot_premium: userbotHealth?.premium ?? null,
      // delivery_ready: хотя бы один канал доставки рабочий (userbot ИЛИ
      // Business mode). UI ориентируется на это для общей доступности
      // отправки клиентам — менеджеру не важен конкретный канал.
      delivery_ready: userbotConnected || (tokenCheck.ok && Boolean(active)),
      quick_reply_count: listQuickReplies().length,
      quick_reply_active_count: listQuickReplies({ activeOnly: true }).length,
      // Счётчик «Сработало N раз» на карточке правила: по всему журналу,
      // а не по последним записям — иначе цифра занижена.
      auto_reply_hits: countAutoReplyHits(),
      status_templates: listStatusTemplates(),
      recent_log_count: getRecentLogCount({ sinceHours: 24 }),
      // Готовый список причин, по которым автоответ не уйдёт. Фронтенд не
      // собирает эту логику сам — иначе причины расходятся с сервером.
      auto_reply_blockers: getAutoReplyBlockers(),
      cooldown_minutes: getAutoReplyCooldownMinutes(),
      cooldown_default_minutes: AUTO_REPLY_COOLDOWN_DEFAULT_MINUTES,
      cooldown_max_minutes: AUTO_REPLY_COOLDOWN_MAX_MINUTES,
    });
  } catch (err) {
    console.error('[crm] Bot status error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

crmRouter.get('/api/admin/crm/bot/custom-emojis', authMiddleware, async (req, res) => {
  try {
    const setParam = String(req.query?.set || '').trim();
    const data = await fetchUserbotCustomEmojis({ set: setParam });
    return res.json(data);
  } catch (err) {
    return res.status(502).json({ ok: false, error: err?.message || 'failed' });
  }
});

crmRouter.get('/api/admin/crm/bot/custom-emoji-thumb/:id', authMiddleware, async (req, res) => {
  try {
    const result = await fetchUserbotCustomEmojiThumb(req.params.id);
    if (!result) return res.status(404).end();
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(result.buffer);
  } catch {
    return res.status(404).end();
  }
});

crmRouter.get('/api/admin/crm/delivery-settings', authMiddleware, (_req, res) => {
  res.json(getDeliverySettings());
});
crmRouter.put('/api/admin/crm/delivery-settings', authMiddleware, (req, res) => {
  try { res.json(saveDeliverySettings(req.body)); }
  catch (error) {
    if (['invalid_delivery_settings', 'delivery_settings_incomplete', 'delivery_settings_too_long'].includes(error.message)) return res.status(400).json({ error: error.message });
    console.error('[crm] Delivery settings error:', error);
    res.status(500).json({ error: 'failed' });
  }
});

crmRouter.put('/api/admin/crm/bot/settings', authMiddleware, (req, res) => {
  try {
    const body = req.body ?? {};
    const hasToggle = body.auto_replies_enabled !== undefined;
    const hasCooldown = body.cooldown_minutes !== undefined;
    if (!hasToggle && !hasCooldown) {
      return res.status(400).json({ error: 'nothing_to_update' });
    }

    if (hasToggle) {
      setAutoReplyEnabled(Boolean(body.auto_replies_enabled));
    }
    if (hasCooldown) {
      try {
        setAutoReplyCooldownMinutes(body.cooldown_minutes);
      } catch (err) {
        if (err.code === 'invalid_cooldown') {
          return res.status(400).json({ error: 'invalid_cooldown' });
        }
        throw err;
      }
    }

    res.json({
      ok: true,
      auto_replies_enabled: isAutoReplyEnabled(),
      cooldown_minutes: getAutoReplyCooldownMinutes(),
      blockers: getAutoReplyBlockers(),
    });
  } catch (err) {
    console.error('[crm] Bot settings error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

// ----- Block reason templates -----------------------------------------------
crmRouter.get('/api/admin/crm/block-reason-templates', authMiddleware, (req, res) => {
  try {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'block_reason_templates'").get();
    const templates = row ? JSON.parse(row.value) : [];
    res.json({ templates });
  } catch (err) {
    console.error('[crm] block-reason-templates GET error:', err);
    res.status(500).json({ error: 'failed' });
  }
});

crmRouter.put('/api/admin/crm/block-reason-templates', authMiddleware, (req, res) => {
  try {
    const { templates } = req.body;
    if (!Array.isArray(templates)) {
      return res.status(400).json({ error: 'templates_must_be_array' });
    }
    const filtered = templates.map(s => String(s).trim()).filter(Boolean);
    db.prepare(
      `INSERT INTO settings (key, value) VALUES ('block_reason_templates', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    ).run(JSON.stringify(filtered));
    res.json({ templates: filtered });
  } catch (err) {
    console.error('[crm] block-reason-templates PUT error:', err);
    res.status(500).json({ error: 'failed' });
  }
});

// ----- Авторизация через пригласившего -------------------------------------
crmRouter.get('/api/admin/crm/referral-authorizations', authMiddleware, (req, res) => {
  try {
    const paging = parseListPaging(req.query);
    const filter = ['errors', 'blocked'].includes(req.query.filter) ? req.query.filter : null;
    if (paging.paged || filter) {
      return res.json(listReferralAuthorizationsPage(paging, filter));
    }
    res.json({ items: listReferralAuthorizations() });
  } catch (error) {
    console.error('[crm] referral authorizations list error:', error);
    res.status(500).json({ error: 'failed' });
  }
});

crmRouter.get('/api/admin/crm/referral-authorization/staff-access', authMiddleware, (req, res) => {
  const paging = parseListPaging(req.query);
  if (paging.paged) return res.json(listStaffAccessGrantsPage(paging));
  return res.json(listStaffAccessGrants());
});

crmRouter.post('/api/admin/crm/referral-authorization/staff-access', authMiddleware, (req, res) => {
  try {
    const result = grantStaffAccess({
      customerId: req.body?.customer_id ? String(req.body.customer_id) : null,
      telegramUsername: req.body?.telegram_username,
      grantedBy: req.user?.u || 'admin',
    });
    return res.json({ ok: true, ...result });
  } catch (error) {
    if (error.code === 'customer_not_found') return res.status(404).json({ error: error.code });
    if (['username_invalid', 'username_ambiguous'].includes(error.code)) {
      return res.status(error.code === 'username_ambiguous' ? 409 : 400).json({ error: error.code });
    }
    console.error('[crm] grant staff access error:', error);
    return res.status(500).json({ error: 'failed' });
  }
});

crmRouter.delete('/api/admin/crm/referral-authorization/staff-access/pending/:id', authMiddleware, (req, res) => {
  if (!removePendingStaffAccess(req.params.id)) return res.status(404).json({ error: 'not_found' });
  return res.json({ ok: true });
});

crmRouter.delete('/api/admin/crm/referral-authorization/staff-access/:customerId', authMiddleware, (req, res) => {
  try {
    revokeStaffAccess(req.params.customerId, req.user?.u || 'admin');
    return res.json({ ok: true });
  } catch (error) {
    if (error.code === 'customer_not_found') return res.status(404).json({ error: error.code });
    if (['not_staff_authorized', 'access_is_permanent'].includes(error.code)) {
      return res.status(409).json({ error: error.code });
    }
    console.error('[crm] revoke staff access error:', error);
    return res.status(500).json({ error: 'failed' });
  }
});

crmRouter.get('/api/admin/crm/referral-authorization/settings', authMiddleware, (_req, res) => {
  res.json({ enabled: isReferralAuthorizationEnabled() });
});

crmRouter.put('/api/admin/crm/referral-authorization/settings', authMiddleware, (req, res) => {
  if (typeof req.body?.enabled !== 'boolean') {
    return res.status(400).json({ error: 'enabled_must_be_boolean' });
  }
  const enabled = req.body.enabled;
  setReferralAuthorizationEnabled(enabled);
  return res.json({ enabled });
});

const requireReferralManageAccess = createPermissionAccessMiddleware('manage_referrals');

crmRouter.get('/api/admin/crm/referral-program/settings', authMiddleware, (_req, res) => {
  res.json(getReferralProgramSettings());
});

crmRouter.put(
  '/api/admin/crm/referral-program/settings',
  authMiddleware,
  (req, res) => {
    try {
      const result = updateReferralProgramSettings({
        status: req.body?.status,
        required_amount_minor: req.body?.required_amount_minor,
        reward_minor: req.body?.reward_minor,
        apply_to_existing: Boolean(req.body?.apply_to_existing),
      });
      return res.json(result);
    } catch (error) {
      if (error?.status) {
        return res.status(error.status).json({ error: error.code || 'invalid_settings', message: error.message });
      }
      console.error('[crm] Update referral program settings error:', error);
      return res.status(500).json({ error: 'referral_settings_update_failed' });
    }
  },
);

crmRouter.get('/api/admin/crm/referral-program/review-reward-settings', authMiddleware, (_req, res) => {
  res.json(getReviewRewardSettings());
});

crmRouter.put('/api/admin/crm/referral-program/review-reward-settings', authMiddleware, (req, res) => {
  try {
    const settings = updateReviewRewardSettings({
      target: req.body?.target,
      reward_minor: req.body?.reward_minor,
      notify_enabled: req.body?.notify_enabled,
      notify_message: req.body?.notify_message,
    });
    return res.json({ ok: true, settings });
  } catch (error) {
    if (error?.status) {
      return res.status(error.status).json({ error: error.code || 'invalid_settings', message: error.message });
    }
    console.error('[crm] Update review reward settings error:', error);
    return res.status(500).json({ error: 'review_reward_settings_update_failed' });
  }
});

crmRouter.put(
  '/api/admin/crm/customers/:id/referral-terms',
  authMiddleware,
  requireReferralManageAccess,
  (req, res) => {
    try {
      const terms = setCustomerCustomReferralTerms(req.params.id, {
        required_amount_minor: req.body?.required_amount_minor,
        reward_minor: req.body?.reward_minor,
      });
      return res.json({ ok: true, ...terms });
    } catch (error) {
      if (error?.status) {
        return res.status(error.status).json({ error: error.code || 'invalid_terms', message: error.message });
      }
      console.error('[crm] Update customer referral terms error:', error);
      return res.status(500).json({ error: 'customer_referral_terms_failed' });
    }
  },
);
crmRouter.get('/api/admin/crm/referral-authorization/disallowed-usernames', authMiddleware, (req, res) => {
  const paging = parseListPaging(req.query);
  if (paging.paged) return res.json(listDisallowedInviterUsernamesPage(paging));
  return res.json({ items: listDisallowedInviterUsernames() });
});

crmRouter.post('/api/admin/crm/referral-authorization/disallowed-usernames', authMiddleware, (req, res) => {
  try {
    const items = addDisallowedInviterUsernames(req.body?.usernames, req.user?.u || 'admin');
    return res.json({ items });
  } catch (error) {
    if (['usernames_must_be_array', 'usernames_count_invalid', 'username_invalid'].includes(error.code)) {
      return res.status(400).json({ error: error.code });
    }
    if (error.code === 'username_has_invite_ban') {
      return res.status(409).json({ error: error.code, username: error.username });
    }
    console.error('[crm] add disallowed inviter usernames error:', error);
    return res.status(500).json({ error: 'failed' });
  }
});

crmRouter.delete('/api/admin/crm/referral-authorization/disallowed-usernames/:username', authMiddleware, (req, res) => {
  const removed = removeDisallowedInviterUsername(req.params.username);
  if (!removed) return res.status(404).json({ error: 'not_found' });
  return res.json({ ok: true });
});

crmRouter.post('/api/admin/crm/referral-authorization/disallowed-usernames/:username/convert-to-invite-ban', authMiddleware, (req, res) => {
  try {
    const result = db.transaction(() => {
      const removed = removeDisallowedInviterUsername(req.params.username);
      if (!removed) throw Object.assign(new Error('not_found'), { code: 'not_found' });
      return createInviteBanByUsername({
        telegramUsername: req.params.username,
        reason: req.body?.reason,
        bannedBy: req.user?.u || 'admin',
      });
    }).immediate();
    return res.json({ ok: true, ...result });
  } catch (error) {
    if (error.code === 'not_found') return res.status(404).json({ error: error.code });
    if (error.code === 'username_ambiguous') return res.status(409).json({ error: error.code });
    console.error('[crm] convert reserved username error:', error);
    return res.status(500).json({ error: 'failed' });
  }
});

crmRouter.get('/api/admin/crm/invite-ban-reason-templates', authMiddleware, (_req, res) => {
  try {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'invite_ban_reason_templates'").get();
    res.json({ templates: row ? JSON.parse(row.value) : [] });
  } catch (error) {
    res.status(500).json({ error: 'failed' });
  }
});

crmRouter.put('/api/admin/crm/invite-ban-reason-templates', authMiddleware, (req, res) => {
  const templates = Array.isArray(req.body?.templates)
    ? [...new Set(req.body.templates.map((item) => String(item).trim()).filter(Boolean))]
    : null;
  if (!templates) return res.status(400).json({ error: 'templates_must_be_array' });
  if (templates.length > 20 || templates.some((item) => item.length > 200)) {
    return res.status(400).json({ error: 'templates_too_large' });
  }
  db.prepare(`
    INSERT INTO settings (key, value) VALUES ('invite_ban_reason_templates', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(JSON.stringify(templates));
  return res.json({ templates });
});

crmRouter.get('/api/admin/crm/invite-bans', authMiddleware, (req, res) => {
  const paging = parseListPaging(req.query);
  if (paging.paged) return res.json(listInviteBansPage(paging));
  const result = listInviteBans();
  res.json({ items: result.active, pending: result.pending });
});

crmRouter.post('/api/admin/crm/invite-bans', authMiddleware, (req, res) => {
  try {
    const common = { reason: req.body?.reason, bannedBy: req.user?.u || 'admin' };
    const result = req.body?.customer_id
      ? { kind: 'active', ban: createInviteBan({ customerId: String(req.body.customer_id), ...common }) }
      : createInviteBanByUsername({ telegramUsername: req.body?.telegram_username, ...common });
    return res.json({ ok: true, ...result });
  } catch (error) {
    if (error.code === 'customer_not_found') return res.status(404).json({ error: error.code });
    if (error.code === 'already_invite_banned') return res.status(409).json({ error: error.code });
    if (error.code === 'username_ambiguous') return res.status(409).json({ error: error.code });
    if (['reason_too_long', 'username_invalid'].includes(error.code)) return res.status(400).json({ error: error.code });
    if (error.code === 'username_reserved') return res.status(409).json({ error: error.code });
    console.error('[crm] create invite ban error:', error);
    return res.status(500).json({ error: 'failed' });
  }
});

crmRouter.delete('/api/admin/crm/invite-bans/pending/:id', authMiddleware, (req, res) => {
  if (!removePendingInviteBan(req.params.id)) return res.status(404).json({ error: 'not_found' });
  return res.json({ ok: true });
});

crmRouter.delete('/api/admin/crm/invite-bans/:id', authMiddleware, (req, res) => {
  const removed = removeInviteBan(req.params.id, {
    unbannedBy: req.user?.u || 'admin',
    reason: req.body?.reason,
  });
  if (!removed) return res.status(404).json({ error: 'not_found' });
  return res.json({ ok: true });
});

// ----- Quick replies (FAQ) -------------------------------------------------

crmRouter.get('/api/admin/crm/bot/quick-replies', authMiddleware, (req, res) => {
  try {
    res.json({ items: listQuickReplies() });
  } catch (err) {
    console.error('[crm] Bot quick-replies list error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

function quickReplyErrorToHttp(err) {
  if (
    err.code === 'title_required' ||
    err.code === 'title_too_long' ||
    err.code === 'response_required' ||
    err.code === 'response_too_long' ||
    err.code === 'keywords_too_long'
  ) {
    return { status: 400, body: { error: err.code } };
  }
  if (err.code === 'quick_reply_not_found') {
    return { status: 404, body: { error: err.code } };
  }
  return null;
}

crmRouter.post('/api/admin/crm/bot/quick-replies', authMiddleware, (req, res) => {
  try {
    const item = createQuickReply({
      title: req.body?.title,
      keywords: req.body?.keywords,
      response_text: req.body?.response_text,
      // Ссылка на быструю заготовку Telegram: текст читается из неё в момент
      // отправки, а response_text остаётся запасным.
      telegram_shortcut_id: req.body?.telegram_shortcut_id,
      telegram_shortcut_name: req.body?.telegram_shortcut_name,
      is_active: req.body?.is_active,
      sort_order: req.body?.sort_order,
    });
    res.json({ ok: true, item });
  } catch (err) {
    const mapped = quickReplyErrorToHttp(err);
    if (mapped) return res.status(mapped.status).json(mapped.body);
    console.error('[crm] Bot quick-reply create error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

crmRouter.put('/api/admin/crm/bot/quick-replies/:id', authMiddleware, (req, res) => {
  try {
    const item = updateQuickReply(req.params.id, {
      title: req.body?.title,
      keywords: req.body?.keywords,
      response_text: req.body?.response_text,
      // Ссылка на быструю заготовку Telegram: текст читается из неё в момент
      // отправки, а response_text остаётся запасным.
      telegram_shortcut_id: req.body?.telegram_shortcut_id,
      telegram_shortcut_name: req.body?.telegram_shortcut_name,
      is_active: req.body?.is_active,
      sort_order: req.body?.sort_order,
    });
    res.json({ ok: true, item });
  } catch (err) {
    const mapped = quickReplyErrorToHttp(err);
    if (mapped) return res.status(mapped.status).json(mapped.body);
    console.error('[crm] Bot quick-reply update error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

crmRouter.delete('/api/admin/crm/bot/quick-replies/:id', authMiddleware, (req, res) => {
  try {
    const removed = deleteQuickReply(req.params.id);
    if (!removed) return res.status(404).json({ error: 'quick_reply_not_found' });
    res.json({ ok: true, removed });
  } catch (err) {
    console.error('[crm] Bot quick-reply delete error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

// Проверка фразы: какое правило сработает на этот текст. Нужна, чтобы менеджер
// видел результат до сохранения и не гадал, почему бот молчит. Считается тем же
// матчером, что и в бою — иначе проверка врала бы.
// Заготовки из Telegram («Избранное» → Быстрые ответы, например «/график»).
// Живут в аккаунте менеджера, а не в нашей базе: читаются через userbot.
// Нужны форме правила как источник текста — чтобы не копировать ответ руками.
crmRouter.get('/api/admin/crm/bot/telegram-quick-replies', authMiddleware, async (req, res) => {
  try {
    if (!(await isUserbotAvailable())) {
      // Не 500: это ожидаемое состояние, когда userbot лежит. Форма покажет
      // понятную подпись, а не «ошибка сервера».
      return res.status(503).json({ error: 'userbot_unavailable' });
    }
    // Текст нужен всегда: без него кнопка нечего подставлять.
    const result = await listUserbotQuickReplies({ withText: true });
    if (!result.ok) {
      return res.status(502).json({ error: result.error || 'quick_replies_failed' });
    }
    res.json({
      ok: true,
      items: (result.quick_replies || []).map((item) => ({
        id: item.id,
        name: item.name,
        // Пусто, если Telegram не отдал сообщение-шаблон: форма подсветит
        // такую заготовку как недоступную, а не подставит пустоту молча.
        text: typeof item.text === 'string' ? item.text : '',
      })),
    });
  } catch (err) {
    console.error('[crm] Telegram quick-replies error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

crmRouter.post('/api/admin/crm/bot/quick-replies/test', authMiddleware, (req, res) => {
  try {
    const text = String(req.body?.text ?? '').trim();
    if (!text) return res.status(400).json({ error: 'text_required' });
    if (text.length > 1000) return res.status(400).json({ error: 'text_too_long' });

    const matched = matchQuickReply(text);
    res.json({
      ok: true,
      normalized: normalizeForMatch(text),
      matched: matched
        ? {
            id: matched.id,
            title: matched.title,
            response_text: matched.response_text,
          }
        : null,
    });
  } catch (err) {
    console.error('[crm] Bot quick-reply test error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

// Перестановка правил местами. Порядок определяет, какое правило выигрывает
// при равном совпадении, поэтому «выше/ниже» в интерфейсе надёжнее ручного числа.
crmRouter.post('/api/admin/crm/bot/quick-replies/:id/move', authMiddleware, (req, res) => {
  try {
    const direction = String(req.body?.direction ?? '');
    if (direction !== 'up' && direction !== 'down') {
      return res.status(400).json({ error: 'invalid_direction' });
    }
    const items = listQuickReplies();
    const index = items.findIndex((r) => String(r.id) === String(req.params.id));
    if (index === -1) return res.status(404).json({ error: 'quick_reply_not_found' });
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= items.length) {
      return res.json({ ok: true, moved: false, items });
    }

    // Перенумеровываем весь список с шагом 10, чтобы порядок был однозначным
    // даже если у правил раньше стояли одинаковые или случайные sort_order.
    const reordered = [...items];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    const update = db.prepare(
      `UPDATE bot_quick_replies SET sort_order = ?, updated_at = DATETIME('now') WHERE id = ?`,
    );
    const applyOrder = db.transaction((list) => {
      list.forEach((item, i) => update.run((i + 1) * 10, item.id));
    });
    applyOrder(reordered);

    res.json({ ok: true, moved: true, items: listQuickReplies() });
  } catch (err) {
    console.error('[crm] Bot quick-reply move error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

// ----- Status templates ----------------------------------------------------

crmRouter.get('/api/admin/crm/bot/status-templates', authMiddleware, (req, res) => {
  try {
    res.json({
      events: BOT_STATUS_EVENTS,
      items: listStatusTemplates(),
    });
  } catch (err) {
    console.error('[crm] Bot status-templates list error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

crmRouter.put(
  '/api/admin/crm/bot/status-templates/:event',
  authMiddleware,
  (req, res) => {
    try {
      const item = upsertStatusTemplate(req.params.event, {
        title: req.body?.title,
        body: req.body?.body,
        is_active: req.body?.is_active,
      });
      res.json({ ok: true, item });
    } catch (err) {
      if (
        err.code === 'invalid_event' ||
        err.code === 'title_too_long' ||
        err.code === 'body_too_long'
      ) {
        return res.status(400).json({ error: err.code });
      }
      console.error('[crm] Bot status-template upsert error:', err);
      res.status(500).json({ error: 'failed', message: err.message });
    }
  },
);

// ----- Send notifications --------------------------------------------------

/**
 * Отправляет сообщение через Telegram Business API напрямую (без bot-процесса)
 * и пишет результат в bot_message_log. Контракт совместим со старым
 * helper'ом из bot.js — call-sites notify-status и send-price ниже не
 * меняются.
 */
async function sendNotificationViaBot({
  businessConnectionId,
  chatId,
  text,
  parseMode = null,
  customerId = null,
  customerTelegramId = null,
  templateKind = 'status',
  templateId = null,
  templateEvent = null,
  messageType = 'status',
  meta = null,
} = {}) {
  const result = await sendBusinessMessage({
    businessConnectionId,
    chatId,
    text,
    parseMode,
  });
  // Журнал заполняется и для успеха, и для неудачи — иначе админ не увидит,
  // что отправка падает (а это и был исходный симптом «бот не отвечает»).
  // Поле outcome помогает быстро отфильтровать неуспешные в UI журнала.
  const baseLog = {
    businessConnectionId,
    chatId,
    customerId,
    customerTelegramId,
    direction: 'out',
    messageType,
    templateKind,
    templateId,
    templateEvent,
    text,
  };
  if (result.ok) {
    logBotMessage({
      ...baseLog,
      meta: { ...(meta || {}), outcome: 'sent' },
    });
    return { ok: true, telegramMessageId: result.telegramMessageId };
  }
  logBotMessage({
    ...baseLog,
    meta: { ...(meta || {}), outcome: 'failed', error: result.error },
  });
  return { ok: false, error: result.error };
}

// Старые endpoints /bot/notify-status и /bot/notify-status/preview удалены
// в код-ревью авто-нотификаций (8.05.2026). Раньше менеджер вручную нажимал
// «Отправить клиенту» в OrderBotNotifier, фронт показывал preview и слал
// /notify-status. Теперь триггер — сам PATCH /orders/:id (см.
// utils/auto-notify.js), preview не нужен (текст вычисляется и логируется
// сервером), а ручной канал перенесён в /bot/send-custom (свободный текст).
// Если в будущем понадобится ручная отправка по конкретному event-шаблону
// — восстановить из git history (commit перед этим code review).

/**
 * Выдача прайса с кодом верификации. Менеджер нажимает кнопку «Отправить
 * прайс» в карточке клиента — бэк генерирует код, привязывает к customers,
 * подставляет в шаблон `price_list` и шлёт через бот от имени менеджера.
 */
crmRouter.post('/api/admin/crm/bot/send-price', authMiddleware, async (req, res) => {
  try {
    const customerId = String(req.body?.customer_id ?? '');
    if (!customerId) {
      return res.status(400).json({ error: 'customer_id_required' });
    }
    const customer = db
      .prepare(`SELECT * FROM customers WHERE id = ?`)
      .get(customerId);
    if (!customer) {
      return res.status(404).json({ error: 'customer_not_found' });
    }
    if (!customer.telegram_id) {
      return res.status(400).json({ error: 'customer_has_no_telegram_id' });
    }
    const template = getStatusTemplate('price_list');
    if (!template || !template.is_active) {
      return res.status(400).json({ error: 'price_list_template_inactive' });
    }
    const active = getActiveBusinessConnection();
    if (!active) {
      return res.status(400).json({ error: 'no_active_connection' });
    }
    const code = generateVerificationCode();
    attachVerificationCode({ telegramId: customer.telegram_id, code });
    const variables = {
      verification_code: code,
      customer_name:
        [customer.first_name, customer.last_name].filter(Boolean).join(' ') ||
        (customer.telegram_username ? `@${customer.telegram_username}` : 'клиент'),
      customer_username: customer.telegram_username || '',
      customer_telegram_id: customer.telegram_id,
      store_name: 'НАВАЛИВАЙ',
    };
    const templateBody = convertLegacyTelegramMarkup(template.body);
    const text = renderTemplate(templateBody, variables, { escapeValues: true });
    // Защита от пустого шаблона (админ мог стереть body, но не снять is_active).
    // В этом случае не отправляем — клиент бы получил пустое сообщение.
    if (!text.trim()) {
      return res.status(400).json({ error: 'template_empty' });
    }

    // Блокировка: прайс не отправляем заблокированным клиентам
    // (как и авто-уведомления в auto-notify.js, и ручные в send-custom).
    const priceBlockGate = gateSendCustomTelegramForCrmBlock(customer.id);
    if (!priceBlockGate.ok) {
      return res.status(403).json({
        error: priceBlockGate.error,
        message: 'Клиент заблокирован, отправка прайса отключена.',
      });
    }

    const sendResult = await sendNotificationViaBot({
      businessConnectionId: active.id,
      chatId: String(customer.telegram_id),
      text,
      parseMode: TELEGRAM_HTML_PARSE_MODE,
      customerId: customer.id,
      customerTelegramId: customer.telegram_id,
      templateKind: 'status',
      templateId: template.id,
      templateEvent: 'price_list',
      messageType: 'price',
      meta: { verification_code: code },
    });
    if (!sendResult.ok) {
      // Деталь ошибки уже в журнале (bot_message_log meta.error).
      return res.status(502).json({ error: 'send_failed' });
    }
    res.json({
      ok: true,
      verification_code: code,
      telegram_message_id: sendResult.telegramMessageId,
      text,
    });
  } catch (err) {
    console.error('[crm] Bot send-price error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

/**
 * Свободное сообщение клиенту от менеджера (бронь вкуса, ответ на нестандартный
 * вопрос, договорённость о времени и т.п.). Костя 29.04.2026: «возможность
 * написать человеку никуда убрать не надо, может что-то ему сказать».
 *
 * Принимает либо order_id (берём customer_id оттуда), либо явный customer_id.
 * Текст ничем не валидируется кроме длины — это ручное сообщение от человека.
 */
crmRouter.post('/api/admin/crm/bot/send-custom', authMiddleware, async (req, res) => {
  try {
    const text = String(req.body?.text ?? '').trim();
    if (!text) {
      return res.status(400).json({ error: 'text_required' });
    }
    if (text.length > 4000) {
      return res.status(400).json({ error: 'text_too_long' });
    }
    const orderId = req.body?.order_id ? String(req.body.order_id) : null;
    let customerId = req.body?.customer_id ? String(req.body.customer_id) : null;
    if (!customerId && orderId) {
      const order = db
        .prepare(`SELECT customer_id FROM orders WHERE id = ?`)
        .get(orderId);
      if (!order) {
        return res.status(404).json({ error: 'order_not_found' });
      }
      customerId = order.customer_id ? String(order.customer_id) : null;
    }
    if (!customerId) {
      return res.status(400).json({ error: 'customer_id_or_order_id_required' });
    }
    const customer = db
      .prepare(`SELECT * FROM customers WHERE id = ?`)
      .get(customerId);
    if (!customer) {
      return res.status(404).json({ error: 'customer_not_found' });
    }
    if (!customer.telegram_id) {
      return res.status(400).json({ error: 'customer_has_no_telegram_id' });
    }

    const blockGate = gateSendCustomTelegramForCrmBlock(customer.id);
    if (!blockGate.ok) {
      return res.status(403).json({
        error: blockGate.error,
        message:
          'Клиент в активном блоке CRM. Ручные сообщения отключены, как и авто-уведомления.',
      });
    }

    // Сначала пробуем userbot (MTProto от лица аккаунта менеджера) —
    // нет 24-часового ограничения и сообщение приходит клиенту в его
    // обычный чат с менеджером, неотличимо от ручной отправки.
    if (await isUserbotAvailable()) {
      const ubResult = await sendViaUserbot({
        chatId: String(customer.telegram_id),
        text,
        orderId,
        // Получатель закреплён по Telegram ID. Username передаём только как
        // справочные данные; send-message не делает скрытый resolveUsername.
        username: customer.telegram_username || null,
        // verified: клиент в CRM есть → это не холодная рассылка.
        verified: true,
        // auto:false — ручная отправка, не авто-уведомление (для
        // корректной фильтрации в crm-operations.js).
        auto: false,
      });
      if (ubResult.ok) {
        return res.json({
          ok: true,
          telegram_message_id: ubResult.telegram_message_id,
          via: 'userbot',
        });
      }
      // ambiguous = userbot мог отправить (timeout, потерянный ответ).
      // Не делаем fallback — иначе клиент получит дубль в чате. Возвращаем
      // 502 с outcome, фронт показывает «не уверены, проверьте чат».
      if (ubResult.outcome === 'ambiguous') {
        console.warn(
          '[crm] userbot send-custom ambiguous (мог отправить, ответ потерян):',
          ubResult.error,
        );
        return res.status(502).json({
          error: 'userbot_ambiguous',
          message: 'Сообщение, возможно, отправлено через userbot, но ответ потерян. Проверьте чат с клиентом перед повторной отправкой.',
          via: 'userbot',
        });
      }
      console.warn(
        `[crm] userbot send-custom ${ubResult.outcome}, fallback to business mode:`,
        ubResult.error,
      );
    }

    // Fallback на Business mode (Bot API).
    const active = getActiveBusinessConnection();
    if (!active) {
      return res.status(400).json({ error: 'no_active_connection' });
    }
    const sendResult = await sendNotificationViaBot({
      businessConnectionId: active.id,
      chatId: String(customer.telegram_id),
      text,
      customerId: customer.id,
      customerTelegramId: customer.telegram_id,
      templateKind: null,
      templateId: null,
      templateEvent: null,
      messageType: 'manual',
      meta: orderId ? { order_id: orderId } : null,
    });
    if (!sendResult.ok) {
      return res.status(502).json({ error: 'send_failed' });
    }
    res.json({
      ok: true,
      telegram_message_id: sendResult.telegramMessageId,
      via: 'business_mode',
    });
  } catch (err) {
    console.error('[crm] Bot send-custom error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

// ----- Log -----------------------------------------------------------------

crmRouter.get('/api/admin/crm/bot/log', authMiddleware, (req, res) => {
  try {
    const limit = Number(req.query.limit) || 50;
    const offset = Number(req.query.offset) || 0;
    const chatId = req.query.chat_id ? String(req.query.chat_id) : null;
    // Фильтр по типу: панель автоответов запрашивает только свои записи.
    // Без него в историю попадали ручные быстрые ответы (/прайс), которые
    // пишутся под тем же типом 'quick_reply'.
    const messageType = req.query.message_type ? String(req.query.message_type) : null;
    res.json({ items: listBotLog({ limit, offset, chatId, messageType }) });
  } catch (err) {
    console.error('[crm] Bot log error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

// Поиск клиентов для админских autocomplete (новый POS-флоу + любые модалки).
// `recent=1` — при пустом q вернуть последних N клиентов (для «блокнота» кассы).
// `pos_only=1` — фильтрует выдачу до клиентов с признаком «проходняк»
// (telegram_id IS NULL ИЛИ имеет хотя бы один pos_sale). Используется блокнотом
// кассы чтобы не подмешивать туда онлайн-покупателей Mini App.
function parseTruthyParam(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value ?? '').toLowerCase());
}
crmRouter.get('/api/admin/crm/customers/search', authMiddleware, (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const limitRaw = Number(req.query.limit);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 20;
    const includeRecent = parseTruthyParam(req.query.recent);
    const posOnly = parseTruthyParam(req.query.pos_only);
    const items = searchCustomers({ q, limit, includeRecent, posOnly });
    res.json({ items });
  } catch (error) {
    console.error('[crm] Search customers error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Поиск заказа по постоянному номеру клиента (штрихкод).
// Продавец сканирует штрихкод → получаем клиента и его собранный заказ.
// Не 404: ответ всегда 200 с полем `result`, чтобы фронт мог озвучить
// «Заказ не найден» и не путать с ошибкой сервера.
crmRouter.post('/api/admin/crm/client-code', authMiddleware, (req, res) => {
  try {
    const rawCode = String(req.body?.code ?? '').trim();
    const code = normalizePickupBarcode(rawCode);
    if (!code) {
      return res.json({ result: CLIENT_CODE_LOOKUP_RESULT.INVALID_CODE, reason: 'code_required' });
    }
    const lookup = lookupClientCode(code, db);
    return res.json(lookup);
  } catch (error) {
    console.error('[crm] Client code lookup error:', error);
    return res.status(500).json({
      result: CLIENT_CODE_LOOKUP_RESULT.ORDER_NOT_FOUND,
      error: 'client_code_lookup_failed',
      message: 'Не удалось найти заказ по коду. Повторите попытку.',
    });
  }
});

// Exact, read-only referral lookup; must be registered before /customers/:id.
crmRouter.get('/api/admin/crm/customers/inviter', authMiddleware, (req, res) => {
  try {
    res.json(findCrmInviter(db, req.query.username));
  } catch (error) {
    if (error.status === 400 || error.status === 409) {
      return res.status(error.status).json({ error: error.code, message: error.message });
    }
    console.error('[crm] Inviter lookup error:', error);
    res.status(500).json({ error: 'failed', message: 'Не удалось найти пригласившего. Повторите попытку.' });
  }
});

// Создание / переиспользование клиента из кассы.
// Тело: { name: "Иван Петров", phone: "+375 33 123-45-67" }
// Возвращает: { customer, merged: boolean } — merged=true если найден
// существующий клиент с таким же телефоном (например, Telegram-клиент).
crmRouter.post('/api/admin/crm/pos-customers', authMiddleware, (req, res) => {
  try {
    const result = createOrMergePosCustomer({
      name: req.body?.name,
      phone: req.body?.phone,
      createdBy: req.user?.u || 'admin',
    });
    res.json({ ok: true, customer: result.customer, merged: result.merged });
  } catch (err) {
    if (err.code === 'name_required' || err.code === 'phone_invalid') {
      return res.status(400).json({ error: err.code });
    }
    console.error('[crm] Create POS customer error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

// Soft-delete клиента из блокнота кассы (помечает deleted_at = NOW).
// История чеков (pos_sales) и заказов (orders) не трогается. Возвращает
// 404 если клиента нет или он уже soft-deleted.
crmRouter.delete('/api/admin/crm/pos-customers/:id', authMiddleware, (req, res) => {
  try {
    const removed = softDeleteCustomer(req.params.id);
    if (!removed) return res.status(404).json({ error: 'customer_not_found' });
    res.json({ ok: true, removed });
  } catch (err) {
    console.error('[crm] Soft-delete customer error:', err);
    res.status(500).json({ error: 'failed', message: err.message });
  }
});

// История покупок клиента (онлайн-заказы + POS-чеки в одном списке).
crmRouter.get('/api/admin/crm/customers/:id/purchases', authMiddleware, (req, res) => {
  try {
    const exists = db.prepare('SELECT id FROM customers WHERE id = ?').get(req.params.id);
    if (!exists) return res.status(404).json({ error: 'not_found' });
    const limitRaw = Number(req.query.limit);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 50;
    const items = getCustomerPurchaseHistory(req.params.id, { limit });
    res.json({ items });
  } catch (error) {
    console.error('[crm] Customer purchases error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.get('/api/admin/crm/customers/:id', authMiddleware, (req, res) => {
  try {
    const { id } = req.params;

    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!customer) {
      return res.status(404).json({ error: 'not_found' });
    }

    const orders = db.prepare(`
      SELECT * FROM orders
      WHERE customer_id = ?
      ORDER BY created_at DESC
    `).all(id);

    const blocks = db.prepare(`
      SELECT * FROM customer_blocks
      WHERE customer_id = ? AND active = 1
    `).all(id);

    const visitLogs = db.prepare(`
      SELECT * FROM visit_logs
      WHERE customer_id = ?
      ORDER BY visited_at DESC
      LIMIT 50
    `).all(id);

    // POS-чеки клиента (новое: после привязки кассы к клиентам).
    // Кладём отдельным массивом, чтобы UI карточки клиента мог отрисовать
    // объединённую историю онлайн + офлайн.
    const posSales = db.prepare(`
      SELECT * FROM pos_sales
      WHERE customer_id = ?
      ORDER BY created_at DESC
    `).all(id);

    const cardPayment = customer.telegram_id
      ? getCardCustomerSnapshot(customer.telegram_id, customer.telegram_username || '')
      : null;

    res.json({
      ...customer,
      card_payment: cardPayment,
      orders,
      posSales,
      blocks,
      visitLogs,
      discount_block: getDiscountBlockStatus(customer),
    });
  } catch (error) {
    console.error('[crm] Get customer error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.patch('/api/admin/crm/customers/:id', authMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    const { notes, phone } = req.body;

    const current = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!current) {
      return res.status(404).json({ error: 'not_found' });
    }

    let nextNotes = current.notes;
    if (notes !== undefined) {
      try {
        nextNotes = sanitizeCustomerNote(notes);
      } catch (err) {
        if (err.code === 'note_too_long') {
          return res.status(400).json({ error: 'note_too_long' });
        }
        throw err;
      }
    }

    db.prepare(`
      UPDATE customers 
      SET notes = ?, phone = ?, updated_at = DATETIME('now')
      WHERE id = ?
    `).run(nextNotes, phone !== undefined ? phone : current.phone, id);

    if (notes !== undefined) {
      touchKanbanOrdersForCustomer(id);
    }

    const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    res.json(updated);
  } catch (error) {
    console.error('[crm] Update customer error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// =========================
// ЗАМЕТКИ О КЛИЕНТАХ
// =========================
crmRouter.put('/api/admin/crm/customer-notes', authMiddleware, (req, res) => {
  try {
    const { customer_id, telegram_username, notes } = req.body || {};
    if (!customer_id && !telegram_username) {
      return res.status(400).json({ error: 'customer_id_or_telegram_username_required' });
    }
    try {
      const result = upsertCustomerNote({
        customer_id,
        telegram_username,
        notes,
        created_by: req.user?.u || 'admin',
      });
      if (result.kind === 'pending') {
        return res.json({
          ok: true,
          kind: 'pending',
          pending: serializePendingNote(result.pending),
        });
      }
      if (result.kind === 'pending_cleared') {
        return res.json({ ok: true, kind: 'pending_cleared', removed: result.removed });
      }
      return res.json({
        ok: true,
        kind: 'active',
        notes: result.notes,
        customer: {
          id: result.customer.id,
          notes: result.customer.notes,
          telegram_username: result.customer.telegram_username,
        },
      });
    } catch (err) {
      if (err.code === 'customer_not_found') {
        return res.status(404).json({ error: 'customer_not_found' });
      }
      if (err.code === 'note_too_long') {
        return res.status(400).json({ error: 'note_too_long' });
      }
      if (err.code === 'invalid_telegram_username') {
        return res.status(400).json({ error: 'invalid_telegram_username' });
      }
      throw err;
    }
  } catch (error) {
    console.error('[crm] Upsert customer note error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.delete('/api/admin/crm/customer-notes', authMiddleware, (req, res) => {
  try {
    const { customer_id, telegram_username, pending_id } = req.body || {};
    if (!customer_id && !telegram_username && pending_id === undefined) {
      return res.status(400).json({ error: 'customer_id_or_telegram_username_or_pending_id_required' });
    }
    const result = clearCustomerNote({ customer_id, telegram_username, pending_id });
    if (result.kind === 'pending_removed' && !result.removed) {
      return res.status(404).json({ error: 'not_found' });
    }
    res.json({ ok: true, ...result });
  } catch (error) {
    if (error.code === 'invalid_telegram_username') {
      return res.status(400).json({ error: 'invalid_telegram_username' });
    }
    if (error.code === 'customer_not_found') {
      return res.status(404).json({ error: 'customer_not_found' });
    }
    console.error('[crm] Clear customer note error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.get('/api/admin/crm/customer-notes/pending', authMiddleware, (req, res) => {
  try {
    const limit = Number(req.query?.limit) || 100;
    const rows = listPendingCustomerNotes({ limit });
    res.json({ pending: rows.map(serializePendingNote) });
  } catch (error) {
    console.error('[crm] List pending customer notes error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// =========================
// БЛОКИРОВКИ КЛИЕНТОВ
// =========================
// Универсальный create. Принимает либо customer_id (известный клиент),
// либо telegram_username (для превентивных банов).
// duration: { unit: 'minutes'|'hours'|'days'|'forever', value?: number }
crmRouter.post('/api/admin/crm/blocks', authMiddleware, (req, res) => {
  try {
    const { customer_id, telegram_username, reason, duration } = req.body || {};
    if (!customer_id && !telegram_username) {
      return res.status(400).json({ error: 'customer_id_or_telegram_username_required' });
    }
    let block_until = null;
    try {
      block_until = computeBlockUntil(duration || { unit: 'forever' });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
    try {
      const result = createBlock({
        customer_id,
        telegram_username,
        block_until,
        reason: typeof reason === 'string' ? reason.trim() || null : null,
        blocked_by: req.user?.u || 'admin',
        // Перебан без ручной разблокировки: активный блок заменяется новым.
        replace: req.body?.replace === true,
      });
      return res.json({
        ok: true,
        kind: result.kind,
        block: serializeBlock(result.block, result.kind),
        replaced_block_id: result.replaced_block_id ?? null,
      });
    } catch (err) {
      if (err.code === 'already_blocked') {
        return res.status(409).json({
          error: 'already_blocked',
          existing: serializeBlock(err.existing, 'active'),
        });
      }
      if (err.code === 'customer_not_found') {
        return res.status(404).json({ error: 'customer_not_found' });
      }
      throw err;
    }
  } catch (error) {
    console.error('[crm] Create block error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Снятие блокировки (active customer_blocks).
crmRouter.delete('/api/admin/crm/blocks/:id', authMiddleware, (req, res) => {
  try {
    const updated = unblockCustomerBlock(req.params.id, {
      unblocked_by: req.user?.u || 'admin',
      unblock_reason: typeof req.body?.unblock_reason === 'string' ? req.body.unblock_reason.trim() || null : null,
    });
    if (!updated) {
      // Может быть pending — попробуем удалить
      const removedPending = deletePendingBan(req.params.id);
      if (removedPending) {
        return res.json({ ok: true, kind: 'pending_removed' });
      }
      return res.status(404).json({ error: 'not_found' });
    }
    res.json({ ok: true, kind: 'unblocked', block: serializeBlock(updated, 'active') });
  } catch (error) {
    console.error('[crm] Unblock error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Список всех активных блокировок (для раздела «Заблокированные»).
// Включает и реальные блоки и pending — с указанием kind.
crmRouter.get('/api/admin/crm/blocks', authMiddleware, (req, res) => {
  try {
    const paging = parseListPaging(req.query);
    if (paging.paged) return res.json(listBlocksPage(paging));
    // Тот же предикат «активный блок», что и в utils/customer-blocks.js,
    // но с явным префиксом cb.* — без хрупких строковых replace.
    const activeBlocks = db.prepare(`
      SELECT cb.*, c.telegram_id, c.telegram_username, c.first_name, c.last_name, c.phone
      FROM customer_blocks cb
      JOIN customers c ON c.id = cb.customer_id
      WHERE cb.active = 1
        AND (cb.block_until IS NULL OR cb.block_until > DATETIME('now'))
      ORDER BY cb.blocked_at DESC
    `).all();

    const pendingBans = db.prepare(`
      SELECT * FROM pending_customer_bans
      WHERE ${PENDING_ACTIVE_PREDICATE}
      ORDER BY created_at DESC
    `).all();

    res.json({
      active: activeBlocks.map((row) => ({
        ...serializeBlock(row, 'active'),
        customer: {
          telegram_id: row.telegram_id,
          telegram_username: row.telegram_username,
          first_name: row.first_name,
          last_name: row.last_name,
          phone: row.phone,
        },
      })),
      pending: pendingBans.map((row) => serializeBlock(row, 'pending')),
    });
  } catch (error) {
    console.error('[crm] List blocks error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Уведомление о блокировке через userbot
crmRouter.post('/api/admin/crm/blocks/:blockId/notify', authMiddleware, async (req, res) => {
  try {
    const block = getCustomerBlockById(req.params.blockId);
    if (!block) return res.status(404).json({ error: 'block_not_found' });

    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(block.customer_id);
    if (!customer || !customer.telegram_id) {
      return res.json({ ok: false, error: 'no_telegram_id' });
    }

    const text = formatBlockNotifyMessage(block.reason);

    const result = await sendViaUserbot({
      chatId: customer.telegram_id,
      text,
      auto: false,
    });

    res.json({ ok: result.ok, error: result.error || null });
  } catch (err) {
    console.error('[crm] block notify error:', err);
    res.status(500).json({ error: 'notify_failed' });
  }
});

// ----- Заморозка скидочной системы -------------------------------------------
//
// Отдельная от customer_blocks мягкая блокировка: клиенту запрещены
// применение бонусных штампов и промокодов, но накопленное не сгорает.
// Ставится до конца выбранного дня (23:59:59 по Минску).
crmRouter.post('/api/admin/crm/customers/:id/discount-block', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!customer) return res.status(404).json({ error: 'not_found' });

    const until = discountBlockUntilFromDate(req.body?.until ?? req.body?.date);
    if (!until) {
      return res.status(400).json({
        error: 'invalid_discount_block_date',
        message: 'Укажите корректную дату (ГГГГ-ММ-ДД)',
      });
    }
    const comment = String(req.body?.comment ?? '').trim().slice(0, 2000) || null;

    db.prepare(`
      UPDATE customers
      SET discount_blocked_until = ?, discount_block_comment = ?, updated_at = DATETIME('now')
      WHERE id = ?
    `).run(until, comment, id);

    // Уведомление клиенту: шаблон из settings с подстановками {date}/{comment}.
    // Best-effort: ошибка отправки не ломает блокировку.
    let notify = { ok: false, error: 'no_telegram_id' };
    if (customer.telegram_id) {
      const template = getDiscountBlockNotifyTemplate();
      const text = renderDiscountBlockMessage(template, { until, comment });
      if (text) {
        try {
          const result = await sendViaUserbot({
            chatId: customer.telegram_id,
            text,
            auto: false,
          });
          notify = { ok: result.ok, error: result.error || null };
        } catch (notifyError) {
          console.error('[crm] discount block notify error:', notifyError);
          notify = { ok: false, error: 'notify_failed' };
        }
      }
    }

    const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    res.json({
      ok: true,
      notify,
      discount_block: getDiscountBlockStatus(updated),
    });
  } catch (error) {
    console.error('[crm] discount block error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Снятие заморозки вручную: обнуляем оба поля, уведомление не отправляем.
crmRouter.delete('/api/admin/crm/customers/:id/discount-block', authMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    const customer = db.prepare('SELECT id FROM customers WHERE id = ?').get(id);
    if (!customer) return res.status(404).json({ error: 'not_found' });

    db.prepare(`
      UPDATE customers
      SET discount_blocked_until = NULL, discount_block_comment = NULL, updated_at = DATETIME('now')
      WHERE id = ?
    `).run(id);

    res.json({ ok: true, discount_block: { blocked: false, until: null, comment: null } });
  } catch (error) {
    console.error('[crm] discount unblock error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Шаблон уведомления о заморозке ({date} — дата окончания, {comment} — комментарий).
crmRouter.get('/api/admin/crm/discount-block-notify-template', authMiddleware, (_req, res) => {
  try {
    res.json({ template: getDiscountBlockNotifyTemplate() });
  } catch (error) {
    console.error('[crm] discount block template GET error:', error);
    res.status(500).json({ error: 'failed' });
  }
});

crmRouter.put('/api/admin/crm/discount-block-notify-template', authMiddleware, (req, res) => {
  try {
    const template = String(req.body?.template ?? '').trim();
    if (!template) {
      return res.status(400).json({ error: 'template_required' });
    }
    if (!template.includes('{date}')) {
      return res.status(400).json({
        error: 'template_date_required',
        message: 'Шаблон должен содержать переменную {date}',
      });
    }
    if (template.length > 4096) {
      return res.status(400).json({ error: 'template_too_long' });
    }
    db.prepare(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    ).run(DISCOUNT_BLOCK_NOTIFY_TEMPLATE_KEY, template);
    res.json({ template });
  } catch (error) {
    console.error('[crm] discount block template PUT error:', error);
    res.status(500).json({ error: 'failed' });
  }
});

// Проверка блокировки (публичный API — миниапка).
// Возвращает полный объект блока для рендера экрана с таймером/датой.
crmRouter.get('/api/customers/:telegramId/check-blocks', (req, res) => {
  try {
    const block = getActiveBlockForTelegramId(req.params.telegramId);
    if (!block) return res.json({ blocked: false });
    res.json({
      blocked: true,
      reason: block.reason || null,
      block_until: block.block_until || null,
      blocked_at: block.blocked_at,
    });
  } catch (error) {
    console.error('[crm] Check blocks error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// =========================
// MESSAGE TEMPLATES (Шаблоны сообщений)
// =========================

// Получить все шаблоны
crmRouter.get('/api/admin/crm/message-templates', authMiddleware, (req, res) => {
  try {
    const templates = db.prepare(`
      SELECT * FROM message_templates
      WHERE active = 1
      ORDER BY created_at DESC
    `).all();
    res.json(templates);
  } catch (error) {
    console.error('[crm] Get message templates error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Получить шаблон по ID
crmRouter.get('/api/admin/crm/message-templates/:id', authMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    const template = db.prepare('SELECT * FROM message_templates WHERE id = ?').get(id);
    
    if (!template) {
      return res.status(404).json({ error: 'not_found' });
    }
    
    res.json(template);
  } catch (error) {
    console.error('[crm] Get message template error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Создать шаблон
crmRouter.post('/api/admin/crm/message-templates', authMiddleware, (req, res) => {
  try {
    const { name, content, type = 'order_contact' } = req.body;
    
    if (!name || !content) {
      return res.status(400).json({ error: 'missing_fields' });
    }
    
    const id = generateId('tpl');
    db.prepare(`
      INSERT INTO message_templates (id, name, content, type, active)
      VALUES (?, ?, ?, ?, 1)
    `).run(id, name, content, type);
    
    const template = db.prepare('SELECT * FROM message_templates WHERE id = ?').get(id);
    res.json(template);
  } catch (error) {
    console.error('[crm] Create message template error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Обновить шаблон
crmRouter.patch('/api/admin/crm/message-templates/:id', authMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    const { name, content, type, active } = req.body;
    
    const current = db.prepare('SELECT * FROM message_templates WHERE id = ?').get(id);
    if (!current) {
      return res.status(404).json({ error: 'not_found' });
    }
    
    db.prepare(`
      UPDATE message_templates
      SET name = ?, content = ?, type = ?, active = ?, updated_at = DATETIME('now')
      WHERE id = ?
    `).run(
      name !== undefined ? name : current.name,
      content !== undefined ? content : current.content,
      type !== undefined ? type : current.type,
      active !== undefined ? (active ? 1 : 0) : current.active,
      id
    );
    
    const updated = db.prepare('SELECT * FROM message_templates WHERE id = ?').get(id);
    res.json(updated);
  } catch (error) {
    console.error('[crm] Update message template error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Удалить шаблон
crmRouter.delete('/api/admin/crm/message-templates/:id', authMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    db.prepare('DELETE FROM message_templates WHERE id = ?').run(id);
    res.json({ ok: true });
  } catch (error) {
    console.error('[crm] Delete message template error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// Сгенерировать сообщение по шаблону для заказа
crmRouter.post('/api/admin/crm/orders/:orderId/generate-message', authMiddleware, (req, res) => {
  try {
    const { orderId } = req.params;
    const { templateId } = req.body;
    
    const order = db.prepare(`
      SELECT 
        o.*,
        COALESCE(o.telegram_username, c.telegram_username) as telegram_username,
        c.telegram_id as telegram_id,
        COALESCE(o.phone, c.phone) as phone,
        c.first_name,
        c.last_name
      FROM orders o
      LEFT JOIN customers c ON c.id = o.customer_id
      WHERE o.id = ?
    `).get(orderId);
    
    if (!order) {
      return res.status(404).json({ error: 'order_not_found' });
    }
    
    const template = templateId
      ? db.prepare('SELECT * FROM message_templates WHERE id = ? AND active = 1').get(templateId)
      : db.prepare('SELECT * FROM message_templates WHERE type = ? AND active = 1 ORDER BY created_at DESC LIMIT 1').get('order_contact');
    
    if (!template) {
      return res.status(404).json({ error: 'template_not_found' });
    }
    
    // Получить позиции заказа
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
    const itemsText = items.map(item => `• ${item.product_title} × ${item.quantity} — ${item.total_price} BYN`).join('\n');
    
    // Заменить переменные в шаблоне
    let message = template.content;
    const pickupCell = getLatestPickupCellAssignment(orderId);
    message = message.replace(/\[order_number\]/g, pickupCell?.cell_number || '');
    message = message.replace(/\[items\]/g, itemsText || 'Нет позиций');
    message = message.replace(/\[total\]/g, order.final_amount || order.total_amount || 0);
    message = message.replace(/\[phone\]/g, order.phone || 'не указан');
    message = message.replace(/\[address\]/g, order.delivery_address || 'не указан');
    message = normalizeCustomerOrderTerminology(message);
    
    res.json({
      message,
      telegramUsername: order.telegram_username,
      telegramId: order.telegram_id ? String(order.telegram_id) : null,
      templateUsed: template.name
    });
  } catch (error) {
    console.error('[crm] Generate message error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

// =========================
// PRODUCT REVIEWS
// =========================

crmRouter.get('/api/admin/crm/product-reviews', authMiddleware, (req, res) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : null;
    let sql = `
      SELECT
        pr.*,
        c.telegram_id,
        c.telegram_username,
        c.first_name,
        c.last_name,
        g.name AS group_name,
        o.order_number,
        /* Обложка товара для карточки модерации: своя картинка, иначе
           обложка группы — так же, как в публичном списке отзывов. */
        (SELECT url FROM product_images
          WHERE productId = COALESCE(oi.base_product_id, oi.product_id)
          ORDER BY position LIMIT 1) AS product_image_url,
        CASE WHEN g.cover_image IS NOT NULL AND g.cover_image != ''
          THEN 1 ELSE 0 END AS has_group_cover
      FROM product_reviews pr
      LEFT JOIN customers c ON c.id = pr.customer_id
      LEFT JOIN category_groups g ON g.id = pr.group_id
      LEFT JOIN orders o ON o.id = pr.order_id
      LEFT JOIN order_items oi ON oi.id = pr.order_item_id
    `;
    const params = [];
    if (status) {
      sql += ' WHERE pr.status = ?';
      params.push(status);
    }
    sql += ' ORDER BY pr.created_at DESC LIMIT 200';
    const rows = db.prepare(sql).all(...params);

    // Картинку не тащим в JSON как base64: отдаём адрес обложки группы.
    const items = rows.map((row) => ({
      ...row,
      product_image_url:
        row.product_image_url
        || (Number(row.has_group_cover) === 1
          ? `/api/category-groups/${encodeURIComponent(row.group_id)}/cover`
          : null),
    }));

    res.json({ items });
  } catch (error) {
    console.error('[crm] List product reviews error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.get('/api/admin/crm/product-reviews/pending-count', authMiddleware, (_req, res) => {
  try {
    const row = db.prepare(`
      SELECT COUNT(*) AS count
      FROM product_reviews
      WHERE status = ?
    `).get(REVIEW_STATUSES.PENDING);
    res.json({ count: Number(row?.count || 0) });
  } catch (error) {
    console.error('[crm] Pending reviews count error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.post('/api/admin/crm/product-reviews/:id/approve', authMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    const approved = approveProductReview(id);

    if (!approved) {
      return res.status(404).json({ error: 'not_found' });
    }

    const { review, rewardProgress, justAwarded, cashback } = approved;
    if (justAwarded && review?.customer_id) {
      void notifyCustomerReviewMilestone({
        customerId: review.customer_id,
        rewardProgress,
        cashback,
      }).catch((err) => {
        console.warn('[crm] review milestone notification failed:', err?.message || err);
      });
    }

    res.json({
      ok: true,
      review,
      reward_awarded: justAwarded,
      reward_minor: justAwarded ? rewardProgress.reward_minor : 0,
    });
  } catch (error) {
    console.error('[crm] Approve review error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.post('/api/admin/crm/product-reviews/:id/reject', authMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    const now = new Date().toISOString();
    const result = db.prepare(`
      UPDATE product_reviews
      SET status = ?, updated_at = ?
      WHERE id = ? AND status = ?
    `).run(REVIEW_STATUSES.REJECTED, now, id, REVIEW_STATUSES.PENDING);

    if (!result.changes) {
      return res.status(404).json({ error: 'not_found' });
    }

    const review = db.prepare('SELECT * FROM product_reviews WHERE id = ?').get(id);
    res.json({ ok: true, review });
  } catch (error) {
    console.error('[crm] Reject review error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.post('/api/admin/crm/product-reviews/:id/reply', authMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    const reply = String(req.body?.reply || '').trim();
    if (!reply) {
      return res.status(400).json({ error: 'reply_required' });
    }

    const now = new Date().toISOString();
    const result = db.prepare(`
      UPDATE product_reviews
      SET manager_reply = ?, manager_replied_at = ?, updated_at = ?
      WHERE id = ?
    `).run(reply, now, now, id);

    if (!result.changes) {
      return res.status(404).json({ error: 'not_found' });
    }

    const review = db.prepare('SELECT * FROM product_reviews WHERE id = ?').get(id);
    res.json({
      ok: true,
      review,
      manager_display_name: getReviewSetting('manager_display_name', 'Manager Rezonsky'),
    });
  } catch (error) {
    console.error('[crm] Reply to review error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.get('/api/admin/crm/review-quick-tags', authMiddleware, (_req, res) => {
  try {
    const items = db.prepare(`
      SELECT * FROM review_quick_tags
      ORDER BY category_key ASC, star_rating ASC, sort_order ASC, label ASC
    `).all();
    res.json({ items });
  } catch (error) {
    console.error('[crm] List review quick tags error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.post('/api/admin/crm/review-quick-tags', authMiddleware, (req, res) => {
  try {
    const {
      category_key: categoryKey,
      star_rating: starRating,
      label,
      insert_text: insertText,
      sort_order: sortOrder,
      is_active: isActive,
    } = req.body || {};

    const normalizedLabel = String(label || '').trim();
    const normalizedInsertText = String(insertText || normalizedLabel).trim();

    if (!categoryKey || !normalizedLabel) {
      return res.status(400).json({ error: 'missing_fields' });
    }

    const rating = Number(starRating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'invalid_star_rating' });
    }

    const id = generateId('rqt');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO review_quick_tags (
        id, category_key, star_rating, label, insert_text, sort_order, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      String(categoryKey).trim(),
      rating,
      normalizedLabel,
      normalizedInsertText,
      Number(sortOrder || 0),
      isActive === false ? 0 : 1,
      now,
      now,
    );

    const item = db.prepare('SELECT * FROM review_quick_tags WHERE id = ?').get(id);
    res.json(item);
  } catch (error) {
    console.error('[crm] Create review quick tag error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.patch('/api/admin/crm/review-quick-tags/:id', authMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    const current = db.prepare('SELECT * FROM review_quick_tags WHERE id = ?').get(id);
    if (!current) {
      return res.status(404).json({ error: 'not_found' });
    }

    const {
      category_key: categoryKey,
      star_rating: starRating,
      label,
      insert_text: insertText,
      sort_order: sortOrder,
      is_active: isActive,
    } = req.body || {};

    const rating = starRating !== undefined ? Number(starRating) : current.star_rating;
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'invalid_star_rating' });
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE review_quick_tags
      SET category_key = ?, star_rating = ?, label = ?, insert_text = ?,
          sort_order = ?, is_active = ?, updated_at = ?
      WHERE id = ?
    `).run(
      categoryKey !== undefined ? String(categoryKey).trim() : current.category_key,
      rating,
      label !== undefined ? String(label).trim() : current.label,
      insertText !== undefined ? String(insertText).trim() : current.insert_text,
      sortOrder !== undefined ? Number(sortOrder) : current.sort_order,
      isActive !== undefined ? (isActive ? 1 : 0) : current.is_active,
      now,
      id,
    );

    const item = db.prepare('SELECT * FROM review_quick_tags WHERE id = ?').get(id);
    res.json(item);
  } catch (error) {
    console.error('[crm] Update review quick tag error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.delete('/api/admin/crm/review-quick-tags/:id', authMiddleware, (req, res) => {
  try {
    const { id } = req.params;
    db.prepare('DELETE FROM review_quick_tags WHERE id = ?').run(id);
    res.json({ ok: true });
  } catch (error) {
    console.error('[crm] Delete review quick tag error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.get('/api/admin/crm/review-settings', authMiddleware, (_req, res) => {
  try {
    res.json(getReviewSettingsResponse());
  } catch (error) {
    console.error('[crm] Get review settings error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.patch('/api/admin/crm/review-settings', authMiddleware, (req, res) => {
  try {
    const {
      cooldown_days: cooldownDays,
      lottery_hint_text: lotteryHintText,
      dev_test_mode: devTestMode,
      qa_active: qaActive,
      qa_usernames: qaUsernames,
      manager_display_name: managerDisplayName,
      manager_avatar_url: managerAvatarUrl,
    } = req.body || {};

    if (cooldownDays !== undefined) {
      const parsed = Number(cooldownDays);
      if (!Number.isFinite(parsed) || parsed < 1) {
        return res.status(400).json({ error: 'invalid_cooldown_days' });
      }
      setReviewSetting('cooldown_days', String(Math.floor(parsed)));
    }
    if (lotteryHintText !== undefined) {
      setReviewSetting('lottery_hint_text', String(lotteryHintText));
    }
    if (devTestMode !== undefined) {
      setReviewSetting('dev_test_mode', devTestMode ? '1' : '0');
    }
    if (qaActive !== undefined) {
      setReviewSetting('qa_active', qaActive ? '1' : '0');
    }
    if (qaUsernames !== undefined) {
      setQaUsernames(qaUsernames);
    }
    if (managerDisplayName !== undefined) {
      setReviewSetting('manager_display_name', String(managerDisplayName).trim());
    }
    if (managerAvatarUrl !== undefined) {
      setReviewSetting('manager_avatar_url', String(managerAvatarUrl).trim());
    }

    res.json(getReviewSettingsResponse());
  } catch (error) {
    console.error('[crm] Update review settings error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.post('/api/admin/crm/review-qa/seed', authMiddleware, (req, res) => {
  try {
    const reset = req.body?.reset !== false;
    const result = runReviewQaSeed({ reset });
    res.json({
      ok: true,
      period_key: result.periodKey,
      rating_group_name: result.ratingGroup.group_name,
      fresh_order_number: result.freshOrder.orderNumber,
      suggested_whitelist_usernames: result.suggestedWhitelistUsernames,
    });
  } catch (error) {
    console.error('[crm] Review QA seed error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.post('/api/admin/crm/review-qa/disable', authMiddleware, (_req, res) => {
  try {
    disableReviewQaModes();
    res.json(getReviewSettingsResponse());
  } catch (error) {
    console.error('[crm] Review QA disable error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

/* Эндпоинты розыгрыша призов убраны: розыгрышей больше не будет,
   вместо них планируется кэшбэк (логику напишем позже). */

crmRouter.get('/api/admin/crm/cashback/settings', authMiddleware, (_req, res) => {
  res.json(getCashbackSettings());
});

crmRouter.put('/api/admin/crm/cashback/settings', authMiddleware, (req, res) => {
  try {
    const {
      min_redemption_byn,
      max_redemption_percent,
      wholesale_rate,
      stamp_conversion_byn,
      levels,
      order_tiers,
      level2_notify_enabled,
      level2_tier_prefix,
      level2_notify_message,
      manual_notify_enabled,
      manual_credit_notify_message,
      manual_debit_notify_message,
    } = req.body;
    if (min_redemption_byn != null && (!Number.isFinite(Number(min_redemption_byn)) || min_redemption_byn < 0)) {
      return res.status(400).json({ error: 'invalid_min_redemption' });
    }
    if (max_redemption_percent != null && (!Number.isFinite(Number(max_redemption_percent)) || max_redemption_percent < 0 || max_redemption_percent > 100)) {
      return res.status(400).json({ error: 'invalid_max_redemption_percent' });
    }
    if (wholesale_rate != null && (!Number.isFinite(Number(wholesale_rate)) || wholesale_rate < 0 || wholesale_rate > 50)) {
      return res.status(400).json({ error: 'invalid_wholesale_rate' });
    }
    if (stamp_conversion_byn != null && (!Number.isFinite(Number(stamp_conversion_byn)) || stamp_conversion_byn <= 0)) {
      return res.status(400).json({ error: 'invalid_stamp_conversion' });
    }
    if (levels != null) {
      if (!Array.isArray(levels) || levels.length !== 2) {
        return res.status(400).json({ error: 'invalid_levels' });
      }
      for (const l of levels) {
        if (![1, 2].includes(Number(l.level))) {
          return res.status(400).json({ error: 'invalid_levels' });
        }
        if (!Number.isFinite(Number(l.rate)) || Number(l.rate) < 0 || Number(l.rate) > 50) {
          return res.status(400).json({ error: 'invalid_level_rate' });
        }
        if (!Number.isFinite(Number(l.min_byn)) || Number(l.min_byn) < 0 || (Number(l.level) === 2 && Number(l.min_byn) <= 0)) {
          return res.status(400).json({ error: 'invalid_level_min' });
        }
      }
    }
    if (order_tiers != null) {
      if (!Array.isArray(order_tiers) || order_tiers.length === 0 || order_tiers.length > 10) {
        return res.status(400).json({ error: 'invalid_order_tiers' });
      }
      const seenThresholds = new Set();
      let hasZeroTier = false;
      for (const tier of order_tiers) {
        const minOrderByn = Number(tier?.min_order_byn);
        const rate = Number(tier?.rate);
        if (!Number.isFinite(minOrderByn) || minOrderByn < 0) {
          return res.status(400).json({ error: 'invalid_order_tier_min' });
        }
        if (!Number.isFinite(rate) || rate < 0 || rate > 50) {
          return res.status(400).json({ error: 'invalid_order_tier_rate' });
        }
        const minorKey = Math.round(minOrderByn * 100);
        if (seenThresholds.has(minorKey)) {
          return res.status(400).json({ error: 'duplicate_order_tier_min' });
        }
        seenThresholds.add(minorKey);
        if (minorKey === 0) hasZeroTier = true;
      }
      if (!hasZeroTier) {
        return res.status(400).json({ error: 'missing_base_order_tier' });
      }
    }
    const settings = setCashbackSettings({
      ...(min_redemption_byn != null ? { min_redemption_minor: Math.round(Number(min_redemption_byn) * 100) } : {}),
      ...(max_redemption_percent != null ? { max_redemption_percent: Number(max_redemption_percent) } : {}),
      ...(wholesale_rate != null ? { wholesale_rate: Number(wholesale_rate) } : {}),
      ...(stamp_conversion_byn != null ? { stamp_conversion_minor: Math.round(Number(stamp_conversion_byn) * 100) } : {}),
      ...(level2_notify_enabled != null ? { level2_notify_enabled: Boolean(level2_notify_enabled) } : {}),
      ...(level2_tier_prefix != null ? { level2_tier_prefix: String(level2_tier_prefix).slice(0, 200) } : {}),
      ...(level2_notify_message != null ? { level2_notify_message: String(level2_notify_message).slice(0, 4000) } : {}),
      ...(manual_notify_enabled != null ? { manual_notify_enabled: Boolean(manual_notify_enabled) } : {}),
      ...(manual_credit_notify_message != null ? { manual_credit_notify_message: String(manual_credit_notify_message).slice(0, 4000) } : {}),
      ...(manual_debit_notify_message != null ? { manual_debit_notify_message: String(manual_debit_notify_message).slice(0, 4000) } : {}),
      ...(levels != null ? { levels: levels.map((l) => ({ level: Number(l.level), min_byn: Number(l.level) === 1 ? 0 : Number(l.min_byn), rate: Number(l.rate) })) } : {}),
      ...(order_tiers != null ? { order_tiers: order_tiers.map((t) => ({ min_order_byn: Number(t.min_order_byn), rate: Number(t.rate) })) } : {}),
    });
    res.json(settings);
  } catch (e) {
    console.error('[crm] cashback settings PUT error:', e);
    res.status(500).json({ error: 'failed' });
  }
});


// ---------- Кэшбэк: ручные операции и перенос штампов ----------

crmRouter.get('/api/admin/crm/customers/:id/cashback', authMiddleware, (req, res) => {
  try {
    const customer = db.prepare("SELECT id FROM customers WHERE id = ?").get(req.params.id);
    if (!customer) return res.status(404).json({ error: 'customer_not_found' });
    const rawLimit = Number(req.query.limit ?? 50);
    const rawOffset = Number(req.query.offset ?? 0);
    if (!Number.isSafeInteger(rawLimit) || rawLimit < 1 || !Number.isSafeInteger(rawOffset) || rawOffset < 0) {
      return res.status(400).json({ error: 'invalid_pagination' });
    }
    const limit = Math.min(rawLimit, 100);
    const offset = rawOffset;
    let before = null;
    if (req.query.before !== undefined) {
      try {
        const encoded = req.query.before;
        if (typeof encoded !== 'string' || encoded.length > 1024 || !/^[A-Za-z0-9_-]+$/.test(encoded)) throw new Error('invalid cursor');
        before = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
        if (typeof before?.createdAt !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(before.createdAt) || typeof before.id !== 'string' || !before.id || before.id.length > 512) throw new Error('invalid cursor');
      } catch {
        return res.status(400).json({ error: 'invalid_cursor' });
      }
    }
    const total = Number(db.prepare('SELECT COUNT(*) AS n FROM cashback_ledger WHERE customer_id = ?').get(customer.id).n);
    const cursorClause = before ? 'AND (created_at < @createdAt OR (created_at = @createdAt AND id < @id))' : '';
    const params = before
      ? { customerId: customer.id, createdAt: before.createdAt, id: before.id, limit: limit + 1, offset: 0 }
      : { customerId: customer.id, limit: limit + 1, offset };
    const rows = db.prepare(
      `SELECT id, order_id, reason, delta_minor, balance_after_minor, note, created_at
       FROM cashback_ledger WHERE customer_id = @customerId ${cursorClause}
       ORDER BY created_at DESC, id DESC LIMIT @limit OFFSET @offset`
    ).all(params);
    const hasMore = rows.length > limit;
    const ledger = rows.slice(0, limit);
    const last = ledger.at(-1);
    const nextCursor = hasMore && last ? Buffer.from(JSON.stringify({ createdAt: last.created_at, id: last.id })).toString('base64url') : null;
    return res.json({ summary: getCustomerCashbackSummary(customer.id), ledger, total, limit, offset: before ? 0 : offset, hasMore, nextCursor });
  } catch (error) {
    console.error('[crm] cashback GET error:', error);
    res.status(500).json({ error: 'failed' });
  }
});

crmRouter.post('/api/admin/crm/customers/:id/cashback/adjust', authMiddleware, (req, res) => {
  try {
    const customer = db.prepare("SELECT id FROM customers WHERE id = ?").get(req.params.id);
    if (!customer) return res.status(404).json({ error: 'customer_not_found' });
    const rawAmount = req.body?.amount_byn;
    const amountByn = typeof rawAmount === 'number' || (typeof rawAmount === 'string' && rawAmount.trim()) ? Number(rawAmount) : NaN;
    const deltaMinor = Math.round(amountByn * 100);
    if (!Number.isFinite(amountByn) || !Number.isSafeInteger(deltaMinor) || deltaMinor === 0 || Math.abs(amountByn * 100 - deltaMinor) > 1e-6) {
      return res.status(400).json({ error: 'invalid_amount', message: 'Укажите ненулевую сумму с точностью до копейки' });
    }
    const requestId = req.body?.request_id ?? randomUUID();
    if (typeof requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) {
      return res.status(400).json({ error: 'invalid_request_id' });
    }
    const note = String(req.body?.note || '').slice(0, 200);
    const result = adjustCashbackManual({ customerId: customer.id, deltaMinor, note, actor: req.user?.u || 'crm.manual', requestId });
    if (result.error === 'insufficient_balance') return res.status(400).json({ error: result.error, message: 'Недостаточно кэшбэка на балансе' });
    if (result.error === 'invalid_amount') return res.status(400).json({ error: result.error, message: 'Недопустимая сумма' });
    if (result.error === 'request_id_conflict') return res.status(409).json({ error: result.error, message: 'Идентификатор операции уже использован' });
    const summary = getCustomerCashbackSummary(customer.id);
    if (!result.duplicate) {
      notifyCustomerManualCashbackAdjust({
        customerId: customer.id,
        deltaMinor,
        balanceAfterMinor: summary.balanceMinor,
        note,
      }).catch((err) => {
        console.error('[cashback] manual adjust notify failed:', err);
      });
    }
    return res.json({ summary });
  } catch (error) {
    console.error('[crm] cashback adjust error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.put('/api/admin/crm/customers/:id/cashback/level', authMiddleware, (req, res) => {
  try {
    const customer = db.prepare("SELECT id FROM customers WHERE id = ?").get(req.params.id);
    if (!customer) return res.status(404).json({ error: 'customer_not_found' });
    const raw = req.body?.level;
    if (!['auto', 1, 2, '1', '2'].includes(raw)) {
      return res.status(400).json({ error: 'invalid_level', message: 'Уровень 1–2 или auto' });
    }
    const level = raw === 'auto' ? null : Number(raw);
    db.prepare(
      `INSERT INTO cashback_balances (customer_id, manual_level_override) VALUES (?, ?)
       ON CONFLICT(customer_id) DO UPDATE SET manual_level_override = excluded.manual_level_override, updated_at = DATETIME('now')`
    ).run(customer.id, level);
    return res.json({ summary: getCustomerCashbackSummary(customer.id) });
  } catch (error) {
    console.error('[crm] cashback level error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.post('/api/admin/crm/customers/:id/cashback/migrate-stamps', authMiddleware, (req, res) => {
  try {
    const customer = db.prepare('SELECT id FROM customers WHERE id = ? AND deleted_at IS NULL').get(String(req.params.id || ''));
    if (!customer) return res.status(404).json({ error: 'customer_not_found' });
    const rateByn = req.body?.rate_byn == null ? 1 : Number(req.body.rate_byn);
    const result = migrateCustomerStampsToCashback({
      customerId: customer.id,
      rateByn,
      actor: req.adminUser?.username || 'crm.customer-hub',
    });
    if (!result.ok) {
      const status = result.error === 'invalid_rate' ? 400 : 409;
      return res.status(status).json(result);
    }
    return res.json({
      ok: true,
      stamps: result.stamps,
      amount_minor: result.amountMinor,
      rate_byn: result.rateByn,
      cashback: result.summary,
      loyalty_stamps: 0,
    });
  } catch (error) {
    console.error('[crm] customer stamps migration error:', error);
    return res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.post('/api/admin/crm/cashback/migrate-stamps', authMiddleware, (req, res) => {
  try {
    const result = migrateStampsToCashback({ actor: 'crm.migrate-stamps' });
    return res.json(result);
  } catch (error) {
    console.error('[crm] stamps migration error:', error);
    res.status(500).json({ error: 'failed', message: error.message });
  }
});

crmRouter.get('/api/admin/crm/cashback/migration-status', authMiddleware, (_req, res) => {
  const row = db.prepare("SELECT value FROM cashback_meta WHERE key = 'stamps_migrated_at'").get();
  return res.json({ migrated_at: row?.value || null, preview: previewStampsMigration() });
});
