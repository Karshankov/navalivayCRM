import { pickupBarcode } from "../utils/pickup-barcode.js";
import {
  getBadWeatherSettings,
  getPublicBadWeatherConfig,
  calculateBadWeatherDiscount,
} from "../utils/bad-weather-service.js";
import { BAD_WEATHER_FEATURE_ENABLED } from "../../shared/feature-flags.js";
import express from "express";
import rateLimit from "express-rate-limit";
import { db } from "../db.js";
import {
  isBetaEnv,
  resolveManagerUsername,
  resolveTelegramBotUsername,
  resolveTelegramMiniAppShortName,
} from "../utils/env-config.js";
import { getCatalogRevision } from "../utils/catalog-revision.js";
import { snapshotOrder, recordOrderAudit, verifiedRequestAuditActor } from "../utils/order-audit.js";
import { isInsecureTelegramFallbackEnabled } from "../telegram-miniapp-auth.js";
import { resolveMiniAppBlock, optionalMiniAppAccess, requireMiniAppAccess } from "../utils/miniapp-access.js";
import {
  attachWholesaleCustomerContext,
  getWholesaleTierById,
  getWholesaleUnitPriceForProduct,
  getWholesalePricedGroupIds,
  resolveEffectiveWholesaleMinQuantity,
  resolveWholesaleContextFromRequest,
  validateWholesaleMinimum,
} from "../wholesale-service.js";
import { activatePendingNotesForCustomer } from '../utils/customer-notes.js';
import { resolvePublicCustomerPhotoUrl } from "../utils/customer-photo.js";
import { hasCustomerPhotoOnDisk } from "../utils/customer-photo-disk.js";
import { applyTelegramHttpProxy } from "../utils/telegram-http-proxy.js";
import {
  cacheCustomerPhotoToDisk,
  fetchCustomerPhotoBytes,
  readCustomerPhotoFromDisk,
  refreshCustomerPhotoIfStale,
  shouldRefreshCustomerPhoto,
  warmCustomerPhotoFromInitData,
} from "../utils/customer-photo-refresh.js";
import {
  activatePendingBansForCustomer,
  getActiveBlockForTelegramId,
  getPendingBanForUsername,
  serializeBlock,
} from "../utils/customer-blocks.js";
import {
  listActiveAgreements,
  validateAcceptedAgreementIds,
  buildAcceptedSnapshot,
} from "../utils/agreements.js";
import {
  confirmVerificationOnAccess,
  getStatusTemplate,
  isCustomerVerified,
  renderTemplate,
} from "../utils/business-bot.js";
import { convertLegacyTelegramMarkup } from "../utils/telegram-message-format.js";
import { savePreparedInlineMessage } from "../utils/telegram-business-api.js";
import {
  autoNotifyOrderAcceptedAfterRecipientWarmup,
  autoNotifyOrderCancelledByCustomer,
} from "../utils/auto-notify.js";
import {
  getDiscountBlockStatus,
  getDiscountBlockStatusById,
} from "../utils/customer-discount-block.js";
import {
  assignLowestAvailablePickupCell,
  getActivePickupCellAssignment,
  releaseActivePickupCell,
  restartPickupCellAssignmentCycle,
} from "../utils/pickup-cells.js";
import {
  activatePendingInviteBanForCustomer,
  activatePendingStaffAccess,
  attachFirstOrderToReferral,
  authorizeCustomerWithoutReferral,
  getReferralAuthorizationStatus,
  inspectInviter,
  isReferralAuthorizationEnabled,
  markReferralAuthorized,
  recordReferralOutcome,
  REFERRAL_MAX_ATTEMPTS,
} from "../utils/referral-authorization.js";
import {
  attachReferralProgramTerms,
  createReferralInviteLink,
  getCustomerReferralOverview,
  getEffectiveReferralTermsForInviter,
  isReferralProgramActive,
  redeemReferralInviteLink,
} from "../utils/referral-program-service.js";
import { getBusinessPeriodRange } from "../utils/business-time.js";
import { queryTopSalesGroups } from "../utils/top-sales-groups.js";
import { getPublicMarksByGroupIds, getPublicMarkByCode } from "../utils/significance-marks.js";
import {
  applyDiscountToPrice,
  loadActiveDiscounts,
  pickDiscountFromMaps,
  resolveDiscountPrice,
} from "../utils/catalog-discounts.js";
import { STOREFRONT_FILTER_PROFILES } from "../utils/storefront-filters.js";
import { resolveCatalogUnitPrice } from "../utils/order-line-pricing.js";
import { resolveCoverImage, getCachedCoverUrl, getCachedProductThumbUrl } from "../services/image-thumbnail-service.js";
import { computeOrderCashbackBases, getRateForOrder, getCustomerCashbackSummary, validateRedemption, revertAccrualForOrder, revertRedemptionForOrder, redeemForOrder } from "../utils/cashback-service.js";
import { roundMoney } from "../utils/money.js";
import { ensureCustomerClientNumber } from "../utils/client-number.js";
import { getPublicLotCards, getPublicLotById, getPublicLots, buildValidatedLotOrderItems, invalidatePublicLotsCache } from "../utils/lots-service.js";
import { getEmergencyLockdownConfig, isEmergencyLockdownActive } from "../utils/emergency-lockdown.js";

// Ошибки списания кэшбэка — общие для создания и редактирования заказа.
const CASHBACK_ERROR_CODES = new Set([
  "invalid_amount",
  "not_whole_ruble",
  "cashback_frozen",
  "insufficient_balance",
  "redemption_cap_exceeded",
  "below_min_redemption",
]);

function cashbackErrorPayload(code, payload) {
  const messages = {
    invalid_amount: "Некорректная сумма списания кэшбэка.",
    not_whole_ruble: "Списать кэшбэк можно только целыми рублями.",
    cashback_frozen: "Кэшбэк заморожен — списание недоступно.",
    insufficient_balance: "На балансе недостаточно кэшбэка.",
    redemption_cap_exceeded: payload?.capByn != null
      ? `Кэшбэком можно оплатить не больше ${payload.capByn} BYN от этой суммы.`
      : "Списание превышает допустимый процент от суммы заказа.",
    below_min_redemption: payload?.minByn != null
      ? `Минимальная сумма списания — ${payload.minByn} BYN.`
      : "Сумма списания меньше минимальной.",
  };
  return { error: code, message: messages[code] || "Не удалось применить кэшбэк." };
}
import {
  getCardCustomerSnapshot,
  getCardGlobalSettings,
  getCardLimitSnapshot,
  normalizeTelegramUsername as normalizeCardTelegramUsername,
  checkCardOrder,
  reserveCheckedCardOrder,
  reverseCardOrder,
  resolveCardAccount,
  fromMinorUnits,
  toMinorUnits,
} from "../utils/card-payment-service.js";

function formatCardCooldownMinsk(isoValue) {
  if (!isoValue) return "";
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return String(isoValue);
  const timeFmt = new Intl.DateTimeFormat("ru-BY", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Minsk",
  });
  const dayKeyFmt = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Europe/Minsk",
  });
  const isToday = dayKeyFmt.format(date) === dayKeyFmt.format(new Date());
  if (isToday) return timeFmt.format(date);
  const dateFmt = new Intl.DateTimeFormat("ru-BY", {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Minsk",
  });
  return `${dateFmt.format(date)}, ${timeFmt.format(date)}`;
}
import {
  createProductReview,
  findCustomerByTelegram,
  findOwnedOrders,
  getPublicGroupReviews,
  getPublicReviewsFeed,
  getReviewErrorMessage,
  getReviewPromptForCustomer,
  getReviewRewardProgress,
  notifyCustomerReviewMilestone,
  shouldDevBypassForCustomer,
  listQuickTags,
  resolvePurchasedVariantName,
  serializeOrderDetail,
  serializeOrderHistoryCard,
  updateCustomerReviewPreferences,
} from "../utils/product-reviews.js";

export const publicRouter = express.Router();

const topSalesCache = new Map();
const TOP_SALES_CACHE_TTL_MS = 10 * 60 * 1000;

function getTopSalesCacheKey(categoryId, limit) {
  return `${String(categoryId || "all")}:${Number(limit)}`;
}

function readTopSalesCache(key) {
  const entry = topSalesCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    topSalesCache.delete(key);
    return null;
  }
  return entry.data;
}

function writeTopSalesCache(key, data) {
  topSalesCache.set(key, {
    data,
    expiresAt: Date.now() + TOP_SALES_CACHE_TTL_MS,
  });
}

/** Розница: цена варианта из БД, если > 0; иначе цена строки товара / опт. Опт: всегда effectivePrice. */
function resolveVariantPublicPriceRub(variantRow, effectivePrice, isWholesaleTier) {
  if (isWholesaleTier) {
    return effectivePrice;
  }
  const raw = variantRow?.priceRub;
  const n = raw != null && raw !== "" ? Number(raw) : NaN;
  if (Number.isFinite(n) && n > 0) {
    return n;
  }
  return effectivePrice;
}

const MAX_SQL_VARS = 900;
const TELEGRAM_BOT_TOKEN = process.env.BOT_TOKEN || "";
const allowInsecureTelegramFallback = isInsecureTelegramFallbackEnabled();
const publicMiniAppReadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
});
const publicMiniAppMutationLimiter = rateLimit({
  windowMs: 60 * 1000,
  // Один большой дымовой тест проверяет много независимых пользователей с
  // одного loopback-IP. Остальные тесты и production сохраняют лимит 40.
  max: process.env.NODE_ENV === "test"
    ? Number(process.env.TEST_PUBLIC_MINIAPP_MUTATION_RATE_LIMIT_MAX || 40)
    : 40,
  standardHeaders: true,
  legacyHeaders: false,
});

function generateId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getNextNumber(table, field) {
  const row = db.prepare(`SELECT MAX(${field}) as maxNum FROM ${table}`).get();
  return (row?.maxNum || 0) + 1;
}

async function fetchTelegramChat(telegramId) {
  if (!TELEGRAM_BOT_TOKEN || !telegramId) {
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  timeout.unref?.();
  let response;
  let payload;
  try {
    response = await fetch(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getChat?chat_id=${encodeURIComponent(String(telegramId))}`,
      { ...applyTelegramHttpProxy(), signal: controller.signal },
    );
    payload = await response.json();
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok || !payload?.ok) {
    const description = payload?.description || `HTTP ${response.status}`;
    throw new Error(description);
  }

  return payload.result || null;
}


function normalizeTelegramUsername(value) {
  return typeof value === "string" ? value.trim().replace(/^@+/, "") : "";
}

const TELEGRAM_USERNAME_CACHE_TTL_MS = 5 * 60 * 1000;
const telegramUsernameStatusCache = new Map();

export function invalidateTelegramUsernameCache(telegramId) {
  const key = String(telegramId || "").trim();
  if (key) {
    telegramUsernameStatusCache.delete(key);
  } else {
    telegramUsernameStatusCache.clear();
  }
}

async function resolveTelegramUsernameStatus(
  telegramId,
  { allowCache = false, expectedUsername = null } = {},
) {
  const cacheKey = String(telegramId || "").trim();
  if (allowCache && cacheKey) {
    const cached = telegramUsernameStatusCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      const hasExpected = expectedUsername !== null && expectedUsername !== undefined;
      const expectedNormalized = hasExpected
        ? normalizeTelegramUsername(expectedUsername).toLowerCase()
        : null;
      const cachedNormalized = normalizeTelegramUsername(cached.value?.username).toLowerCase();
      if (!hasExpected || (expectedNormalized !== "" && expectedNormalized === cachedNormalized)) {
        return cached.value;
      }
      // Signed initData reports a removed or changed username: invalidate stale cache.
      telegramUsernameStatusCache.delete(cacheKey);
    } else if (cached) {
      telegramUsernameStatusCache.delete(cacheKey);
    }
  }

  const dbCustomer = db
    .prepare("SELECT telegram_username, first_name, last_name FROM customers WHERE telegram_id = ?")
    .get(telegramId);

  const storedUsername = normalizeTelegramUsername(dbCustomer?.telegram_username);

  // Локально живого Telegram нет, и без этой ветки витрину в браузере не
  // открыть вовсе: замок требует свежий username, а взять его неоткуда.
  // Верим тому, что уже лежит в базе. Флаг требует одновременно
  // NODE_ENV=development и ALLOW_INSECURE_TELEGRAM_AUTH=1, поэтому на проде
  // ветка недостижима.
  if (allowInsecureTelegramFallback && storedUsername) {
    return {
      ok: true,
      status: "confirmed",
      hasUsername: true,
      username: storedUsername,
      source: "dev-stored",
      canRetryLive: false,
      message: "Username взят из базы: локальная разработка без Telegram",
    };
  }

  if (!TELEGRAM_BOT_TOKEN) {
    return {
      ok: true,
      status: "retry",
      hasUsername: false,
      username: null,
      source: "unavailable",
      canRetryLive: false,
      storedUsername,
      message: "Проверка username временно недоступна. Закройте и откройте магазин заново.",
    };
  }

  try {
    const chat = await fetchTelegramChat(telegramId);
    if (!chat || String(chat.id) !== String(telegramId)) throw new Error("Telegram chat identity mismatch");
    const username = normalizeTelegramUsername(chat.username);
    const firstName = typeof chat?.first_name === "string" && chat.first_name.trim() !== ""
      ? chat.first_name.trim()
      : dbCustomer?.first_name || null;
    const lastName = typeof chat?.last_name === "string" && chat.last_name.trim() !== ""
      ? chat.last_name.trim()
      : dbCustomer?.last_name || null;

    if (dbCustomer) {
      db.prepare(`
        UPDATE customers
        SET telegram_username = ?,
            first_name = COALESCE(?, first_name),
            last_name = COALESCE(?, last_name),
            last_visit_at = DATETIME('now'),
            updated_at = DATETIME('now')
        WHERE telegram_id = ?
      `).run(username || null, firstName, lastName, telegramId);
    }

    const status = username ? "confirmed" : "missing";
    const message = username
      ? "Username подтвержден"
      : "Telegram пока не передал ваш username. Если вы только что его установили, закройте магазин и откройте заново - это обновит данные.";

    const result = {
      ok: true,
      status,
      hasUsername: Boolean(username),
      username: username || null,
      source: "telegram",
      canRetryLive: true,
      message,
    };

    if (status === "confirmed" && cacheKey) {
      telegramUsernameStatusCache.set(cacheKey, {
        value: result,
        expiresAt: Date.now() + TELEGRAM_USERNAME_CACHE_TTL_MS,
      });
    }

    return result;
  } catch (telegramError) {
    const errorMsg = String(telegramError?.message || "");
    const hasExpected = expectedUsername !== null && expectedUsername !== undefined;
    const expectedNormalized = hasExpected ? normalizeTelegramUsername(expectedUsername) : "";

    // Если клиент открыл Mini App по прямой/реферальной ссылке без /start в боте,
    // Bot API getChat возвращает "chat not found". При этом initData уже
    // криптографически подписан Telegram (verified=true) — доверяем username из initData.
    if (hasExpected && expectedNormalized) {
      if (dbCustomer) {
        db.prepare(`
          UPDATE customers
          SET telegram_username = ?,
              last_visit_at = DATETIME('now'),
              updated_at = DATETIME('now')
          WHERE telegram_id = ?
        `).run(expectedNormalized, telegramId);
      }
      return {
        ok: true,
        status: "confirmed",
        hasUsername: true,
        username: expectedNormalized,
        source: "initData",
        canRetryLive: true,
        message: "Username подтвержден",
      };
    }

    if (hasExpected && !expectedNormalized && /chat not found|user not found|bot was blocked/i.test(errorMsg)) {
      return {
        ok: true,
        status: "missing",
        hasUsername: false,
        username: null,
        source: "initData",
        canRetryLive: true,
        message: "Telegram пока не передал ваш username. Установите @username в настройках Telegram, закройте магазин и откройте заново.",
      };
    }

    return {
      ok: true,
      status: "retry",
      hasUsername: false,
      username: null,
      source: "unavailable",
      canRetryLive: true,
      warning: "live_check_failed",
      storedUsername: normalizeTelegramUsername(dbCustomer?.telegram_username),
      message: "Telegram пока не передал обновлённый username. Подождите несколько секунд и попробуйте ещё раз.",
    };
  }
}

function chunkArray(arr, size = MAX_SQL_VARS) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

function pushToMap(map, key, value) {
  const list = map.get(key);
  if (list) {
    list.push(value);
  } else {
    map.set(key, [value]);
  }
}

function pushVariantImage(map, productId, variantId, url) {
  let byProduct = map.get(productId);
  if (!byProduct) {
    byProduct = new Map();
    map.set(productId, byProduct);
  }
  const list = byProduct.get(variantId);
  if (list) {
    list.push(url);
  } else {
    byProduct.set(variantId, [url]);
  }
}

function getMinDeliveryAmount() {
  const minDeliveryRow = db
    .prepare("SELECT value FROM settings WHERE key = ?")
    .get("min_delivery_amount");
  return parseFloat(minDeliveryRow?.value || "0") || 0;
}

function ensureMinDeliveryAmountSatisfied(totalAmount) {
  const minDeliveryAmount = getMinDeliveryAmount();
  if (minDeliveryAmount <= 0) {
    return null;
  }

  if (Number(totalAmount || 0) >= minDeliveryAmount) {
    return null;
  }

  return {
    error: "min_delivery_amount_not_met",
    message: `Минимальная сумма заказа для доставки: ${minDeliveryAmount} BYN. Сейчас в корзине: ${Number(totalAmount || 0).toFixed(2)} BYN`,
    min_amount: minDeliveryAmount,
    current_amount: Number(totalAmount || 0),
  };
}

function buildWholesaleErrorPayload(error) {
  return {
    error: error?.code || "invalid_wholesale_link",
    message: error?.message || "Оптовая ссылка недействительна",
  };
}

function resolveWholesaleContextOrSendError(req, res) {
  try {
    return resolveWholesaleContextFromRequest(req);
  } catch (error) {
    res.status(error?.statusCode || 400).json(buildWholesaleErrorPayload(error));
    return null;
  }
}

function buildStoredWholesaleContext(order, customerRef) {
  if (!order || Number(order.is_wholesale || 0) !== 1 || !order.wholesale_tier_id) {
    return null;
  }

  const tier = getWholesaleTierById(order.wholesale_tier_id);
  if (!tier) {
    return null;
  }

  const storedMinQuantity = order.wholesale_min_quantity === null || order.wholesale_min_quantity === undefined
    ? null
    : Number(order.wholesale_min_quantity);

  const storedMinAmount = Number(
    order.wholesale_min_amount ?? tier.minOrderAmount ?? 0,
  );

  // Старый (суммовой) заказ: снапшота минимума в позициях нет, есть снапшот
  // суммы — редактирование проверяется по сумме, как при создании заказа.
  const isLegacyOrder = storedMinQuantity === null && storedMinAmount > 0;

  const context = {
    isWholesale: true,
    tier: {
      ...tier,
      label: order.wholesale_tier_label || tier.label,
      minOrderAmount: storedMinAmount,
      minOrderQuantity: isLegacyOrder
        ? null
        : (storedMinQuantity ?? tier.minOrderQuantity),
    },
    code: tier.code,
    secret: "",
    minOrderAmount: storedMinAmount,
    minOrderQuantity: isLegacyOrder
      ? null
      : (storedMinQuantity ?? tier.minOrderQuantity),
    label: order.wholesale_tier_label || tier.label,
  };

  // Персональный override клиента сильнее снапшота минимума
  // (для старых суммовых заказов override в позициях не применяется).
  const { effectiveMinQuantity, override } = resolveEffectiveWholesaleMinQuantity(context, customerRef);
  context.effectiveMinQuantity = isLegacyOrder
    ? null
    : (override ?? storedMinQuantity ?? effectiveMinQuantity);
  context.minOverride = isLegacyOrder ? null : override;
  return context;
}

// В оптовом режиме прячет только товары линеек без цены для уровня.
// Прямые товары (groupId IS NULL) видны в опте по розничной цене.
function applyWholesaleTierFilter(whereClauses, whereParams, tierId, column = "p.groupId") {
  const normalizedTierId = typeof tierId === "string" ? tierId.trim() : "";
  if (!normalizedTierId) {
    whereClauses.push("1 = 0");
    return;
  }

  whereClauses.push(`(${column} IS NULL OR EXISTS (
    SELECT 1
    FROM category_group_wholesale_prices gwp
    WHERE gwp.group_id = ${column}
      AND gwp.tier_id = ?
      AND gwp.price_byn > 0
  ))`);
  whereParams.push(normalizedTierId);
}

async function resolveVerifiedOrderUsername(authIdentity, submittedUsername) {
  const normalizedSubmitted = normalizeTelegramUsername(submittedUsername);
  const verifiedFromAuth = normalizeTelegramUsername(authIdentity?.telegramUsername);

  if (verifiedFromAuth) {
    return verifiedFromAuth;
  }

  const telegramId = authIdentity?.telegramId ? String(authIdentity.telegramId).trim() : "";
  if (telegramId) {
    const usernameStatus = await resolveTelegramUsernameStatus(telegramId);

    if (usernameStatus.status === "confirmed" && usernameStatus.username) {
      return normalizeTelegramUsername(usernameStatus.username);
    }

    if (usernameStatus.status === "missing") {
      const error = new Error(
        usernameStatus.message || "Для оформления заказа нужен Telegram username",
      );
      error.code = "telegram_username_required";
      throw error;
    }

    if (normalizedSubmitted && allowInsecureTelegramFallback) {
      return normalizedSubmitted;
    }

    const error = new Error(
      "Не удалось проверить username. Закройте магазин и откройте заново.",
    );
    error.code = "telegram_username_not_verified";
    throw error;
  }

  return normalizedSubmitted;
}

const ACTIVE_CUSTOMER_ORDER_STATUSES = new Set(["new", "in_progress"]);

function recordOrderStatusChange(orderId, previousStatus, newStatus, note) {
  if (!orderId || previousStatus === newStatus) {
    return;
  }

  try {
    db.prepare(
      `
      INSERT INTO order_status_history (id, order_id, previous_status, new_status, note)
      VALUES (?, ?, ?, ?, ?)
    `,
    ).run(
      generateId("osh"),
      orderId,
      previousStatus || null,
      newStatus,
      note || null,
    );
  } catch (error) {
    console.warn("[public] Failed to record status history:", error.message);
  }
}

function findOwnedActiveOrder({ orderId = null, telegramId = "", telegramUsername = "" } = {}) {
  const normalizedUsername = normalizeTelegramUsername(telegramUsername).toLowerCase();

  if (!telegramId && !normalizedUsername) {
    return null;
  }

  const params = [];
  let sql = `
    SELECT
      o.*,
      c.telegram_id AS customer_telegram_id,
      c.first_name AS customer_first_name,
      c.last_name AS customer_last_name,
      c.client_number AS customer_client_number,
      COALESCE(o.telegram_username, c.telegram_username) AS resolved_telegram_username
    FROM orders o
    LEFT JOIN customers c ON c.id = o.customer_id
    WHERE COALESCE(o.archived, 0) = 0
      AND o.status IN ('new', 'in_progress')
  `;

  if (orderId) {
    sql += " AND o.id = ?";
    params.push(orderId);
  }

  sql += " ORDER BY o.updated_at DESC, o.created_at DESC";

  const candidates = db.prepare(sql).all(...params);

  return (
    candidates.find((candidate) => {
      if (
        telegramId &&
        candidate.customer_telegram_id &&
        String(candidate.customer_telegram_id) === String(telegramId)
      ) {
        return true;
      }

      // A username can be reassigned; only legacy records without an ID may use it.
      if (!normalizedUsername || candidate.customer_telegram_id) {
        return false;
      }

      const candidateUsername = normalizeTelegramUsername(
        candidate.resolved_telegram_username,
      ).toLowerCase();
      return Boolean(candidateUsername) && candidateUsername === normalizedUsername;
    }) || null
  );
}

function restoreStockForOrderItems(orderItems) {
  for (const item of orderItems) {
    if (item.variant_id) {
      db.prepare(
        "UPDATE product_variants SET stock = stock + ? WHERE id = ?",
      ).run(item.quantity, item.variant_id);
    } else if (item.product_id) {
      db.prepare(
        "UPDATE products SET stock = stock + ? WHERE id = ?",
      ).run(item.quantity, item.product_id);
    }
  }
}

function deductStockForOrderItems(orderItems) {
  for (const item of orderItems) {
    const qty = Number(item.quantity || 0);
    if (!Number.isInteger(qty) || qty <= 0) continue;
    let res;
    if (item.variant_id) {
      res = db.prepare(
        "UPDATE product_variants SET stock = stock - ? WHERE id = ? AND stock >= ?",
      ).run(qty, item.variant_id, qty);
    } else if (item.product_id) {
      res = db.prepare(
        "UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?",
      ).run(qty, item.product_id, qty);
    } else {
      continue;
    }
    if (!res || res.changes !== 1) {
      const err = new Error(`Недостаточно товара на складе: ${describeOrderItem(item)}`);
      err.status = 400;
      err.code = "insufficient_stock";
      throw err;
    }
  }
}

function describeOrderItem(item) {
  const lineName = item.group_name || item.groupName || null;
  const baseTitle =
    item.base_product_title ||
    item.product_title ||
    item.title ||
    item.product_id ||
    "товар";
  const titledItem = item.variant_name ? `${baseTitle} (${item.variant_name})` : baseTitle;
  return lineName ? `${lineName} - ${titledItem}` : titledItem;
}

function buildManagerActionNote({
  previousItems,
  nextItems,
}) {
  const previousMap = new Map();
  const nextMap = new Map();

  previousItems.forEach((item) => {
    previousMap.set(`${item.product_id || ""}::${item.variant_id || ""}`, item);
  });
  nextItems.forEach((item) => {
    nextMap.set(`${item.product_id || ""}::${item.variant_id || ""}`, item);
  });

  const parts = [];

  for (const [key, nextItem] of nextMap.entries()) {
    const previousItem = previousMap.get(key);
    if (!previousItem) {
      parts.push(`добавлено: ${describeOrderItem(nextItem)} x${nextItem.quantity}`);
      continue;
    }

    if (Number(previousItem.quantity) !== Number(nextItem.quantity)) {
      parts.push(
        `количество: ${describeOrderItem(nextItem)} ${previousItem.quantity}→${nextItem.quantity}`,
      );
    }
  }

  for (const [key, previousItem] of previousMap.entries()) {
    if (!nextMap.has(key)) {
      parts.push(`убрано: ${describeOrderItem(previousItem)} x${previousItem.quantity}`);
    }
  }

  return parts.slice(0, 4).join("; ") || "Клиент обновил заказ";
}

function loadCustomerOrderItems(orderId) {
  const items = db
    .prepare(
      `
      SELECT
        oi.*,
        p.categoryId AS category_id,
        p.groupId AS group_id,
        p.description AS product_description,
        p.excluded_from_wholesale_min AS excluded_from_wholesale_min,
        g.cover_image AS group_cover_image,
        c.cover_image AS category_cover_image,
        l.image_url AS lot_image_url,
        l.kicker AS lot_kicker,
        l.pricing_mode AS lot_pricing_mode,
        ls.short_label AS lot_step_short_label,
        ls.title AS lot_step_title,
        ls.step_pricing_mode AS lot_step_pricing_mode
      FROM order_items oi
      LEFT JOIN products p ON p.id = oi.product_id
      LEFT JOIN category_groups g ON g.id = p.groupId
      LEFT JOIN categories c ON c.id = p.categoryId
      LEFT JOIN lots l ON l.id = oi.lot_id
      LEFT JOIN lot_steps ls ON ls.id = oi.lot_step_id
      WHERE oi.order_id = ?
      ORDER BY oi.rowid ASC
    `,
    )
    .all(orderId);

  const baseImageStmt = db.prepare(
    "SELECT url FROM product_images WHERE productId = ? AND variant_id IS NULL ORDER BY position ASC",
  );
  const variantImageStmt = db.prepare(
    "SELECT url FROM product_images WHERE productId = ? AND variant_id = ? ORDER BY position ASC",
  );

  return items.map((item) => {
    const variantImages =
      item.product_id && item.variant_id
        ? variantImageStmt
            .all(item.product_id, item.variant_id)
            .map((row) => row.url)
        : [];
    const baseImages = item.product_id
      ? baseImageStmt.all(item.product_id).map((row) => row.url)
      : [];

    const image =
      variantImages[0] ||
      baseImages[0] ||
      item.group_cover_image ||
      item.category_cover_image ||
      null;

    return {
      id: item.id,
      product_id: item.product_id,
      product_title: item.product_title,
      product_description: item.product_description || null,
      group_name: item.group_name || null,
      base_product_id: item.base_product_id || null,
      base_product_title: item.base_product_title || item.product_title,
      variant_id: item.variant_id || null,
      variant_name: item.variant_name || null,
      quantity: Number(item.quantity || 0),
      price_per_unit: Number(item.price_per_unit || 0),
      discount_amount: Number(item.discount_amount || 0),
      manual_discount_amount: Number(item.manual_discount_amount || 0),
      loyalty_discount_amount: Number(item.loyalty_discount_amount || 0),
      loyalty_units_applied: Number(item.loyalty_units_applied || 0),
      total_price: Number(item.total_price || 0),
      total_cost: Number(item.total_cost || 0),
      lot_id: item.lot_id || null,
      lot_instance_id: item.lot_instance_id || null,
      lot_title: item.lot_title || null,
      lot_step_id: item.lot_step_id || null,
      lot_step_label: item.lot_step_short_label || item.lot_step_title || null,
      lot_image: item.lot_image_url
        ? (String(item.lot_image_url).startsWith("data:") && item.lot_id
          ? `/api/lots/${encodeURIComponent(item.lot_id)}/image`
          : item.lot_image_url)
        : null,
      lot_kicker: item.lot_kicker || null,
      lot_is_gift: item.lot_pricing_mode === "dynamic" && item.lot_step_pricing_mode === "gift",
      lot_cashback_accrual: item.lot_cashback_accrual ?? null,
      lot_cashback_redemption: item.lot_cashback_redemption ?? null,
      lot_cashback_level_progress: item.lot_cashback_level_progress ?? null,
      image,
      cart_item: {
        productId: item.product_id,
        title: item.product_title,
        productTitle: item.base_product_title || item.product_title,
        groupName: item.group_name || null,
        priceRub: Number(item.price_per_unit || 0),
        quantity: Number(item.quantity || 0),
        image,
        variantId: item.variant_id || null,
        variantName: item.variant_name || null,
        groupId: item.group_id || null,
        categoryId: item.category_id || null,
        excludedFromWholesaleMin: !item.group_id
          || Number(item.excluded_from_wholesale_min || 0) === 1,
      },
    };
  });
}

function serializeCustomerOrder(order) {
  const items = loadCustomerOrderItems(order.id);
  const summary = order.customer_id ? getCustomerCashbackSummary(order.customer_id) : null;
  const cashbackBases = computeOrderCashbackBases(order.id, Number(order.final_amount ?? 0));
  const eligibleDueMinor = Math.round(Number(cashbackBases.eligibleAccrualByn ?? 0) * 100);
  const rate = !summary || summary.frozen || eligibleDueMinor <= 0 ? 0 : getRateForOrder({
    level: summary.level,
    orderAmountMinor: eligibleDueMinor,
    wholesale: Boolean(order.is_wholesale),
  });
  const isActive = ACTIVE_CUSTOMER_ORDER_STATUSES.has(order.status);
  const pickupCell = getActivePickupCellAssignment(order.id);
  const wholesaleTier = order.wholesale_tier_id
    ? getWholesaleTierById(order.wholesale_tier_id)
    : null;

  return {
    found: true,
    id: order.id,
    order_number: isActive ? pickupCell?.cell_number ?? null : order.order_number,
    status: order.status,
    stock_deducted: Number(order.stock_deducted || 0),
    audit_revision: Number(order.audit_revision || 0),
    pickup_cell_number: isActive ? pickupCell?.cell_number ?? null : null,
    delivery_type: order.delivery_type,
    delivery_address: order.delivery_address || null,
    phone: order.phone || null,
    notes: order.notes || null,
    total_amount: Number(order.total_amount || 0),
    discount_amount: Number(order.discount_amount || 0),
    bad_weather_discount_amount: Number(order.bad_weather_discount_amount || 0),
    cashback_redeemed_minor: Number(order.cashback_redeemed_minor || 0),
    final_amount: Number(order.final_amount || 0),
    additional_cost: Number(order.additional_cost || 0),
    manual_order_discount_amount: Number(order.discount_amount || 0),
    manual_order_discount_percent: Number(order.discount_percent || 0),
    payment_type: order.payment_type || null,
    card_amount_minor: Number(order.card_amount_minor || 0),
    cash_due_minor: Number(order.cash_due_minor || 0),
    is_wholesale: Number(order.is_wholesale || 0),
    wholesale_tier_id: order.wholesale_tier_id || null,
    wholesale_code: wholesaleTier?.code || null,
    wholesale_secret: wholesaleTier?.secretKey || null,
    wholesale_tier_label: order.wholesale_tier_label || null,
    wholesale_min_amount: order.wholesale_min_amount === null || order.wholesale_min_amount === undefined
      ? null
      : Number(order.wholesale_min_amount),
    wholesale_min_quantity: order.wholesale_min_quantity === null || order.wholesale_min_quantity === undefined
      ? null
      : Number(order.wholesale_min_quantity),
    telegram_username: normalizeTelegramUsername(
      order.resolved_telegram_username || order.telegram_username,
    ) || null,
    client_number: order.customer_client_number || null,
    pickup_barcode: order.delivery_type === "delivery" ? null : pickupBarcode(db, order.customer_id),
    no_cashback_accrual: Number(order.no_cashback_accrual || 0) === 1,
    all_items_non_accruable: Boolean(cashbackBases.allItemsNonAccruable),
    expected_cashback_minor: Number(order.no_cashback_accrual || 0) === 1 || cashbackBases.allItemsNonAccruable
      ? 0
      : Math.max(0, Math.floor(eligibleDueMinor * rate / 100)),
    created_at: order.created_at,
    updated_at: order.updated_at,
    needs_manager_action: Number(order.needs_manager_action || 0),
    manager_action_type: order.manager_action_type || null,
    manager_action_note: order.manager_action_note || null,
    can_edit: isActive,
    can_cancel: isActive,
    items,
  };
}

publicRouter.get(
  "/api/wholesale/context",
  optionalMiniAppAccess,
  (req, res) => {
    const wholesaleContext = resolveWholesaleContextOrSendError(req, res);
    if (!wholesaleContext) {
      if (res.headersSent) {
        return;
      }
      return res.status(400).json({
        error: "wholesale_required",
        message: "Не указана оптовая ссылка",
      });
    }

    // Персональный минимум (если клиент авторизован в Mini App).
    attachWholesaleCustomerContext(wholesaleContext, req.telegramAuth);

    return res.json({
      ok: true,
      is_wholesale: true,
      wholesale_code: wholesaleContext.tier.code,
      wholesale_label: wholesaleContext.tier.label,
      wholesale_min_amount: Number(wholesaleContext.tier.minOrderAmount || 0),
      wholesale_min_quantity: Number(wholesaleContext.tier.minOrderQuantity || 0),
      wholesale_effective_min_quantity: Number(
        wholesaleContext.effectiveMinQuantity ?? wholesaleContext.tier.minOrderQuantity ?? 0,
      ),
      wholesale_min_override: wholesaleContext.minOverride ?? null,
      restrictions: {
        hide_banners: true,
        replace_bottom_tab_bar: true,
      },
    });
  },
);

// ===== Восстановлено после revert избранного: общие хелперы заказов =====
// (случайно удалённые вместе с favorites-блоком; нужны заказам,
// промокодам и заморозке скидочной системы)

function discountBlockedError(status) {
  return {
    error: "discount_blocked",
    message: "Кэшбэк временно заморожен: списание и промокоды недоступны",
    block: {
      blocked: true,
      until: status.until,
    },
  };
}

function upsertPublicCustomer({
  telegramId,
  telegramUsername,
  firstName,
  lastName,
  phone,
}) {
  if (!telegramId) {
    return null;
  }

  const existing = db
    .prepare("SELECT * FROM customers WHERE telegram_id = ?")
    .get(telegramId);

  if (existing) {
    db.prepare(
      `
      UPDATE customers
      SET telegram_username = ?,
          first_name = ?,
          last_name = ?,
          phone = COALESCE(?, phone),
          last_visit_at = DATETIME('now'),
          updated_at = DATETIME('now')
      WHERE id = ?
    `,
    ).run(
      telegramUsername || null,
      firstName || null,
      lastName || null,
      phone || null,
      existing.id,
    );

    // Активация превентивных банов: если @username клиента сменился и
    // именно по новому username админ повесил pending — переносим в активный блок.
    activatePendingBansForCustomer({
      id: existing.id,
      telegram_username: telegramUsername || existing.telegram_username,
    });
    activatePendingNotesForCustomer({
      id: existing.id,
      telegram_username: telegramUsername || existing.telegram_username,
    });
    activatePendingInviteBanForCustomer({
      id: existing.id,
      telegram_username: telegramUsername || existing.telegram_username,
    });
    return existing.id;
  }

  const customerId = generateId("cust");
  db.prepare(
    `
    INSERT INTO customers (
      id, telegram_id, telegram_username, first_name, last_name, phone,
      first_visit_at, last_visit_at, total_orders, total_spent
    ) VALUES (?, ?, ?, ?, ?, ?, DATETIME('now'), DATETIME('now'), 0, 0)
  `,
  ).run(
    customerId,
    telegramId,
    telegramUsername || null,
    firstName || null,
    lastName || null,
    phone || null,
  );

  // Постоянный номер клиента (для штрихкода). Выдаём сразу при создании,
  // чтобы клиент мог показать штрихкод в любой момент. Идемпотентно.
  ensureCustomerClientNumber(customerId, db);

  // Свежесозданный клиент: проверяем есть ли pending-бан по его @username
  // (превентивный бан, оформленный админом до первого визита). Если есть —
  // переносим в customer_blocks с реальным customer_id.
  activatePendingBansForCustomer({
    id: customerId,
    telegram_username: telegramUsername,
  });
  activatePendingNotesForCustomer({
    id: customerId,
    telegram_username: telegramUsername,
  });
  activatePendingInviteBanForCustomer({
    id: customerId,
    telegram_username: telegramUsername,
  });

  return customerId;
}

function validatePublicOrderPreflight({
  items,
  lots = [],
  customerId,
  wholesaleContext,
  deliveryType,
  discountBlocked = false,
}) {
  const orderBuild = buildPublicOrderItems({
    items,
    lots,
    customerId,
    wholesaleContext,
    discountBlocked,
  });

  const wholesaleMinError = validateWholesaleMinimum(
    orderBuild,
    wholesaleContext,
    { customerId: customerId || null },
  );
  if (wholesaleMinError) {
    const error = new Error(wholesaleMinError.message);
    error.code = wholesaleMinError.error;
    error.payload = wholesaleMinError;
    throw error;
  }

  return orderBuild;
}

function buildPublicOrderItems({
  items = [],
  lots = [],
  customerId = null,
  existingOrderId = null,
  wholesaleContext = null,
  discountBlocked = false,
  manualDiscounts = new Map(),
}) {
  let totalAmount = 0;
  let totalCost = 0;

  const seenItems = new Set();
  const preparedItems = items.map((item) => {
    const key = JSON.stringify([item?.product_id || null, item?.variant_id || null]);
    if (seenItems.has(key)) throw new Error("duplicate_order_item");
    seenItems.add(key);
    const product = db
      .prepare("SELECT * FROM products WHERE id = ?")
      .get(item.product_id);
    if (!product) {
      throw new Error(`Товар не найден: ${item.product_id}`);
    }

    const quantity = Number(item.quantity || 0);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new Error("invalid_item_quantity");
    }

    let stockToCheck = product.stock;
    let variantData = null;

    if (item.variant_id) {
      variantData = db
        .prepare("SELECT * FROM product_variants WHERE id = ?")
        .get(item.variant_id);
      if (!variantData) {
        throw new Error(`Вариант не найден: ${item.variant_id}`);
      }
      if (String(variantData.product_id) !== String(product.id)) throw new Error("variant_product_mismatch");
      stockToCheck = variantData.stock;
    } else if (product.has_variants) {
      throw new Error("variant_required");
    }

    if (stockToCheck !== null && Number(stockToCheck) < quantity) {
      const itemTitle = item.variant_name
        ? `${product.title} (${item.variant_name})`
        : product.title;
      throw new Error(`Недостаточно товара: ${itemTitle}`);
    }

    // Каталожная цена, какой она была бы без акции. Цену из тела запроса не
    // берём даже в крайнем случае: это данные покупателя, а не каталога.
    let basePricePerUnit = resolveCatalogUnitPrice(variantData?.price_rub, product.priceRub);
    if (basePricePerUnit <= 0) {
      const error = new Error(`Цена не найдена для товара: ${product.title}`);
      error.code = "catalog_price_unavailable";
      throw error;
    }

    let pricePerUnit = basePricePerUnit;
    // Прямые товары (без линейки) не считаются в минимум опта;
    // товары с флагом — тоже, их администратор помечает вручную.
    const excludedFromWholesaleMin =
      !product.groupId || Number(product.excluded_from_wholesale_min || 0) === 1;

    if (wholesaleContext?.tier) {
      if (product.groupId) {
        const wholesalePrice = getWholesaleUnitPriceForProduct(
          product,
          wholesaleContext.tier.id,
        );
        if (!Number.isFinite(Number(wholesalePrice)) || Number(wholesalePrice) <= 0) {
          const error = new Error(`Оптовая цена не найдена для товара: ${product.title}`);
          error.code = "wholesale_price_unavailable";
          throw error;
        }
        pricePerUnit = Number(wholesalePrice);
        // Оптовику скидки каталога не показывают, значит и снимать с них нечего.
        basePricePerUnit = pricePerUnit;
      } else {
        // Товар вне линейки: в опте продаётся по розничной цене, без скидок.
        pricePerUnit = basePricePerUnit;
      }
    } else {
      // Скидка каталога применяется только в рознице: у опта своя цена.
      // Базовую цену товара при этом не трогаем — она нужна для расчёта
      // отображения старой цены и статистики скидок.
      pricePerUnit = applyDiscountToPrice(
        pricePerUnit,
        resolveDiscountPrice({
          productId: product.id,
          variantId: variantData?.id || null,
          groupId: product.groupId || null,
        }),
      );
    }

    const costPerUnit = Number(product.cost_price || 0);
    const groupName = product.groupId
      ? db
          .prepare("SELECT name FROM category_groups WHERE id = ?")
          .get(product.groupId)?.name || null
      : null;

    totalAmount += Number(pricePerUnit) * quantity;
    totalCost += costPerUnit * quantity;

    return {
      id: item.id || generateId("oi"),
      product_id: item.product_id,
      variant_id: item.variant_id || null,
      product_title: item.variant_name
        ? `${product.title} - ${item.variant_name}`
        : product.title || "Без названия",
      group_name: groupName,
      base_product_title:
        item.product_title || product.title || "Без названия",
      base_product_id: item.product_id,
      variant_name: item.variant_name || null,
      quantity,
      price_per_unit: Number(pricePerUnit),
      base_price_per_unit: basePricePerUnit,
      catalog_discount_per_unit: roundMoney(basePricePerUnit - Number(pricePerUnit)),
      cost_per_unit: costPerUnit,
      manual_discount_amount: roundMoney(Number(manualDiscounts.get(key) || 0)),
      excludedFromWholesaleMin,
    };
  });

  if (wholesaleContext?.tier) {
    const finalizedItems = preparedItems.map((item) => ({
      id: item.id,
      product_id: item.product_id,
      variant_id: item.variant_id || null,
      product_title: item.product_title,
      group_name: item.group_name || null,
      base_product_title: item.base_product_title,
      base_product_id: item.base_product_id,
      variant_name: item.variant_name || null,
      quantity: Number(item.quantity || 0),
      price_per_unit: Number(item.price_per_unit || 0),
      base_price_per_unit: Number(item.base_price_per_unit || 0),
      catalog_discount_per_unit: Number(item.catalog_discount_per_unit || 0),
      cost_per_unit: Number(item.cost_per_unit || 0),
      manual_discount_amount: Number(item.manual_discount_amount || 0),
      loyalty_discount_amount: 0,
      loyalty_units_applied: 0,
      discount_amount: Number(item.manual_discount_amount || 0),
      total_price: roundMoney(Number(item.price_per_unit || 0) * Number(item.quantity || 0) - Number(item.manual_discount_amount || 0)),
      total_cost: Number(item.cost_per_unit || 0) * Number(item.quantity || 0),
      excludedFromWholesaleMin: Boolean(item.excludedFromWholesaleMin),
    }));

    // Считаемые позиции: штуки товаров без флага исключения.
    const countableUnits = finalizedItems.reduce(
      (sum, item) => (item.excludedFromWholesaleMin
        ? sum
        : sum + Number(item.quantity || 0)),
      0,
    );

    return {
      items: finalizedItems,
      totalAmount,
      totalCost,
      countableUnits,
      totalLoyaltyDiscount: 0,
    };
  }

  // Штамповая лояльность удалена (заменена кэшбэком). Скидки каталога и
  // менеджера применяются к цене, кэшбэк начисляется после выдачи.
  const finalizedRegularItems = preparedItems.map((item) => ({
    id: item.id,
    product_id: item.product_id,
    variant_id: item.variant_id || null,
    product_title: item.product_title,
    group_name: item.group_name || null,
    base_product_title: item.base_product_title,
    base_product_id: item.base_product_id,
    variant_name: item.variant_name || null,
    quantity: Number(item.quantity || 0),
    price_per_unit: Number(item.price_per_unit || 0),
    base_price_per_unit: Number(item.base_price_per_unit || 0),
    catalog_discount_per_unit: Number(item.catalog_discount_per_unit || 0),
    cost_per_unit: Number(item.cost_per_unit || 0),
    manual_discount_amount: Number(item.manual_discount_amount || 0),
    loyalty_discount_amount: 0,
    loyalty_units_applied: 0,
    discount_amount: Number(item.manual_discount_amount || 0),
    total_price: roundMoney(Number(item.price_per_unit || 0) * Number(item.quantity || 0) - Number(item.manual_discount_amount || 0)),
    total_cost: Number(item.cost_per_unit || 0) * Number(item.quantity || 0),
    excludedFromWholesaleMin: Boolean(item.excludedFromWholesaleMin),
    lot_id: null,
    lot_instance_id: null,
    lot_title: null,
    lot_step_id: null,
    lot_cashback_accrual: 1,
    lot_cashback_redemption: 1,
    lot_cashback_level_progress: 1,
  }));

  const regularDemandByKey = new Map();
  for (const item of finalizedRegularItems) {
    const key = `${item.product_id}::${item.variant_id || ""}`;
    regularDemandByKey.set(key, (regularDemandByKey.get(key) || 0) + Number(item.quantity || 0));
  }

  let finalizedItems = finalizedRegularItems;
  if (Array.isArray(lots) && lots.length > 0) {
    const lotBuild = buildValidatedLotOrderItems({
      lotRequests: lots,
      regularDemandByKey,
    });
    finalizedItems = [...finalizedRegularItems, ...lotBuild.items];
    totalAmount = roundMoney(totalAmount + lotBuild.totalAmount);
    totalCost = roundMoney(totalCost + lotBuild.totalCost);
  }

  // Считаемые позиции: штуки товаров без флага исключения.
  const countableUnits = finalizedItems.reduce(
    (sum, item) => (item.excludedFromWholesaleMin
      ? sum
      : sum + Number(item.quantity || 0)),
    0,
  );

  const nonRedeemableLotsAmount = roundMoney(
    finalizedItems.reduce(
      (sum, item) => (item.lot_instance_id && Number(item.lot_cashback_redemption) === 0
        ? sum + Number(item.total_price || 0)
        : sum),
      0,
    ),
  );

  return {
    items: finalizedItems,
    totalAmount,
    totalCost,
    countableUnits,
    totalLoyaltyDiscount: 0,
    nonRedeemableLotsAmount,
  };
}

// Create order (public endpoint)

function requestUsesDiscountPrivileges({ cashbackRedeemByn = 0 } = {}) {
  // Штампы и промокоды удалены — из «скидочных привилегий» осталось только
  // списание кэшбэка: заморозка кэшбэка его блокирует.
  return Number(cashbackRedeemByn || 0) > 0;
}

function resolveCustomerIdFromVerifiedAuth(req) {
  const telegramId = String(req.telegramAuth?.telegramId || "").trim();
  if (!telegramId) return null;
  return (
    db.prepare("SELECT id FROM customers WHERE telegram_id = ?").get(telegramId)?.id || null
  );
}

function resolveDiscountBlockForRequest(req) {
  const telegramId = String(req.telegramAuth?.telegramId || "").trim();
  if (!telegramId) return { blocked: false, until: null, comment: null };
  const row = db
    .prepare(
      "SELECT discount_blocked_until, discount_block_comment FROM customers WHERE telegram_id = ?",
    )
    .get(telegramId);
  return getDiscountBlockStatus(row);
}

publicRouter.get("/api/categories", (req, res) => {
  const wholesaleContext = resolveWholesaleContextOrSendError(req, res);
  if (!wholesaleContext && res.headersSent) {
    return;
  }

  const pricedGroupIds = wholesaleContext?.tier
    ? getWholesalePricedGroupIds(wholesaleContext.tier.id)
    : [];

  // РћРџРўРРњРР—РђР¦РРЇ: РЅРµ Р·Р°РіСЂСѓР¶Р°РµРј cover_image РІ СЃРїРёСЃРєРµ - СЌРєРѕРЅРѕРјРёС‚ ~8MB С‚СЂР°С„РёРєР°
  // Р¤СЂРѕРЅС‚РµРЅРґ Р·Р°РіСЂСѓР¶Р°РµС‚ РѕР±Р»РѕР¶РєРё РѕС‚РґРµР»СЊРЅРѕ С‡РµСЂРµР· /api/categories/:id/image
  const categoriesRaw = db
    .prepare(
      `
    SELECT c.id, c.slug, c.name, c.[order], c.hide_empty, 
           CASE WHEN c.cover_image IS NOT NULL AND c.cover_image != '' THEN 1 ELSE 0 END as hasCoverImage,
           c.display_mode,
           c.storefront_filters_profile
    FROM categories c
    ORDER BY c.[order] ASC, c.name ASC
  `,
    )
    .all();

  let groupsRaw = db
    .prepare(
      `
    SELECT g.id, g.categoryId, g.slug, g.name, 
           CASE WHEN g.cover_image IS NOT NULL AND g.cover_image != '' THEN 1 ELSE 0 END as hasCoverImage,
           g.cover_image AS rawCoverImage,
           g.cover_zoom, g.cover_shift, g.cover_offset_y, g.cover_manual,
           g.[order], g.hide_empty, g.parent_group_id, g.meta_label, g.meta_value,
           g.strength_tier,
           g.new_since,
           CASE WHEN g.new_until > DATETIME('now') THEN 1 ELSE 0 END AS is_new
    FROM category_groups g
    ORDER BY g.categoryId ASC, g.[order] ASC, g.name ASC
  `,
    )
    .all();

  if (wholesaleContext?.tier) {
    const parentById = new Map(
      groupsRaw.map((group) => [
        String(group.id),
        group.parent_group_id ? String(group.parent_group_id) : null,
      ]),
    );
    const visibleGroupIds = new Set(pricedGroupIds.map((id) => String(id)));

    pricedGroupIds.forEach((groupId) => {
      let cursor = parentById.get(String(groupId));
      while (cursor) {
        if (visibleGroupIds.has(cursor)) {
          break;
        }
        visibleGroupIds.add(cursor);
        cursor = parentById.get(cursor) || null;
      }
    });

    groupsRaw = groupsRaw.filter((group) => visibleGroupIds.has(String(group.id)));
  }

  const categoryCountWhere = [
    `(
      (p.has_variants = 0 AND (p.stock IS NULL OR p.stock > 0))
      OR
      (p.has_variants = 1 AND EXISTS (
        SELECT 1 FROM product_variants pv 
        WHERE pv.product_id = p.id 
          AND (pv.stock IS NULL OR pv.stock > 0)
      ))
    )`,
  ];
  const categoryCountParams = [];

  if (wholesaleContext?.tier) {
    applyWholesaleTierFilter(
      categoryCountWhere,
      categoryCountParams,
      wholesaleContext.tier.id,
    );
  }

  const categoryCountRows = db
    .prepare(
      `
    SELECT categoryId, COUNT(DISTINCT p.id) as total
    FROM products p
    WHERE ${categoryCountWhere.join(" AND ")}
    GROUP BY categoryId
  `,
    )
    .all(...categoryCountParams);

  const groupCountWhere = [
    "groupId IS NOT NULL",
    `(
      (p.has_variants = 0 AND (p.stock IS NULL OR p.stock > 0))
      OR
      (p.has_variants = 1 AND EXISTS (
        SELECT 1 FROM product_variants pv 
        WHERE pv.product_id = p.id 
          AND (pv.stock IS NULL OR pv.stock > 0)
      ))
    )`,
  ];
  const groupCountParams = [];

  if (wholesaleContext?.tier) {
    applyWholesaleTierFilter(
      groupCountWhere,
      groupCountParams,
      wholesaleContext.tier.id,
    );
  }

  const groupCountRows = db
    .prepare(
      `
    SELECT groupId, COUNT(DISTINCT p.id) as total
    FROM products p
    WHERE ${groupCountWhere.join(" AND ")}
    GROUP BY groupId
  `,
    )
    .all(...groupCountParams);

  const categoryCounts = new Map(
    categoryCountRows.map((row) => [row.categoryId, row.total]),
  );
  const groupCounts = new Map(
    groupCountRows.map((row) => [row.groupId, row.total]),
  );

  // Пометки значимости: одна выборка на все группы страницы. В узел попадает
  // только краткая форма — тексты сообщений клиенту наружу не уходят.
  const marksByGroupId = getPublicMarksByGroupIds(groupsRaw.map((group) => group.id));

  // Сводка одобренных отзывов по группам одним запросом (убирает N+1 /api/groups/:id/reviews?limit=1).
  const reviewStatsByGroupId = new Map();
  try {
    const reviewRows = db
      .prepare(
        `
        SELECT group_id, COUNT(*) AS cnt, AVG(rating) AS avg_rating
        FROM product_reviews
        WHERE status = 'approved' AND group_id IS NOT NULL
        GROUP BY group_id
      `,
      )
      .all();
    for (const row of reviewRows) {
      reviewStatsByGroupId.set(String(row.group_id), {
        count: Number(row.cnt || 0),
        avg: row.avg_rating != null ? Math.round(Number(row.avg_rating) * 10) / 10 : null,
      });
    }
  } catch {
    // Таблица product_reviews может отсутствовать в минимальных тестовых БД.
  }

  const nodes = groupsRaw.map((group) => {
    const revStats = reviewStatsByGroupId.get(String(group.id));
    const directCover = group.hasCoverImage === 1 ? getCachedCoverUrl(group.rawCoverImage) : null;
    return {
    id: group.id,
    categoryId: group.categoryId,
    slug: group.slug,
    name: group.name,
    order: group["order"],
    hasCoverImage: group.hasCoverImage === 1,
    mark: marksByGroupId.get(String(group.id)) || null,
    reviewCount: revStats ? revStats.count : 0,
    reviewAverageRating: revStats ? revStats.avg : null,
    // Готовый адрес обложки: если превью уже в кэше — отдаём прямой /uploads/ URL без 302-редиректа.
    coverImage: group.hasCoverImage === 1 ? (directCover || `/api/category-groups/${group.id}/cover`) : null,
    /* Расположение обложки, подобранное в CRM. null значит автоподбор. */
    coverZoom: group.cover_zoom ?? null,
    coverShift: group.cover_shift ?? null,
    coverOffsetY: group.cover_offset_y ?? null,
    /* Ручной кадр: автоподбор для этой линейки не применяется. */
    coverManual: group.cover_manual == null ? null : group.cover_manual === 1,
    hideEmpty: group.hide_empty === 1,
    parentId: group.parent_group_id || null,
    metaLabel: group.meta_label || null,
    metaValue: group.meta_value || null,
    strengthTier: group.strength_tier || null,
    isNew: group.is_new === 1,
    newSince: group.new_since || null,
    productCount: groupCounts.get(group.id) || 0,
    totalProductCount: 0,
    children: [],
  };
  });

  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const rootsByCategory = new Map();

  nodes.forEach((node) => {
    if (node.parentId && nodesById.has(node.parentId)) {
      nodesById.get(node.parentId).children.push(node);
    } else {
      const list = rootsByCategory.get(node.categoryId) || [];
      list.push(node);
      rootsByCategory.set(node.categoryId, list);
    }
  });

  const computeTotals = (node) => {
    node.children.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    let total = Number(node.productCount ?? 0);
    node.children.forEach((child) => {
      total += computeTotals(child);
    });
    node.totalProductCount = total;
    return total;
  };

  rootsByCategory.forEach((list) => {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    list.forEach((node) => computeTotals(node));
  });

  const collectVisible = (node) => {
    if (node.totalProductCount === 0 && node.hideEmpty) {
      return [];
    }
    const result = [
      {
        id: node.id,
        categoryId: node.categoryId,
        slug: node.slug,
        name: node.name,
        order: node.order,
        hasCoverImage: node.hasCoverImage,
        coverImage: node.coverImage,
        coverZoom: node.coverZoom ?? null,
        coverShift: node.coverShift ?? null,
        coverOffsetY: node.coverOffsetY ?? null,
        coverManual: node.coverManual ?? null,
        hideEmpty: node.hideEmpty,
        parentId: node.parentId,
        metaLabel: node.metaLabel || null,
        metaValue: node.metaValue || null,
        strengthTier: node.strengthTier || null,
        mark: node.mark || null,
        reviewCount: node.reviewCount ?? 0,
        reviewAverageRating: node.reviewAverageRating ?? null,
        // Линейка без остатка на витрину вообще не попадает, поэтому «кончился
        // товар, плашка снимается» отрабатывает само.
        isNew: node.isNew && node.totalProductCount > 0,
        newSince: node.newSince || null,
        productCount: node.productCount,
        totalProductCount: node.totalProductCount,
      },
    ];

    node.children.forEach((child) => {
      result.push(...collectVisible(child));
    });
    return result;
  };

  const flattenedGroupsByCategory = new Map();
  rootsByCategory.forEach((nodesList, categoryId) => {
    const collected = [];
    nodesList.forEach((node) => {
      collected.push(...collectVisible(node));
    });
    flattenedGroupsByCategory.set(categoryId, collected);
  });

  const categories = [];

  for (const cat of categoriesRaw) {
    const totalProducts = categoryCounts.get(cat.id) || 0;
    const groups = (flattenedGroupsByCategory.get(cat.id) || []).filter(
      (group) => group.totalProductCount > 0,
    );

    const hasVisibleProducts = totalProducts > 0 || groups.length > 0;

    if (!hasVisibleProducts) {
      continue;
    }

    if (cat.hide_empty === 1 && totalProducts === 0 && groups.length === 0) {
      continue;
    }

    categories.push({
      id: cat.id,
      slug: cat.slug,
      name: cat.name,
      order: cat["order"],
      hasCoverImage: cat.hasCoverImage === 1,
      coverImage: cat.hasCoverImage === 1 ? `/api/categories/${cat.id}/cover` : null,
      productCount: totalProducts,
      groups,
      displayMode: cat.display_mode || "default",
      storefrontFiltersProfile:
        cat.storefront_filters_profile || STOREFRONT_FILTER_PROFILES.NONE,
    });
  }

  res.json(categories);
});

publicRouter.get("/api/top-sales-groups", (req, res) => {
  try {
    const categoryRaw = req.query.category ?? req.query.categoryId ?? null;
    const categoryId =
      categoryRaw != null && String(categoryRaw).trim() !== ""
        ? String(categoryRaw).trim()
        : null;

    const limitRaw = Number(req.query.limit ?? 5);
    const limit = Number.isFinite(limitRaw)
      ? Math.min(Math.max(Math.trunc(limitRaw), 1), 20)
      : 5;

    if (categoryId) {
      const category = db
        .prepare("SELECT id, storefront_filters_profile FROM categories WHERE id = ?")
        .get(categoryId);
      if (!category) {
        return res.status(404).json({ error: "category_not_found" });
      }
      const profile = String(
        category.storefront_filters_profile ?? STOREFRONT_FILTER_PROFILES.NONE,
      );
      if (
        profile !== STOREFRONT_FILTER_PROFILES.LIQUIDS &&
        profile !== STOREFRONT_FILTER_PROFILES.SNUS_PLATES
      ) {
        return res.json({ period: "month", items: [], hasMore: false });
      }
    }

    const cacheKey = getTopSalesCacheKey(categoryId, limit);
    const cached = readTopSalesCache(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    const { start, end } = getBusinessPeriodRange("month", 0);
    const { items, hasMore } = queryTopSalesGroups({
      start,
      end,
      categoryId,
      sortBy: "quantity",
      limit,
      onlyStorefrontAvailable: true,
    });

    const payload = {
      period: "month",
      categoryId,
      items,
      hasMore,
    };
    writeTopSalesCache(cacheKey, payload);
    res.json(payload);
  } catch (error) {
    console.error("[public] top-sales-groups error:", error);
    res.status(500).json({ error: "failed", message: error.message });
  }
});

publicRouter.get("/api/banners", (req, res) => {
  const wholesaleContext = resolveWholesaleContextOrSendError(req, res);
  if (!wholesaleContext && res.headersSent) {
    return;
  }

  if (wholesaleContext) {
    return res.json([]);
  }

  const rows = db
    .prepare(
      "SELECT id, image, href, active, [order], openInNewTab FROM banners WHERE active = 1 ORDER BY [order] ASC",
    )
    .all();
  return res.json(rows);
});

// Endpoint РґР»СЏ РїРѕР»СѓС‡РµРЅРёСЏ РѕР±Р»РѕР¶РєРё РєР°С‚РµРіРѕСЂРёРё РѕС‚РґРµР»СЊРЅРѕ (РѕРїС‚РёРјРёР·Р°С†РёСЏ С‚СЂР°С„РёРєР°)
/**
 * Обложки отдаём файлом, а не base64 внутри JSON.
 *
 * В базе обложка лежит куском base64 на 800x800 — до 190 КБ на линейку, и в
 * категории «Жидкости» таких 107 штук. Раньше витрина тянула их по одной
 * JSON-запросом, браузер не мог ни кэшировать их, ни грузить лениво, и на
 * мобильном интернете фото проявлялись по десять секунд.
 *
 * Теперь на первый запрос картинка один раз режется в webp и ложится на диск
 * под именем от хэша содержимого, дальше отдаётся редиректом на готовый файл.
 * Имя меняется вместе с картинкой, поэтому файл можно кэшировать надолго.
 */
function sendCoverRedirect(res, source, meta) {
  return resolveCoverImage(source, meta)
    .then((url) => {
      if (!url) return res.status(404).json({ error: "Image not found" });
      // Сам редирект короткоживущий: у линейки могут поменять обложку, и
      // тогда покупатель должен увидеть новую, а не вчерашнюю.
      res.set("Cache-Control", "public, max-age=300");
      return res.redirect(302, url);
    })
    .catch((error) => {
      console.error("[cover] failed to resolve cover image:", error);
      return res.status(500).json({ error: "cover_failed" });
    });
}

publicRouter.get("/api/categories/:id/cover", (req, res) => {
  const row = db
    .prepare("SELECT cover_image FROM categories WHERE id = ?")
    .get(req.params.id);
  if (!row?.cover_image) {
    return res.status(404).json({ error: "Image not found" });
  }
  return sendCoverRedirect(res, row.cover_image, {
    sourceType: "category",
    sourceId: req.params.id,
    sourceField: "cover_image",
  });
});

publicRouter.get("/api/category-groups/:id/cover", (req, res) => {
  const row = db
    .prepare("SELECT cover_image FROM category_groups WHERE id = ?")
    .get(req.params.id);
  if (!row?.cover_image) {
    return res.status(404).json({ error: "Image not found" });
  }
  return sendCoverRedirect(res, row.cover_image, {
    sourceType: "category_group",
    sourceId: req.params.id,
    sourceField: "cover_image",
  });
});

publicRouter.get("/api/categories/:id/image", (req, res) => {
  const { id } = req.params;
  const row = db
    .prepare("SELECT cover_image FROM categories WHERE id = ?")
    .get(id);
  if (!row || !row.cover_image) {
    return res.status(404).json({ error: "Image not found" });
  }
  res.json({ image: row.cover_image });
});

// Endpoint РґР»СЏ РїРѕР»СѓС‡РµРЅРёСЏ РѕР±Р»РѕР¶РєРё РіСЂСѓРїРїС‹ РєР°С‚РµРіРѕСЂРёР№
publicRouter.get("/api/category-groups/:id/image", (req, res) => {
  const { id } = req.params;
  const row = db
    .prepare("SELECT cover_image FROM category_groups WHERE id = ?")
    .get(id);
  if (!row || !row.cover_image) {
    return res.status(404).json({ error: "Image not found" });
  }
  res.json({ image: row.cover_image });
});

publicRouter.get("/api/products", (req, res) => {
  const wholesaleContext = resolveWholesaleContextOrSendError(req, res);
  if (!wholesaleContext && res.headersSent) {
    return;
  }

  const { category, group, sort } = req.query;

  const limit = Math.min(
    Math.max(parseInt(req.query.limit ?? "50", 10) || 50, 1),
    1000,
  );
  const offset = Math.max(parseInt(req.query.offset ?? "0", 10) || 0, 0);

  let whereClauses = [];
  const whereParams = [];
  let categoryFilterId = null;

  if (category) {
    const cat = db
      .prepare("SELECT id FROM categories WHERE slug = ?")
      .get(String(category));
    if (!cat) {
      return res.json({ products: [], total: 0, hasMore: false });
    }
    categoryFilterId = cat.id;
    whereClauses.push("p.categoryId = ?");
    whereParams.push(cat.id);
  }

  if (group) {
    const groupRow = db
      .prepare("SELECT id, categoryId FROM category_groups WHERE slug = ?")
      .get(String(group));
    if (!groupRow) {
      return res.json({ products: [], total: 0, hasMore: false });
    }
    if (categoryFilterId && groupRow.categoryId !== categoryFilterId) {
      return res.json({ products: [], total: 0, hasMore: false });
    }
    if (!categoryFilterId) {
      categoryFilterId = groupRow.categoryId;
    }
    whereClauses.push("p.groupId = ?");
    whereParams.push(groupRow.id);
  }

  whereClauses.unshift(`(
    (p.has_variants = 0 AND (p.stock IS NULL OR p.stock > 0))
    OR
    (p.has_variants = 1 AND EXISTS (
      SELECT 1 FROM product_variants pv 
      WHERE pv.product_id = p.id 
      AND (pv.stock IS NULL OR pv.stock > 0)
    ))
  )`);

  if (wholesaleContext?.tier) {
    applyWholesaleTierFilter(whereClauses, whereParams, wholesaleContext.tier.id);
  }

  const where = `WHERE ${whereClauses.join(" AND ")}`;
  // Прямые товары (без линейки) в опте продаются по розничной цене.
  const effectivePriceExpr = wholesaleContext?.tier
    ? `CASE WHEN p.groupId IS NULL THEN p.priceRub ELSE (SELECT gwp.price_byn FROM category_group_wholesale_prices gwp WHERE gwp.group_id = p.groupId AND gwp.tier_id = ? LIMIT 1) END`
    : `p.priceRub`;

  let orderBy = "ORDER BY effectivePriceRub ASC";
  switch (String(sort || "price_asc")) {
    case "price_desc":
      orderBy = "ORDER BY effectivePriceRub DESC";
      break;
    case "newest":
      orderBy = "ORDER BY p.createdAt DESC";
      break;
    case "oldest":
      orderBy = "ORDER BY p.createdAt ASC";
      break;
    default:
      orderBy = "ORDER BY effectivePriceRub ASC";
  }

  const countSql = `SELECT COUNT(*) as total FROM products p ${where}`;
  const total = whereParams.length
    ? db.prepare(countSql).get(...whereParams).total
    : db.prepare(countSql).get().total;

  const sql = `
    SELECT
      p.id,
      p.categoryId,
      p.groupId,
      p.title,
      CASE WHEN p.groupId IS NULL THEN p.description ELSE '' END AS description,
      p.priceRub,
      ${effectivePriceExpr} AS effectivePriceRub,
      p.variant AS variant,
      p.strength AS strength,
      p.stock AS stock,
      p.use_category_image AS useCategoryImage,
      p.has_variants AS hasVariants,
      p.excluded_from_wholesale_min AS excludedFromWholesaleMin,
      EXISTS (SELECT 1 FROM category_cross_sells cs WHERE cs.productId = p.id) AS isCrossSell,
      g.slug as groupSlug,
      g.name as groupName
    FROM products p
    LEFT JOIN category_groups g ON p.groupId = g.id
    ${where}
    ${orderBy}
    LIMIT ? OFFSET ?
  `;
  const sqlParams = wholesaleContext?.tier
    ? [wholesaleContext.tier.id, ...whereParams, limit, offset]
    : [...whereParams, limit, offset];
  const products = db.prepare(sql).all(...sqlParams);

  const productIds = products.map((p) => p.id);
  const baseImagesByProduct = new Map();
  const variantImagesByProduct = new Map();
  const linksByProduct = new Map();
  const badgesByProduct = new Map();
  const variantsByProduct = new Map();

  if (productIds.length > 0) {
    for (const chunk of chunkArray(productIds)) {
      const placeholders = chunk.map(() => "?").join(",");

      const imageRows = db
        .prepare(
          `
        SELECT productId, variant_id AS variantId, url, position
        FROM product_images
        WHERE productId IN (${placeholders})
        ORDER BY productId ASC, variant_id ASC, position ASC
      `,
        )
        .all(...chunk);
      imageRows.forEach((row) => {
        if (row.variantId) {
          pushVariantImage(
            variantImagesByProduct,
            row.productId,
            row.variantId,
            row.url,
          );
        } else {
          pushToMap(baseImagesByProduct, row.productId, row.url);
        }
      });

      const linkRows = db
        .prepare(
          `
        SELECT productId, label, url, position
        FROM product_links
        WHERE productId IN (${placeholders})
        ORDER BY productId ASC, position ASC
      `,
        )
        .all(...chunk);
      linkRows.forEach((row) => {
        pushToMap(linksByProduct, row.productId, {
          label: row.label ?? "",
          url: row.url,
        });
      });

      const badgeRows = db
        .prepare(
          `
        SELECT product_id as productId, type, label, color
        FROM product_badges
        WHERE product_id IN (${placeholders})
        ORDER BY product_id ASC, rowid ASC
      `,
        )
        .all(...chunk);
      badgeRows.forEach((row) => {
        pushToMap(badgesByProduct, row.productId, {
          type: row.type || null,
          label: row.label || null,
          color: row.color || null,
        });
      });

      const variantRows = db
        .prepare(
          `
        SELECT id, product_id, name, color_code AS colorCode, color_image AS colorImage, color_display_mode AS colorDisplayMode, price_rub AS priceRub, stock, position
        FROM product_variants
        WHERE product_id IN (${placeholders})
        ORDER BY product_id ASC, position ASC
      `,
        )
        .all(...chunk);
      variantRows.forEach((row) => {
        pushToMap(variantsByProduct, row.product_id, row);
      });
    }
  }

  // Оптовым покупателям скидки каталога не показываем: у них своя цена.
  const activeDiscounts = wholesaleContext?.tier ? null : loadActiveDiscounts();

  // Пометки значимости отдаём только в /api/categories (для карточек линеек)
  // и в карточке товара /api/product/:id. В списке товаров mark не читается
  // фронтом, а весил ~640 КБ: одна и та же пометка (иконка base64)
  // размножалась на каждый товар линейки.

  const enriched = products
    .map((p) => {
      const stockValue = typeof p.stock === "number" ? p.stock : null;
      const basePrice = Number(
        wholesaleContext?.tier ? p.effectivePriceRub ?? 0 : p.priceRub ?? 0,
      );

      if (wholesaleContext?.tier && (!Number.isFinite(basePrice) || basePrice <= 0)) {
        return null;
      }

      const productDiscount = activeDiscounts
        ? pickDiscountFromMaps(activeDiscounts, { productId: p.id, groupId: p.groupId })
        : null;
      const effectivePrice = applyDiscountToPrice(basePrice, productDiscount);
      const hasDiscount = effectivePrice < basePrice;

      const result = {
        ...p,
        priceRub: effectivePrice,
        oldPriceRub: hasDiscount ? basePrice : null,
        hasDiscount,
        stock: stockValue,
        badges: badgesByProduct.get(p.id) ?? [],
        isAvailable: stockValue === null ? true : stockValue > 0,
        links: linksByProduct.get(p.id) ?? [],
        isWholesale: Boolean(wholesaleContext?.tier),
        wholesaleCode: wholesaleContext?.tier?.code || null,
        wholesaleMinAmount: wholesaleContext?.tier
          ? Number(wholesaleContext.tier.minOrderAmount || 0)
          : null,
        wholesaleMinQuantity: wholesaleContext?.tier
          ? Number(wholesaleContext.tier.minOrderQuantity || 0)
          : null,
        // Товары без линейки не считаются в минимум всегда.
        excludedFromWholesaleMin: p.groupId
          ? Number(p.excludedFromWholesaleMin || 0) === 1
          : true,
        isCrossSell: Number(p.isCrossSell || 0) === 1,
      };

      if (p.hasVariants) {
        const variants = variantsByProduct.get(p.id) ?? [];
        result.variants = variants.map((v) => {
          const variantBase = resolveVariantPublicPriceRub(v, basePrice, Boolean(wholesaleContext?.tier) && p.groupId != null);
          const variantDiscount = activeDiscounts
            ? pickDiscountFromMaps(activeDiscounts, {
                variantId: v.id,
                productId: p.id,
                groupId: p.groupId,
              })
            : null;
          const variantPrice = applyDiscountToPrice(variantBase, variantDiscount);
          const vImages = variantImagesByProduct.get(p.id)?.get(v.id) ?? [];
          return {
            ...v,
            priceRub: variantPrice,
            oldPriceRub: variantPrice < variantBase ? variantBase : null,
            hasDiscount: variantPrice < variantBase,
            images: vImages,
            thumb: vImages[0] ? getCachedProductThumbUrl(vImages[0]) : null,
          };
        });
        result.images =
          result.variants.length > 0 &&
          result.variants[0].images &&
          result.variants[0].images.length > 0
            ? result.variants[0].images
            : [];
        result.thumb =
          result.variants.length > 0 && result.variants[0].thumb
            ? result.variants[0].thumb
            : result.images[0]
              ? getCachedProductThumbUrl(result.images[0])
              : null;
        result.isAvailable = result.variants.some(
          (v) => v.stock === null || v.stock > 0,
        );
      } else {
        const productImages = baseImagesByProduct.get(p.id) ?? [];
        result.images = productImages;
        result.thumb = productImages[0] ? getCachedProductThumbUrl(productImages[0]) : null;
        result.needsCategoryImage =
          p.useCategoryImage && productImages.length === 0;
      }

      return result;
    })
    .filter(Boolean);

  res.json({
    products: enriched,
    total,
    hasMore: offset + limit < total,
    is_wholesale: Boolean(wholesaleContext?.tier),
    wholesale_code: wholesaleContext?.tier?.code || null,
    wholesale_min_amount: wholesaleContext?.tier
      ? Number(wholesaleContext.tier.minOrderAmount || 0)
      : null,
    wholesale_min_quantity: wholesaleContext?.tier
      ? Number(wholesaleContext.tier.minOrderQuantity || 0)
      : null,
  });
});

publicRouter.get("/api/product/:id", (req, res) => {
  const wholesaleContext = resolveWholesaleContextOrSendError(req, res);
  if (!wholesaleContext && res.headersSent) {
    return;
  }

  const id = req.params.id;
  // Прямые товары (без линейки) в опте продаются по розничной цене.
  const effectivePriceExpr = wholesaleContext?.tier
    ? `CASE WHEN p.groupId IS NULL THEN p.priceRub ELSE (SELECT gwp.price_byn FROM category_group_wholesale_prices gwp WHERE gwp.group_id = p.groupId AND gwp.tier_id = ? LIMIT 1) END`
    : `p.priceRub`;

  const p = db
    .prepare(
      `
    SELECT 
      p.id,
      p.categoryId,
      p.groupId,
      p.title,
      p.priceRub,
      ${effectivePriceExpr} AS effectivePriceRub,
      p.description,
      p.variant AS variant,
      p.strength AS strength,
      p.stock AS stock,
      p.use_category_image AS useCategoryImage,
      p.has_variants AS hasVariants,
      p.excluded_from_wholesale_min AS excludedFromWholesaleMin,
      p.createdAt,
      g.slug AS groupSlug,
      g.name AS groupName
    FROM products p
    LEFT JOIN category_groups g ON p.groupId = g.id
    WHERE p.id = ?
  `,
    )
    .get(...(wholesaleContext?.tier ? [wholesaleContext.tier.id, id] : [id]));
  if (!p) return res.status(404).json({ error: "Not found" });

  const effectivePrice = Number(
    wholesaleContext?.tier ? p.effectivePriceRub ?? 0 : p.priceRub ?? 0,
  );
  if (wholesaleContext?.tier && (!Number.isFinite(effectivePrice) || effectivePrice <= 0)) {
    return res.status(404).json({ error: "Not found" });
  }

  const links = db
    .prepare(
      "SELECT label, url FROM product_links WHERE productId = ? ORDER BY position ASC",
    )
    .all(id)
    .map((link) => ({
      label: link.label ?? "",
      url: link.url,
    }));
  const badges = db
    .prepare(
      `
    SELECT type, label, color
    FROM product_badges
    WHERE product_id = ?
    ORDER BY rowid ASC
  `,
    )
    .all(id);
  const stockValue = typeof p.stock === "number" ? p.stock : null;
  const cardDiscounts = wholesaleContext?.tier ? null : loadActiveDiscounts();
  const cardDiscountPrice = cardDiscounts
    ? pickDiscountFromMaps(cardDiscounts, { productId: p.id, groupId: p.groupId })
    : null;
  const discountedPrice = applyDiscountToPrice(effectivePrice, cardDiscountPrice);

  const result = {
    ...p,
    priceRub: discountedPrice,
    oldPriceRub: discountedPrice < effectivePrice ? effectivePrice : null,
    hasDiscount: discountedPrice < effectivePrice,
    stock: stockValue,
    badges: badges.map((badge) => ({
      type: badge.type || null,
      label: badge.label || null,
      color: badge.color || null,
    })),
    isAvailable: stockValue === null ? true : stockValue > 0,
    links,
    isWholesale: Boolean(wholesaleContext?.tier),
    wholesaleCode: wholesaleContext?.tier?.code || null,
    wholesaleMinAmount: wholesaleContext?.tier
      ? Number(wholesaleContext.tier.minOrderAmount || 0)
      : null,
    wholesaleMinQuantity: wholesaleContext?.tier
      ? Number(wholesaleContext.tier.minOrderQuantity || 0)
      : null,
    // Товары без линейки не считаются в минимум всегда.
    excludedFromWholesaleMin: p.groupId
      ? Number(p.excludedFromWholesaleMin || 0) === 1
      : true,
    // Пометка значимости линейки товара: карточка показывает блок с ней.
    mark: p.groupId
      ? getPublicMarksByGroupIds([p.groupId]).get(String(p.groupId)) || null
      : null,
  };

  if (p.hasVariants) {
    // Р”Р»СЏ С‚РѕРІР°СЂРѕРІ СЃ РІР°СЂРёР°РЅС‚Р°РјРё РїРѕР»СѓС‡Р°РµРј РІР°СЂРёР°РЅС‚С‹ Рё РёС… РёР·РѕР±СЂР°Р¶РµРЅРёСЏ
    const variants = db
      .prepare(
        `
      SELECT id, product_id, name, color_code AS colorCode, color_image AS colorImage, color_display_mode AS colorDisplayMode, price_rub AS priceRub, stock, position
      FROM product_variants
      WHERE product_id = ?
      ORDER BY position ASC
    `,
      )
      .all(id);

    result.variants = variants.map((v) => {
      const variantBase = resolveVariantPublicPriceRub(v, effectivePrice, Boolean(wholesaleContext?.tier) && p.groupId != null);
      const variantDiscount = cardDiscounts
        ? pickDiscountFromMaps(cardDiscounts, { variantId: v.id, productId: p.id, groupId: p.groupId })
        : null;
      const variantPrice = applyDiscountToPrice(variantBase, variantDiscount);
      return {
        ...v,
        priceRub: variantPrice,
        oldPriceRub: variantPrice < variantBase ? variantBase : null,
        hasDiscount: variantPrice < variantBase,
        images: db
          .prepare(
            "SELECT url FROM product_images WHERE productId = ? AND variant_id = ? ORDER BY position ASC",
          )
          .all(id, v.id)
          .map((r) => r.url),
      };
    });
    // Р”Р»СЏ РѕР±СЂР°С‚РЅРѕР№ СЃРѕРІРјРµСЃС‚РёРјРѕСЃС‚Рё, РїРѕРєР°Р·С‹РІР°РµРј РёР·РѕР±СЂР°Р¶РµРЅРёСЏ РїРµСЂРІРѕРіРѕ РІР°СЂРёР°РЅС‚Р° РєР°Рє РёР·РѕР±СЂР°Р¶РµРЅРёСЏ С‚РѕРІР°СЂР°
    result.images =
      result.variants.length > 0 &&
      result.variants[0].images &&
      result.variants[0].images.length > 0
        ? result.variants[0].images
        : [];
    // РћР±РЅРѕРІР»СЏРµРј РґРѕСЃС‚СѓРїРЅРѕСЃС‚СЊ РЅР° РѕСЃРЅРѕРІРµ РІР°СЂРёР°РЅС‚РѕРІ
    result.isAvailable = result.variants.some(
      (v) => v.stock === null || v.stock > 0,
    );
  } else {
    // РћР±С‹С‡РЅС‹Р№ С‚РѕРІР°СЂ Р±РµР· РІР°СЂРёР°РЅС‚РѕРІ
    const productImages = db
      .prepare(
        "SELECT url FROM product_images WHERE productId = ? AND variant_id IS NULL ORDER BY position ASC",
      )
      .all(id)
      .map((r) => r.url);
    result.images = productImages;
    // Р¤Р»Р°Рі РґР»СЏ С„СЂРѕРЅС‚РµРЅРґР° - РЅСѓР¶РЅРѕ Р·Р°РіСЂСѓР·РёС‚СЊ РѕР±Р»РѕР¶РєСѓ РєР°С‚РµРіРѕСЂРёРё
    result.needsCategoryImage =
      p.useCategoryImage && productImages.length === 0;
  }

  res.json(result);
});

// Текст «Подробнее» пометки значимости: витрина берёт его для модалки,
// когда у пометки не задана внешняя ссылка. Публично — только активные.
publicRouter.get("/api/significance-marks/:code/detail", (req, res) => {
  const mark = getPublicMarkByCode(req.params.code);
  if (!mark) {
    return res.status(404).json({ error: "not_found" });
  }
  res.json(mark);
});

publicRouter.get("/api/cross-sells", (req, res) => {
  const wholesaleContext = resolveWholesaleContextOrSendError(req, res);
  if (!wholesaleContext && res.headersSent) {
    return;
  }

  if (wholesaleContext) {
    return res.json([]);
  }

  const { category, limit } = req.query;
  if (!category) {
    return res.json([]);
  }

  const categoryRow = db
    .prepare("SELECT id FROM categories WHERE slug = ?")
    .get(String(category));
  if (!categoryRow) {
    return res.json([]);
  }

  const maxItems = Math.min(Math.max(parseInt(limit ?? "6", 10) || 6, 1), 12);

  // РћРџРўРРњРР—РђР¦РРЇ: РЅРµ Р·Р°РіСЂСѓР¶Р°РµРј cover_image РєР°С‚РµРіРѕСЂРёРё
  const rows = db
    .prepare(
      `
    SELECT 
      cs.id,
      cs.[order],
      p.id AS productId,
      p.title,
      p.priceRub,
      p.description,
      p.variant AS variant,
      p.strength AS strength,
      p.cost_price AS costPrice,
      p.stock AS stock,
      p.min_stock AS minStock,
      p.use_category_image AS useCategoryImage,
      p.has_variants AS hasVariants,
      p.createdAt,
      p.categoryId,
      p.groupId,
      g.slug as groupSlug,
      g.name as groupName
    FROM category_cross_sells cs
    JOIN products p ON p.id = cs.productId
    LEFT JOIN category_groups g ON p.groupId = g.id
    WHERE cs.categoryId = ?
      AND (
        (p.has_variants = 0 AND (p.stock IS NULL OR p.stock > 0))
        OR
        (p.has_variants = 1 AND EXISTS (
          SELECT 1 FROM product_variants pv 
          WHERE pv.product_id = p.id 
          AND (pv.stock IS NULL OR pv.stock > 0)
        ))
      )
    ORDER BY cs.[order] ASC
    LIMIT ?
  `,
    )
    .all(categoryRow.id, maxItems);

  const imageStmt = db.prepare(
    "SELECT url FROM product_images WHERE productId = ? AND variant_id IS NULL ORDER BY position ASC",
  );
  const linkStmt = db.prepare(
    "SELECT label, url FROM product_links WHERE productId = ? ORDER BY position ASC",
  );
  const badgeStmt = db.prepare(`
    SELECT type, label, color
    FROM product_badges
    WHERE product_id = ?
    ORDER BY rowid ASC
  `);
  const variantStmt = db.prepare(`
    SELECT id, product_id, name, color_code AS colorCode, color_image AS colorImage, color_display_mode AS colorDisplayMode, price_rub AS priceRub, stock, position
    FROM product_variants
    WHERE product_id = ?
    ORDER BY position ASC
  `);
  const variantImgStmt = db.prepare(
    "SELECT url FROM product_images WHERE productId = ? AND variant_id = ? ORDER BY position ASC",
  );

  const payload = rows.map((row) => {
    const stockValue = typeof row.stock === "number" ? row.stock : null;

    const result = {
      id: row.productId,
      title: row.title,
      priceRub: row.priceRub,
      description: row.description,
      variant: row.variant,
      strength: row.strength,
      costPrice: typeof row.costPrice === "number" ? row.costPrice : null,
      stock: stockValue,
      minStock: typeof row.minStock === "number" ? row.minStock : null,
      isAvailable: stockValue === null ? true : stockValue > 0,
      createdAt: row.createdAt,
      categoryId: row.categoryId,
      groupId: row.groupId,
      groupSlug: row.groupSlug,
      groupName: row.groupName,
      links: linkStmt
        .all(row.productId)
        .map((link) => ({ label: link.label ?? "", url: link.url })),
      badges: badgeStmt.all(row.productId).map((badge) => ({
        type: badge.type || null,
        label: badge.label || null,
        color: badge.color || null,
      })),
    };

    if (row.hasVariants) {
      // Р”Р»СЏ С‚РѕРІР°СЂРѕРІ СЃ РІР°СЂРёР°РЅС‚Р°РјРё РїРѕР»СѓС‡Р°РµРј РІР°СЂРёР°РЅС‚С‹ Рё РёС… РёР·РѕР±СЂР°Р¶РµРЅРёСЏ
      const variants = variantStmt.all(row.productId);
      result.variants = variants.map((v) => ({
        ...v,
        images: variantImgStmt.all(row.productId, v.id).map((r) => r.url),
      }));
      // Р”Р»СЏ РѕР±СЂР°С‚РЅРѕР№ СЃРѕРІРјРµСЃС‚РёРјРѕСЃС‚Рё, РїРѕРєР°Р·С‹РІР°РµРј РёР·РѕР±СЂР°Р¶РµРЅРёСЏ РїРµСЂРІРѕРіРѕ РІР°СЂРёР°РЅС‚Р° РєР°Рє РёР·РѕР±СЂР°Р¶РµРЅРёСЏ С‚РѕРІР°СЂР°
      result.images =
        result.variants.length > 0 &&
        result.variants[0].images &&
        result.variants[0].images.length > 0
          ? result.variants[0].images
          : [];
      // РћР±РЅРѕРІР»СЏРµРј РґРѕСЃС‚СѓРїРЅРѕСЃС‚СЊ РЅР° РѕСЃРЅРѕРІРµ РІР°СЂРёР°РЅС‚РѕРІ
      result.isAvailable = result.variants.some(
        (v) => v.stock === null || v.stock > 0,
      );
    } else {
      // РћР±С‹С‡РЅС‹Р№ С‚РѕРІР°СЂ Р±РµР· РІР°СЂРёР°РЅС‚РѕРІ
      const productImages = imageStmt.all(row.productId).map((r) => r.url);
      result.images = productImages;
      // Р¤Р»Р°Рі РґР»СЏ С„СЂРѕРЅС‚РµРЅРґР°
      result.needsCategoryImage =
        row.useCategoryImage && productImages.length === 0;
    }

    return result;
  });

  res.json(payload);
});

// Ревизия витрины для клиентского кэша каталога (mini app).
// Дёшево (агрегатные запросы), без авторизации, всегда свежее — чтобы клиент
// при повторном открытии решал одним запросом, тянуть каталог заново или нет.
publicRouter.get("/api/catalog/version", (req, res) => {
  try {
    const revision = getCatalogRevision(db);
    res.setHeader("Cache-Control", "no-store");
    res.json({ revision, generatedAt: new Date().toISOString() });
  } catch (error) {
    console.error("[public] Get catalog version error:", error);
    res.status(500).json({ error: "failed", message: error.message });
  }
});

function buildPublicSettings() {
  const getSettingValue = (key, defaultValue = "") => {
    const row = db
      .prepare("SELECT value FROM settings WHERE key = ?")
      .get(key);
    return row?.value || defaultValue;
  };

  return {
    manager_telegram: isBetaEnv()
      ? resolveManagerUsername(process.env, getSettingValue("manager_telegram", "dmitriy_mityuk"))
      : getSettingValue("manager_telegram", "dmitriy_mityuk"),
    telegram_bot_username: resolveTelegramBotUsername(process.env, ""),
    telegram_mini_app_short_name: (process.env.TELEGRAM_MINI_APP_SHORT_NAME || "")
      .trim()
      .replace(/^\/+|\/+$/g, ""),
    min_delivery_amount: getSettingValue("min_delivery_amount", "0"),
    min_delivery_banner_image: getSettingValue("min_delivery_banner_image", ""),
    min_delivery_banner_button_text: getSettingValue("min_delivery_banner_button_text", "Понятно"),
    min_delivery_banner_button_color: getSettingValue("min_delivery_banner_button_color", "#FFD700"),
    delivery_conditions_image: getSettingValue("delivery_conditions_image", ""),
    order_confirmation_text: getSettingValue(
      "order_confirmation_text",
      "Пожалуйста, проверьте заказ и подтвердите, что согласны с условиями оформления и заберёте заказ в выбранный срок.",
    ),
    order_agreement_main_text: getSettingValue(
      "order_agreement_main_text",
      "Нажав кнопку «Оформить заказ», вы автоматически соглашаетесь с условиями оформления заказа.",
    ),
    order_agreement_small_text: getSettingValue(
      "order_agreement_small_text",
      "Проверьте состав заказа перед отправкой.",
    ),
    order_redirect_telegram: getSettingValue("order_redirect_telegram", ""),
    order_redirect_text_template: getSettingValue(
      "order_redirect_text_template",
      "Здравствуйте, хочу уточнить по покупке",
    ),
    snowfall_enabled: getSettingValue("snowfall_enabled", "0") === "1",
    bad_weather: BAD_WEATHER_FEATURE_ENABLED
      ? getPublicBadWeatherConfig()
      : {
          enabled: false,
          tiers: [],
          screen_title: "",
          screen_subtitle: "",
          read_seconds: 0,
        },
  };
}

// Public settings (only specific settings that are safe to expose)
publicRouter.get("/api/settings", (req, res) => {
  try {
    res.json(buildPublicSettings());
  } catch (error) {
    console.error("[public] Failed to get settings:", error);
    // Р’РѕР·РІСЂР°С‰Р°РµРј РґРµС„РѕР»С‚РЅС‹Рµ Р·РЅР°С‡РµРЅРёСЏ РІ СЃР»СѓС‡Р°Рµ РѕС€РёР±РєРё
    res.json({
      manager_telegram: "dmitriy_mityuk",
      telegram_bot_username: "",
      telegram_mini_app_short_name: "",
      min_delivery_amount: "0",
      min_delivery_banner_image: "",
      min_delivery_banner_button_text: "Понятно",
      min_delivery_banner_button_color: "#FFD700",
      delivery_conditions_image: "",
      order_confirmation_text: "",
      order_agreement_main_text: "Нажав кнопку «Оформить заказ», вы автоматически соглашаетесь с условиями оформления заказа.",
      order_agreement_small_text: "Проверьте состав заказа перед отправкой.",
      order_redirect_telegram: "",
      order_redirect_text_template: "Здравствуйте, хочу уточнить по покупке",
      snowfall_enabled: false,
    });
  }
});

// Подтверждение бот-кода доступа: клиент пришёл в Mini App с кодом из чата
// (deep-link `?startapp=NV-XXXXXX` распарсивается на фронте и передаётся
// сюда). Если код совпал с записью у клиента по telegram_id — клиент
// маркируется как verified. Старые клиенты (total_orders > 0) считаются
// verified автоматически, см. isCustomerVerified.
publicRouter.get(
  "/api/card-payment/status",
  publicMiniAppReadLimiter,
  requireMiniAppAccess,
  (req, res) => {
    try {
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const username = normalizeCardTelegramUsername(req.telegramAuth?.telegramUsername);
      if (!telegramId) {
        return res.status(401).json({ error: "telegram_identity_required" });
      }
      const snapshot = getCardCustomerSnapshot(telegramId, username);
      const latestRequest = db.prepare(`
        SELECT created_at, status
        FROM card_payment_limit_requests
        WHERE telegram_id = ?
        ORDER BY created_at DESC
        LIMIT 1
      `).get(telegramId);
      const cooldown = latestRequest?.created_at
        ? new Date(new Date(`${latestRequest.created_at.replace(" ", "T")}Z`).getTime() + 60 * 60 * 1000)
        : null;
      const requestCooldownUntil =
        cooldown && cooldown.getTime() > Date.now() ? cooldown.toISOString() : null;
      return res.json({
        ...snapshot,
        request_cooldown_until: requestCooldownUntil,
      });
    } catch (error) {
      console.error("[public] Card payment status error:", error);
      return res.status(500).json({ error: "card_payment_status_failed" });
    }
  },
);

publicRouter.get(
  "/api/card-payment/tariffs",
  publicMiniAppReadLimiter,
  requireMiniAppAccess,
  (_req, res) => res.status(404).json({ error: "card_tariffs_disabled" }),
);

publicRouter.post(
  "/api/card-payment/requests",
  publicMiniAppMutationLimiter,
  requireMiniAppAccess,
  (_req, res) => res.status(404).json({ error: "card_tariffs_disabled" }),
);

publicRouter.post(
  "/api/customer/bot-verify",
  publicMiniAppMutationLimiter,
  requireMiniAppAccess,
  (req, res) => {
    try {
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      if (!telegramId) {
        return res.status(400).json({ error: "telegram_id_required" });
      }
      const code = String(req.body?.code ?? "").trim();
      const confirmed = confirmVerificationOnAccess({
        telegramId,
        code: code || null,
      });
      const verified = isCustomerVerified(telegramId);
      res.json({ ok: confirmed, verified });
    } catch (err) {
      console.error("[public] bot-verify error:", err);
      res.status(500).json({ error: "failed", message: err.message });
    }
  },
);

// Активные соглашения для чекаута (публично, без auth — клиент должен видеть
// заголовки и body чтобы прочитать в модалке перед оформлением заказа).
// Body шлём целиком — это короткие маркетинговые/юридические тексты, не
// чувствительные данные. Под rate-limiter'ом для консистентности с другими
// public read-эндпоинтами.
publicRouter.get("/api/agreements", publicMiniAppReadLimiter, (req, res) => {
  try {
    res.json({ items: listActiveAgreements() });
  } catch (err) {
    console.error("[public] List agreements error:", err);
    res.status(500).json({ error: "failed", message: err.message });
  }
});

publicRouter.get(
  "/api/telegram/username-status",
  publicMiniAppReadLimiter,
  requireMiniAppAccess,
  async (req, res) => {
    try {
      res.set("Cache-Control", "no-store, max-age=0");
      res.set("Pragma", "no-cache");
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const status = await resolveTelegramUsernameStatus(telegramId, {
        expectedUsername: req.telegramAuth?.verified ? (req.telegramAuth.telegramUsername || "") : null,
      });
      const identity = { ...req.telegramAuth, telegramUsername: status.username };
      const block = resolveMiniAppBlock(identity);
      if (block) return res.status(403).json({ error: "customer_blocked", block });
      if (req.telegramAuth.verified && status.username) activatePendingStaffAccess(identity);
      return res.json(status);
    } catch (error) {
      console.error("[public] Failed to check telegram username status:", error);
      return res.status(500).json({
        ok: false,
        error: "username_status_failed",
        message: "Не удалось проверить username",
      });
    }
  },
);

publicRouter.get(
  "/api/customer-photo/:customerId",
  publicMiniAppReadLimiter,
  async (req, res) => {
    try {
      const customerId = String(req.params.customerId || "").trim();
      if (!customerId) {
        return res.status(404).end();
      }

      const customer = db.prepare(`
        SELECT id, telegram_id, photo_url, photo_updated_at
        FROM customers
        WHERE id = ?
      `).get(customerId);

      if (!customer) {
        return res.status(404).end();
      }

      let payload = readCustomerPhotoFromDisk(customerId);

      if (!payload) {
        let photoUrl = await refreshCustomerPhotoIfStale(customer, {
          token: TELEGRAM_BOT_TOKEN,
          fetchTelegramChat,
          db,
        });

        if (photoUrl) {
          await cacheCustomerPhotoToDisk(customerId, photoUrl);
          payload = readCustomerPhotoFromDisk(customerId);
        }

        if (!payload && customer.telegram_id && TELEGRAM_BOT_TOKEN) {
          photoUrl = await refreshCustomerPhotoIfStale(customer, {
            token: TELEGRAM_BOT_TOKEN,
            fetchTelegramChat,
            db,
            forceRefresh: true,
          });
          if (photoUrl) {
            await cacheCustomerPhotoToDisk(customerId, photoUrl);
            payload = readCustomerPhotoFromDisk(customerId);
          }
        }
      }

      if (!payload) {
        return res.status(404).end();
      }

      res.setHeader("Cache-Control", "private, max-age=3600");
      res.setHeader("Content-Type", payload.contentType);
      return res.send(payload.body);
    } catch (error) {
      console.error("[public] Failed to proxy customer photo:", error);
      return res.status(404).end();
    }
  },
);

publicRouter.get(
  "/api/referral-authorization/status",
  publicMiniAppReadLimiter,
  requireMiniAppAccess,
  (req, res) => {
    const telegramId = String(req.telegramAuth?.telegramId || "").trim();
    if (req.telegramAuth?.verified) {
      activatePendingStaffAccess({
        telegramId,
        telegramUsername: req.telegramAuth?.telegramUsername || null,
        firstName: req.telegramAuth?.firstName || null,
        lastName: req.telegramAuth?.lastName || null,
      });
    }

    const startParam =
      req.telegramAuth?.startParam ||
      (typeof req.query?.start_param === "string" ? req.query.start_param.trim() : "") ||
      null;

    let linkResult = null;
    if (startParam) {
      try {
        linkResult = redeemReferralInviteLink({
          startParam,
          identity: req.telegramAuth,
          upsertCustomer: (identity) => {
            const cid = upsertPublicCustomer({
              telegramId: identity.telegramId,
              telegramUsername: identity.telegramUsername || null,
              firstName: identity.firstName || null,
              lastName: identity.lastName || null,
              phone: null,
            });
            return db.prepare("SELECT * FROM customers WHERE id = ?").get(cid);
          },
        });
      } catch (error) {
        console.error("[public] Referral invite link redemption failed:", error);
      }
    }

    return res.set("Cache-Control", "no-store").json({
      ...getReferralAuthorizationStatus(telegramId),
      first_name: req.telegramAuth.firstName || null,
      telegram_username: req.telegramAuth.telegramUsername || null,
      referral_link_status: linkResult?.outcome || null,
    });
  },
);

// Единый однораундовый старт витрины Mini App:
// access + username-status (с серверным повторным чтением после getChat)
// + profile + settings + catalogRevision + activeOrder + favoriteIds.
// Старые эндпоинты сохранены для повторных проверок и экрана реферала.
publicRouter.get(
  "/api/bootstrap",
  publicMiniAppReadLimiter,
  requireMiniAppAccess,
  async (req, res) => {
    res.set("Cache-Control", "no-store, max-age=0");
    res.set("Pragma", "no-cache");
    if (isEmergencyLockdownActive()) {
      const cfg = getEmergencyLockdownConfig();
      return res.status(503).json({
        error: "emergency_lockdown",
        message: cfg.miniapp_notice || "Ведутся технические работы. Магазин временно недоступен.",
      });
    }
    try {
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const recheckUsername = String(req.query?.recheck || "") === "1";

      if (req.telegramAuth?.verified) {
        activatePendingStaffAccess({
          telegramId,
          telegramUsername: req.telegramAuth?.telegramUsername || null,
          firstName: req.telegramAuth?.firstName || null,
          lastName: req.telegramAuth?.lastName || null,
        });
      }

      let access = {
        ...getReferralAuthorizationStatus(telegramId),
        first_name: req.telegramAuth.firstName || null,
        telegram_username: req.telegramAuth.telegramUsername || null,
        referral_link_status: null,
      };

      if (access.blocked) {
        return res.json({
          access,
          username: null,
          profile: null,
          settings: null,
          catalogRevision: null,
          activeOrder: null,
          favorites: [],
          reviewsFeed: null,
          reviewPrompt: null,
        });
      }

      const username = await resolveTelegramUsernameStatus(telegramId, {
        allowCache: !recheckUsername,
        expectedUsername: req.telegramAuth?.verified ? (req.telegramAuth.telegramUsername || "") : null,
      });

      const resolvedIdentity = {
        ...req.telegramAuth,
        telegramUsername: username.username || req.telegramAuth?.telegramUsername || null,
      };
      const blockAfterUsername = resolveMiniAppBlock(resolvedIdentity);
      if (blockAfterUsername) {
        return res.status(403).json({
          error: "customer_blocked",
          block: blockAfterUsername,
        });
      }

      // getChat может активировать отложенные права сотрудника — перечитываем
      // статус доступа прямо на сервере без второго раунда с клиента.
      if (username.hasUsername) {
        if (req.telegramAuth.verified && username.username) {
          activatePendingStaffAccess(resolvedIdentity);
        }
        access = {
          ...getReferralAuthorizationStatus(telegramId),
          first_name: req.telegramAuth.firstName || null,
          telegram_username: username.username || req.telegramAuth.telegramUsername || null,
          referral_link_status: null,
        };
        if (access.blocked) {
          return res.json({
            access,
            username,
            profile: null,
            settings: null,
            catalogRevision: null,
            activeOrder: null,
            favorites: [],
            reviewsFeed: null,
            reviewPrompt: null,
          });
        }
      }

      // Погашаем реферальную ссылку только после проверки блокировок и подтверждённого username,
      // чтобы заблокированный или без-юзернейма клиент не сжёг одноразовую ссылку и не обошёл блок.
      const startParam =
        req.telegramAuth?.startParam ||
        (typeof req.query?.start_param === "string" ? req.query.start_param.trim() : "") ||
        null;

      let linkResult = null;
      if (startParam && username.status === "confirmed" && username.hasUsername) {
        try {
          linkResult = redeemReferralInviteLink({
            startParam,
            identity: resolvedIdentity,
            upsertCustomer: (identity) => {
              const cid = upsertPublicCustomer({
                telegramId: identity.telegramId,
                telegramUsername: identity.telegramUsername || null,
                firstName: identity.firstName || null,
                lastName: identity.lastName || null,
                phone: null,
              });
              return db.prepare("SELECT * FROM customers WHERE id = ?").get(cid);
            },
          });
          access = {
            ...getReferralAuthorizationStatus(telegramId),
            first_name: req.telegramAuth.firstName || null,
            telegram_username: username.username || req.telegramAuth.telegramUsername || null,
            referral_link_status: linkResult?.outcome || null,
          };
          if (access.blocked) {
            return res.json({
              access,
              username,
              profile: null,
              settings: null,
              catalogRevision: null,
              activeOrder: null,
              favorites: [],
              reviewsFeed: null,
              reviewPrompt: null,
            });
          }
        } catch (error) {
          console.error("[public] Bootstrap referral invite link redemption failed:", error);
        }
      }

      const settings = buildPublicSettings();
      const gated =
        username.status !== "confirmed" ||
        !username.hasUsername ||
        access.referral_link_status === "link_exhausted" ||
        access.referral_link_status === "invalid_link" ||
        access.referral_link_status === "program_disabled" ||
        (access.enabled && access.required);

      if (gated) {
        return res.json({
          access,
          username,
          profile: null,
          settings,
          catalogRevision: null,
          activeOrder: null,
          favorites: [],
          reviewsFeed: null,
          reviewPrompt: null,
        });
      }

      const profile = buildCustomerProfilePayload(req, resolvedIdentity);
      const catalogRevision = getCatalogRevision(db);
      const normalizedTelegramUsername = normalizeTelegramUsername(resolvedIdentity.telegramUsername);
      const activeOrderRow = findOwnedActiveOrder({
        telegramId,
        telegramUsername: normalizedTelegramUsername,
      });
      const activeOrder = activeOrderRow ? serializeCustomerOrder(activeOrderRow) : null;

      const favoriteRows = telegramId
        ? db
            .prepare(
              `
              SELECT cf.product_id AS productId, cf.variant_id AS variantId, cf.added_group_id AS addedGroupId
              FROM customer_favorites cf
              JOIN customers c ON c.id = cf.customer_id
              WHERE c.telegram_id = ?
              ORDER BY cf.created_at DESC, cf.id DESC
            `,
            )
            .all(telegramId)
        : [];

      const bootstrapCustomer =
        telegramId || normalizedTelegramUsername
          ? findCustomerByTelegram({ telegramId, telegramUsername: normalizedTelegramUsername })
          : null;

      let reviewsFeed = null;
      try {
        reviewsFeed = getPublicReviewsFeed({
          limit: 20,
          offset: 0,
          groupId: null,
          viewerCustomerId: bootstrapCustomer?.id || null,
        });
      } catch (error) {
        console.warn("[public] Bootstrap reviewsFeed failed:", error);
      }

      let reviewPrompt = null;
      try {
        if (!bootstrapCustomer) {
          reviewPrompt = {
            show: false,
            reason: "no_customer",
            reward_progress: getReviewRewardProgress(null),
          };
        } else {
          const devBypass = shouldDevBypassForCustomer(bootstrapCustomer);
          reviewPrompt = getReviewPromptForCustomer(bootstrapCustomer, { devBypass });
        }
      } catch (error) {
        console.warn("[public] Bootstrap reviewPrompt failed:", error);
      }

      let lots = [];
      try {
        const wholesaleCode = String(req.headers["x-wholesale-code"] || req.query?.wholesale_code || "").trim();
        if (!wholesaleCode) {
          lots = getPublicLotCards();
        }
      } catch (error) {
        console.warn("[public] Bootstrap lots failed:", error);
      }

      return res.json({
        access,
        username,
        profile,
        settings,
        catalogRevision,
        activeOrder,
        favorites: favoriteRows,
        reviewsFeed,
        reviewPrompt,
        lots,
        onboarding: {
          gestures_seen: hasSeenOnboardingFlag(telegramId, "gestures_v2"),
        },
      });
    } catch (error) {
      console.error("[public] Failed to bootstrap mini app:", error);
      return res.status(500).json({
        error: "bootstrap_failed",
        message: "Не удалось загрузить стартовые данные",
      });
    }
  },
);

const ALLOWED_ONBOARDING_FLAGS = new Set(["gestures_v2"]);

function hasSeenOnboardingFlag(telegramId, flagKey) {
  const id = String(telegramId || "").trim();
  if (!id || !ALLOWED_ONBOARDING_FLAGS.has(flagKey)) return false;
  try {
    const row = db
      .prepare("SELECT 1 FROM onboarding_flags WHERE telegram_id = ? AND flag_key = ?")
      .get(id, flagKey);
    return Boolean(row);
  } catch {
    return false;
  }
}

function markOnboardingFlagSeen(telegramId, flagKey) {
  const id = String(telegramId || "").trim();
  if (!id || !ALLOWED_ONBOARDING_FLAGS.has(flagKey)) return false;
  db.prepare(`
    INSERT OR IGNORE INTO onboarding_flags (telegram_id, flag_key, seen_at)
    VALUES (?, ?, DATETIME('now'))
  `).run(id, flagKey);
  return true;
}

publicRouter.post(
  "/api/onboarding/seen",
  publicMiniAppMutationLimiter,
  requireMiniAppAccess,
  (req, res) => {
    try {
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const key = String(req.body?.key || "").trim();
      if (!telegramId) {
        return res.status(401).json({ error: "telegram_identity_required" });
      }
      if (!ALLOWED_ONBOARDING_FLAGS.has(key)) {
        return res.status(400).json({ error: "invalid_onboarding_key" });
      }
      markOnboardingFlagSeen(telegramId, key);
      return res.json({ ok: true, key, seen: true });
    } catch (error) {
      console.error("[public] Mark onboarding seen failed:", error);
      return res.status(500).json({ error: "onboarding_seen_failed" });
    }
  },
);

publicRouter.get(
  "/api/referrals/me",
  publicMiniAppReadLimiter,
  requireMiniAppAccess,
  (req, res) => {
    try {
      res.set("Cache-Control", "no-store");
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const customer = db
        .prepare("SELECT id FROM customers WHERE telegram_id = ? AND deleted_at IS NULL")
        .get(telegramId);
      if (!customer) {
        return res.json(getCustomerReferralOverview(null));
      }
      return res.json(getCustomerReferralOverview(customer.id));
    } catch (error) {
      console.error("[public] Failed to load customer referrals:", error);
      return res.status(500).json({
        error: "referrals_load_failed",
        message: "Не удалось загрузить реферальные данные",
      });
    }
  },
);

publicRouter.post(
  "/api/referrals/invite-links",
  publicMiniAppMutationLimiter,
  requireMiniAppAccess,
  async (req, res) => {
    try {
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const customer = db
        .prepare("SELECT id, first_name, last_name, telegram_username FROM customers WHERE telegram_id = ? AND deleted_at IS NULL")
        .get(telegramId);
      if (!customer) {
        return res.status(404).json({
          error: "customer_not_found",
          message: "Профиль клиента не найден",
        });
      }
      const created = createReferralInviteLink(customer.id);
      const botRow = db
        .prepare("SELECT value FROM settings WHERE key = 'telegram_bot_username'")
        .get();
      const shortRow = db
        .prepare("SELECT value FROM settings WHERE key = 'telegram_mini_app_short_name'")
        .get();
      const storeRow = db
        .prepare("SELECT value FROM settings WHERE key = 'store_name'")
        .get();
      const botUsername = resolveTelegramBotUsername(process.env, botRow?.value || "");
      const shortName = resolveTelegramMiniAppShortName(process.env, shortRow?.value || "")
        .replace(/^\/+|\/+$/g, "");
      let url = "";
      if (/^[A-Za-z0-9_]{5,32}$/.test(botUsername)) {
        url = shortName
          ? `https://t.me/${botUsername}/${shortName}?startapp=${encodeURIComponent(created.start_param)}&mode=compact`
          : `https://t.me/${botUsername}?startapp=${encodeURIComponent(created.start_param)}`;
      } else {
        url = `${req.protocol}://${req.get("host")}/?startapp=${encodeURIComponent(created.start_param)}`;
      }

      const storeName = String(storeRow?.value || "НАВАЛИВАЙ").trim() || "НАВАЛИВАЙ";
      const fullName = [customer.first_name, customer.last_name].filter(Boolean).join(" ").trim();
      const usernameClean = String(customer.telegram_username || "").trim().replace(/^@+/, "");
      const customerUsername = usernameClean ? `@${usernameClean}` : (fullName || "клиент");
      const customerName = fullName || customerUsername;
      const effectiveTerms = getEffectiveReferralTermsForInviter(customer.id);
      const formatBynPlain = (minor) => {
        const val = Number(minor || 0) / 100;
        return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, "");
      };

      const defaultShareBody =
        "Приглашаю тебя покупать вместе\nсо мной в REZONANCE\n\n— {invite_link}";
      const tpl = getStatusTemplate("referral_invite_share");
      const rawBody =
        tpl && Number(tpl.is_active) === 1 && String(tpl.body || "").trim()
          ? String(tpl.body).trim()
          : defaultShareBody;

      const templateVariables = {
        invite_link: url,
        store_name: storeName,
        customer_name: customerName,
        customer_username: customerUsername,
        required_amount: formatBynPlain(effectiveTerms?.required_amount_minor ?? 15000),
        reward_amount: formatBynPlain(effectiveTerms?.reward_minor ?? 1000),
      };

      const shareText = renderTemplate(rawBody, templateVariables, { escapeValues: false })
        .replace(/<tg-emoji[^>]*>([\s\S]*?)<\/tg-emoji>/gi, "$1")
        .replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, "$1")
        .replace(/<[^>]+>/g, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim() || `Приглашаю тебя покупать вместе\nсо мной в REZONANCE\n\n— ${url}`;

      return res.status(201).json({
        id: created.id,
        token: created.token,
        start_param: created.start_param,
        url,
        prepared_message_id: null,
        share_text: shareText,
      });
    } catch (error) {
      if (error?.status) {
        return res.status(error.status).json({
          error: error.code || "invite_link_unavailable",
          message: error.message,
        });
      }
      console.error("[public] Failed to create referral invite link:", error);
      return res.status(500).json({
        error: "invite_link_create_failed",
        message: "Не удалось создать пригласительную ссылку",
      });
    }
  },
);

publicRouter.post(
  "/api/referral-authorization/authorize",
  publicMiniAppMutationLimiter,
  requireMiniAppAccess,
  async (req, res) => {
    try {
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      let telegramUsername;
      try {
        const liveUsername = await resolveTelegramUsernameStatus(telegramId, {
          allowCache: true,
          expectedUsername: req.telegramAuth?.telegramUsername,
        });
        if (allowInsecureTelegramFallback && !req.telegramAuth?.verified && req.telegramAuth?.telegramUsername && liveUsername.status === "retry") {
          liveUsername.status = "confirmed";
          liveUsername.username = req.telegramAuth.telegramUsername;
        }
        if (liveUsername.status !== "confirmed" || !liveUsername.username) {
          const error = new Error("Unable to verify Telegram username");
          error.code = liveUsername.status === "missing" ? "telegram_username_required" : "telegram_username_not_verified";
          throw error;
        }
        telegramUsername = normalizeTelegramUsername(liveUsername.username);
      } catch (usernameError) {
        if (
          usernameError?.code === "telegram_username_required"
          || usernameError?.code === "telegram_username_not_verified"
        ) {
          return res.status(428).json({
            error: usernameError.code,
            message: usernameError.code === "telegram_username_required"
              ? "Установите имя пользователя @username в настройках Telegram"
              : "Не удалось проверить обновлённый username. Попробуйте ещё раз.",
          });
        }
        throw usernameError;
      }
      const identity = {
        telegramId,
        telegramUsername,
        firstName: req.telegramAuth?.firstName || null,
        lastName: req.telegramAuth?.lastName || null,
      };
      const block = resolveMiniAppBlock({ ...identity, verified: req.telegramAuth?.verified });
      if (block) return res.status(403).json({ error: "customer_blocked", block });
      if (req.telegramAuth?.verified) activatePendingStaffAccess(identity);
      const rawUsername = req.body?.inviter_username;
      const currentStatus = getReferralAuthorizationStatus(telegramId);

      if (!currentStatus.enabled || currentStatus.authorized) {
        return res.json({ success: true, ...currentStatus });
      }
      if (currentStatus.blocked) {
        const block = getActiveBlockForTelegramId(telegramId);
        return res.status(403).json({
          error: "customer_blocked",
          message: "Авторизация не пройдена",
          block: serializeBlock(block, "active"),
          attempts_used: currentStatus.attempts_used,
          attempts_remaining: 0,
        });
      }

      if (typeof rawUsername !== "string" || !rawUsername.trim()) {
        return res.status(428).json({
          error: "referral_authorization_required",
          message: "Укажите username пригласившего",
          attempts_used: currentStatus.attempts_used,
          attempts_remaining: currentStatus.attempts_remaining,
        });
      }

      const sendFailure = (inspected) => {
        const nextStatus = recordReferralOutcome({
          identity,
          rawUsername,
          result: inspected,
        });
        if (nextStatus.customer_blocked) {
          const block = getActiveBlockForTelegramId(telegramId);
          return res.status(403).json({
            error: "customer_blocked",
            block: serializeBlock(block, "active"),
            attempts_used: nextStatus.attempts_used,
            attempts_remaining: nextStatus.attempts_remaining,
          });
        }
        if (nextStatus.blocked) {
          const block = getActiveBlockForTelegramId(telegramId);
          return res.status(403).json({
            error: "customer_blocked",
            message: "Авторизация не пройдена",
            block: serializeBlock(block, "active"),
            attempts_used: REFERRAL_MAX_ATTEMPTS,
            attempts_remaining: 0,
          });
        }
        const messages = {
          referral_username_invalid: "Проверьте username пригласившего",
          referral_inviter_not_eligible: "Пользователь не найден или ещё не забирал заказ",
          referral_self_invite: "Нельзя указать самого себя",
          referral_inviter_blocked: "Пользователь заблокирован и не может быть пригласившим",
          referral_inviter_forbidden: "Данный пользователь не может приглашать новых людей",
          referral_inviter_reserved: "Данный пользователь не может приглашать новых людей",
          referral_username_ambiguous: "Не удалось однозначно проверить username. Напишите менеджеру",
        };
        return res.status(422).json({
          error: inspected.code,
          message: messages[inspected.code] || "Не удалось проверить пригласившего",
          attempts_used: nextStatus.attempts_used,
          attempts_remaining: nextStatus.attempts_remaining,
        });
      };

      const inspected = inspectInviter({
        telegramId,
        telegramUsername,
        rawUsername,
      });
      if (!inspected.ok) return sendFailure(inspected);

      const result = db.transaction(() => {
        const finalStatus = getReferralAuthorizationStatus(telegramId);
        if (!finalStatus.enabled || finalStatus.authorized) {
          return { success: true, status: finalStatus };
        }
        if (finalStatus.blocked) return { blocked: true };

        const finalInviter = inspectInviter({
          telegramId,
          telegramUsername,
          rawUsername,
        });
        if (!finalInviter.ok) return { referralViolation: finalInviter };

        const customerId = upsertPublicCustomer({
          telegramId,
          telegramUsername: telegramUsername || null,
          firstName: identity.firstName,
          lastName: identity.lastName,
          phone: null,
        });
        const activatedBlock = getActiveBlockForTelegramId(telegramId);
        if (activatedBlock) return { activatedBlock };

        markReferralAuthorized({
          customerId,
          telegramId,
          inviter: finalInviter.inviter,
          submittedUsername: rawUsername,
          orderId: null,
        });
        if (isReferralProgramActive()) {
          attachReferralProgramTerms({
            inviteeCustomerId: customerId,
            inviterCustomerId: finalInviter.inviter.id,
            inviteLinkId: null,
          });
        }
        return { success: true, status: getReferralAuthorizationStatus(telegramId) };
      }).immediate();

      if (result.blocked) {
        const block = getActiveBlockForTelegramId(telegramId);
        return res.status(403).json({
          error: "customer_blocked",
          message: "Авторизация не пройдена",
          block: serializeBlock(block, "active"),
          attempts_used: REFERRAL_MAX_ATTEMPTS,
          attempts_remaining: 0,
        });
      }
      if (result.activatedBlock) {
        return res.status(403).json({
          error: "customer_blocked",
          block: serializeBlock(result.activatedBlock, "active"),
        });
      }
      if (result.referralViolation) return sendFailure(result.referralViolation);
      return res.json({ success: true, ...result.status });
    } catch (error) {
      console.error("[public] Referral authorization error:", error);
      return res.status(500).json({
        error: "referral_authorization_failed",
        message: "Не удалось пройти авторизацию. Попробуйте ещё раз",
      });
    }
  },
);

function buildCustomerProfilePayload(req, authOverride = null) {
  const auth = authOverride || req.telegramAuth || {};
  const telegramId = String(auth.telegramId || "").trim();
  const telegramUsername = normalizeTelegramUsername(auth.telegramUsername);

  let customer = null;
  if (telegramId) {
    customer = db.prepare(`
      SELECT id, telegram_id, telegram_username, first_name, last_name,
             phone, total_orders, total_spent, photo_url, photo_updated_at,
             created_at
      FROM customers
      WHERE telegram_id = ?
    `).get(telegramId);
  }

  if (!customer && telegramUsername) {
    customer = db.prepare(`
      SELECT id, telegram_id, telegram_username, first_name, last_name,
             phone, total_orders, total_spent, photo_url, photo_updated_at,
             created_at
      FROM customers
      WHERE LOWER(COALESCE(telegram_username, '')) = LOWER(?)
      LIMIT 1
    `).get(telegramUsername);
  }

  if (!customer) {
    return {
      found: false,
      telegram_id: telegramId || null,
      first_name: null,
      last_name: null,
      telegram_username: telegramUsername || null,
      photo_url: null,
      total_orders: 0,
      total_spent: 0,
      member_since: null,
    };
  }

  const initPhotoUrl = String(auth.photoUrl || "").trim();
  warmCustomerPhotoFromInitData(customer.id, initPhotoUrl, db).catch(() => {});

  const latestCustomer = db.prepare(`
    SELECT photo_url, photo_updated_at
    FROM customers
    WHERE id = ?
  `).get(customer.id);
  const effectivePhotoUrl = latestCustomer?.photo_url || customer.photo_url;
  const photoUpdatedAt = latestCustomer?.photo_updated_at || customer.photo_updated_at;

  if (
    TELEGRAM_BOT_TOKEN
    && shouldRefreshCustomerPhoto({
      photoUrl: effectivePhotoUrl,
      photoUpdatedAt,
    })
  ) {
    const refreshPromise = refreshCustomerPhotoIfStale(
      { ...customer, photo_url: effectivePhotoUrl, photo_updated_at: photoUpdatedAt },
      {
        token: TELEGRAM_BOT_TOKEN,
        fetchTelegramChat,
        db,
      },
    ).catch((error) => {
      console.warn(
        "[customer-photo] Background refresh failed:",
        error?.message || error,
      );
    });
    refreshPromise.finally?.(() => {}).catch(() => {});
    void refreshPromise;
  }

  const botVerified = isCustomerVerified(customer.telegram_id);
  const storedPhotoUrl = db.prepare(
    'SELECT photo_url FROM customers WHERE id = ?',
  ).get(customer.id)?.photo_url || effectivePhotoUrl;

  return {
    found: true,
    id: customer.id,
    telegram_id: customer.telegram_id,
    telegram_username: customer.telegram_username || null,
    first_name: customer.first_name || null,
    last_name: customer.last_name || null,
    photo_url: resolvePublicCustomerPhotoUrl(
      { id: customer.id, photo_url: storedPhotoUrl },
      { hasDiskCache: hasCustomerPhotoOnDisk(customer.id) },
    ),
    total_orders: customer.total_orders || 0,
    total_spent: customer.total_spent || 0,
    member_since: customer.created_at || null,
    bot_verified: botVerified,
    cashback: getCustomerCashbackSummary(customer.id),
    referral: (() => {
      const ov = getCustomerReferralOverview(customer.id);
      return {
        count: ov.referrals.length,
        total_earned_minor: ov.total_earned_minor,
        can_invite: ov.can_invite,
        cannot_invite_reason: ov.cannot_invite_reason,
        program_status: ov.program_status,
      };
    })(),
  };
}

publicRouter.get(
  "/api/customer/me",
  publicMiniAppReadLimiter,
  requireMiniAppAccess,
  async (req, res) => {
    try {
      res.json(buildCustomerProfilePayload(req));
    } catch (error) {
      console.error("[public] Failed to get customer profile:", error);
      res.status(500).json({
        error: "profile_failed",
        message: "Не удалось загрузить профиль",
      });
    }
  },
);

publicRouter.get(
  "/api/orders/my-active",
  publicMiniAppReadLimiter,
  requireMiniAppAccess,
  (req, res) => {
    try {
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const telegramUsername = normalizeTelegramUsername(req.telegramAuth?.telegramUsername);

      const order = findOwnedActiveOrder({
        telegramId,
        telegramUsername,
      });

      if (!order) {
        return res.json({ found: false });
      }

      return res.json(serializeCustomerOrder(order));
    } catch (error) {
      console.error("[public] Failed to get active order:", error);
      return res.status(500).json({
        error: "active_order_failed",
        message: "Не удалось загрузить активный заказ",
      });
    }
  },
);

publicRouter.get(
  "/api/reviews/prompt",
  publicMiniAppReadLimiter,
  requireMiniAppAccess,
  (req, res) => {
    try {
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const telegramUsername = normalizeTelegramUsername(req.telegramAuth?.telegramUsername);
      const customer = findCustomerByTelegram({ telegramId, telegramUsername });

      if (!customer) {
        return res.json({
          show: false,
          reason: "no_customer",
          reward_progress: getReviewRewardProgress(null),
        });
      }

      const devBypass = shouldDevBypassForCustomer(customer);
      return res.json(getReviewPromptForCustomer(customer, { devBypass }));
    } catch (error) {
      console.error("[public] Failed to get review prompt:", error);
      return res.status(500).json({
        error: "review_prompt_failed",
        message: "Не удалось загрузить напоминание об отзыве",
      });
    }
  },
);

publicRouter.get(
  "/api/orders/my-history",
  publicMiniAppReadLimiter,
  requireMiniAppAccess,
  (req, res) => {
    try {
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const telegramUsername = normalizeTelegramUsername(req.telegramAuth?.telegramUsername);
      const customer = findCustomerByTelegram({ telegramId, telegramUsername });

      if (!customer) {
        return res.json({ items: [], next_cursor: null });
      }

      const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
      const beforeCreatedAt = typeof req.query.cursor === "string" ? req.query.cursor : null;
      const devBypass = shouldDevBypassForCustomer(customer);

      const orders = findOwnedOrders({
        telegramId,
        telegramUsername,
        statuses: ["delivered", "completed", "cancelled"],
        limit: limit + 1,
        beforeCreatedAt,
      });

      const page = orders.slice(0, limit);
      const nextCursor =
        orders.length > limit ? page[page.length - 1]?.created_at || null : null;

      return res.json({
        items: page.map((order) =>
          serializeOrderHistoryCard(order, customer.id, { devBypass }),
        ),
        next_cursor: nextCursor,
      });
    } catch (error) {
      console.error("[public] Failed to get order history:", error);
      return res.status(500).json({
        error: "order_history_failed",
        message: "Не удалось загрузить историю заказов",
      });
    }
  },
);

publicRouter.get(
  "/api/orders/:id/detail",
  publicMiniAppReadLimiter,
  requireMiniAppAccess,
  (req, res) => {
    try {
      const { id } = req.params;
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const telegramUsername = normalizeTelegramUsername(req.telegramAuth?.telegramUsername);
      const customer = findCustomerByTelegram({ telegramId, telegramUsername });

      if (!customer) {
        return res.status(404).json({
          error: "not_found",
          message: "Заказ не найден",
        });
      }

      const orders = findOwnedOrders({
        orderId: id,
        telegramId,
        telegramUsername,
        limit: 1,
      });
      const order = orders[0];

      if (!order) {
        return res.status(404).json({
          error: "not_found",
          message: "Заказ не найден",
        });
      }

      const devBypass = shouldDevBypassForCustomer(customer);
      const items = loadCustomerOrderItems(order.id).map((item) => ({
        id: item.id,
        title: (item.variant_name?.trim() ? item.base_product_title : item.group_name)
          || item.base_product_title
          || item.product_title,
        variant_name: resolvePurchasedVariantName({
          variantName: item.variant_name,
          productTitle: item.product_title,
          baseProductTitle: item.base_product_title,
          groupName: item.group_name,
        }),
        quantity: item.quantity,
        total_price: item.total_price,
        image: item.image,
      }));
      return res.json({ ...serializeOrderDetail(order, customer.id, { devBypass }), items });
    } catch (error) {
      console.error("[public] Failed to get order detail:", error);
      return res.status(500).json({
        error: "order_detail_failed",
        message: "Не удалось загрузить детали заказа",
      });
    }
  },
);

publicRouter.get(
  "/api/reviews/quick-tags",
  publicMiniAppReadLimiter,
  requireMiniAppAccess,
  (req, res) => {
    try {
      const categoryKey = String(req.query.category_key || "").trim();
      const starRating = Number(req.query.star_rating || 0);

      if (!categoryKey || !Number.isInteger(starRating) || starRating < 1 || starRating > 5) {
        return res.status(400).json({ error: "invalid_params" });
      }

      return res.json({
        items: listQuickTags(categoryKey, starRating),
      });
    } catch (error) {
      console.error("[public] Failed to list quick tags:", error);
      return res.status(500).json({
        error: "quick_tags_failed",
        message: "Не удалось загрузить быстрые отзывы",
      });
    }
  },
);

publicRouter.post(
  "/api/reviews",
  publicMiniAppMutationLimiter,
  requireMiniAppAccess,
  async (req, res) => {
    try {
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const telegramUsername = normalizeTelegramUsername(req.telegramAuth?.telegramUsername);
      const customer = findCustomerByTelegram({ telegramId, telegramUsername });

      if (!customer) {
        return res.status(404).json({ error: "customer_not_found" });
      }

      const initPhotoUrl = String(req.telegramAuth?.photoUrl || "").trim();
      // Прогрев фото в фоне: не держать ответ (качает с t.me до 8с).
      warmCustomerPhotoFromInitData(customer.id, initPhotoUrl, db).catch(() => {});

      const {
        order_id: orderId,
        group_id: groupId,
        order_item_id: orderItemId,
        rating,
        body_text: bodyText,
        quick_tag_ids: quickTagIds,
        is_anonymous: isAnonymous,
      } = req.body || {};

      const devBypass = shouldDevBypassForCustomer(customer);
      const review = createProductReview({
        customerId: customer.id,
        orderId,
        groupId,
        orderItemId: orderItemId || null,
        rating,
        bodyText,
        quickTagIds: Array.isArray(quickTagIds) ? quickTagIds : [],
        isAnonymous: Boolean(isAnonymous ?? customer.reviews_prefer_anonymous),
        devBypass,
      });

      const nextPrompt = getReviewPromptForCustomer(customer, { devBypass });
      const rewardProgress = nextPrompt.reward_progress || getReviewRewardProgress(customer.id);
      const cashback = getCustomerCashbackSummary(customer.id);

      // Кэшбэк и уведомление за отзывы начисляются строго после одобрения модератором.
      return res.status(201).json({
        ok: true,
        review,
        reward_progress: {
          ...rewardProgress,
          just_awarded: false,
          awarded_minor: 0,
        },
        next_prompt: nextPrompt,
        cashback,
      });
    } catch (error) {
      const code = error?.code || "review_create_failed";
      const status =
        code === "review_body_too_short" ||
        code === "review_body_too_long" ||
        code === "invalid_rating" ||
        code === "invalid_quick_tags" ||
        code === "not_eligible" ||
        code === "cooldown" ||
        code === "pending_moderation" ||
        code === "already_reviewed" ||
        code === "order_too_old" ||
        code === "not_purchased" ||
        code === "order_not_reviewable"
          ? 400
          : code === "order_not_found" || code === "group_not_found"
            ? 404
            : 500;

      if (status === 500) {
        console.error("[public] Failed to create review:", error);
      }

      return res.status(status).json({
        error: code,
        message: error.message || getReviewErrorMessage(code),
        details: error.details || null,
      });
    }
  },
);

publicRouter.patch(
  "/api/profile/review-preferences",
  publicMiniAppMutationLimiter,
  requireMiniAppAccess,
  (req, res) => {
    try {
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const telegramUsername = normalizeTelegramUsername(req.telegramAuth?.telegramUsername);
      const customer = findCustomerByTelegram({ telegramId, telegramUsername });

      if (!customer) {
        return res.status(404).json({ error: "customer_not_found" });
      }

      const updated = updateCustomerReviewPreferences(customer.id, {
        optOut:
          req.body?.reviews_opt_out !== undefined
            ? Boolean(req.body.reviews_opt_out)
            : undefined,
        preferAnonymous:
          req.body?.reviews_prefer_anonymous !== undefined
            ? Boolean(req.body.reviews_prefer_anonymous)
            : undefined,
      });

      return res.json({
        ok: true,
        reviews_opt_out: Boolean(updated?.reviews_opt_out),
        reviews_prefer_anonymous: Boolean(updated?.reviews_prefer_anonymous),
      });
    } catch (error) {
      console.error("[public] Failed to update review preferences:", error);
      return res.status(500).json({
        error: "review_preferences_failed",
        message: "Не удалось обновить настройки отзывов",
      });
    }
  },
);

/**
 * Общий поток отзывов: агрегат (средняя оценка, количество) и сами
 * отзывы по всем товарам, свежие сверху. Питает плашку на главной и
 * экран «все отзывы». Авторизация необязательна: гость видит те же
 * отзывы, но без пометки «это ваш отзыв».
 */
publicRouter.get(
  "/api/reviews/feed",
  publicMiniAppReadLimiter,
  optionalMiniAppAccess,
  async (req, res) => {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
      const offset = Math.max(Number(req.query.offset) || 0, 0);
      // Отзывы по одной линейке — для карточки товара. Без параметра
      // отдаём общий поток, как на главной.
      const groupId = String(req.query.group_id || "").trim() || null;

      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const telegramUsername = normalizeTelegramUsername(req.telegramAuth?.telegramUsername);
      const viewer = telegramId || telegramUsername
        ? findCustomerByTelegram({ telegramId, telegramUsername })
        : null;

      const initPhotoUrl = String(req.telegramAuth?.photoUrl || "").trim();
      if (viewer) {
        // Прогрев фото в фоне: не держать ответ (качает с t.me до 8с).
        warmCustomerPhotoFromInitData(viewer.id, initPhotoUrl, db).catch(() => {});
      }

      return res.json(getPublicReviewsFeed({
        limit,
        offset,
        groupId,
        viewerCustomerId: viewer?.id || null,
      }));
    } catch (error) {
      console.error("[public] Failed to get public reviews feed:", error);
      return res.status(500).json({
        error: "reviews_feed_failed",
        message: "Не удалось загрузить отзывы",
      });
    }
  },
);

publicRouter.get(
  "/api/groups/:groupId/reviews",
  publicMiniAppReadLimiter,
  optionalMiniAppAccess,
  async (req, res) => {
    try {
      const { groupId } = req.params;
      const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
      const offset = Math.max(Number(req.query.offset) || 0, 0);

      const group = db.prepare("SELECT id FROM category_groups WHERE id = ?").get(groupId);
      if (!group) {
        return res.status(404).json({ error: "group_not_found" });
      }

      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const telegramUsername = normalizeTelegramUsername(req.telegramAuth?.telegramUsername);
      const viewer = telegramId || telegramUsername
        ? findCustomerByTelegram({ telegramId, telegramUsername })
        : null;

      const initPhotoUrl = String(req.telegramAuth?.photoUrl || "").trim();
      if (viewer) {
        // Прогрев фото в фоне: не держать ответ (качает с t.me до 8с).
        warmCustomerPhotoFromInitData(viewer.id, initPhotoUrl, db).catch(() => {});
      }

      return res.json(getPublicGroupReviews(groupId, {
        limit,
        offset,
        viewerCustomerId: viewer?.id || null,
      }));
    } catch (error) {
      console.error("[public] Failed to get public group reviews:", error);
      return res.status(500).json({
        error: "group_reviews_failed",
        message: "Не удалось загрузить отзывы",
      });
    }
  },
);

publicRouter.post(
  "/api/orders/:id/cancel-by-customer",
  publicMiniAppMutationLimiter,
  requireMiniAppAccess,
  (req, res) => {
    try {
      const { id } = req.params;
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const telegramUsername = normalizeTelegramUsername(req.telegramAuth?.telegramUsername);

      const order = findOwnedActiveOrder({
        orderId: id,
        telegramId,
        telegramUsername,
      });

      if (!order) {
        return res.status(404).json({
          error: "not_found",
          message: "Активный заказ не найден",
        });
      }

      const tx = db.transaction(() => {
        const auditBefore = snapshotOrder(db, id);
        reverseCardOrder(id);
        // Кэшбэк: отмена клиентом откатывает начисление/списание (если были).
        revertAccrualForOrder(id);
        revertRedemptionForOrder(id);

        const updateFields = [
          "status = 'cancelled'",
          "previous_status = ?",
          "cancelled_at = DATETIME('now')",
          "updated_at = DATETIME('now')",
        ];
        const updateValues = [order.status];

        if (order.stock_deducted) {
          const orderItems = db
            .prepare("SELECT * FROM order_items WHERE order_id = ?")
            .all(id);
          restoreStockForOrderItems(orderItems);
          updateFields.push("stock_deducted = 0");
          invalidatePublicLotsCache();
        }

        const requiresManagerCleanup =
          order.status === "in_progress" ||
          (Number(order.needs_manager_action || 0) === 1 &&
            order.manager_action_type === "modified" &&
            order.previous_status === "in_progress");

        if (requiresManagerCleanup) {
          updateFields.push("needs_manager_action = 1");
          updateFields.push("manager_action_type = 'cancelled_by_customer'");
          updateFields.push("manager_action_note = 'Клиент отменил заказ, который уже начали собирать'");
          updateFields.push("manager_action_resolved_at = NULL");
        } else {
          releaseActivePickupCell(id, "cancelled_by_customer_before_assembly");
          updateFields.push("needs_manager_action = 0");
          updateFields.push("manager_action_type = NULL");
          updateFields.push("manager_action_note = NULL");
          updateFields.push("manager_action_resolved_at = NULL");
        }

        updateValues.push(id);

        db.prepare(
          `UPDATE orders SET ${updateFields.join(", ")} WHERE id = ?`,
        ).run(...updateValues);
        recordOrderStatusChange(id, auditBefore.order.status, "cancelled", "Клиент отменил заказ");
        recordOrderAudit(db, {
          orderId: id, before: auditBefore,
          actor: verifiedRequestAuditActor(req), source: "miniapp.cancel",
        });
      });

      tx.immediate();

      void autoNotifyOrderCancelledByCustomer({ orderId: id }).catch((notifyError) => {
        console.error("[public] Cancel by customer auto-notify error:", notifyError);
      });

      return res.json({
        success: true,
        order_id: id,
        status: "cancelled",
        needs_manager_action:
          order.status === "in_progress" ||
          (Number(order.needs_manager_action || 0) === 1 &&
            order.manager_action_type === "modified" &&
            order.previous_status === "in_progress")
            ? 1
            : 0,
      });
    } catch (error) {
      console.error("[public] Cancel by customer error:", error);
      return res.status(500).json({
        error: "cancel_failed",
        message: error.message || "Не удалось отменить заказ",
      });
    }
  },
);

publicRouter.post(
  "/api/orders/:id/cancellation-feedback",
  publicMiniAppMutationLimiter,
  requireMiniAppAccess,
  (req, res) => {
    const { reason, comment } = req.body || {};
    const labels = {
      cheaper: "Нашёл в другом месте дешевле",
      today: "Не могу забрать сегодня",
      other: "Другая причина",
    };
    const text = typeof comment === "string" ? comment.trim() : "";
    if (!Object.hasOwn(labels, reason) || (reason === "other" && (!text || text.length > 300))) {
      return res.status(400).json({ error: "invalid_feedback" });
    }
    try {
      const [order] = findOwnedOrders({
        orderId: req.params.id,
        telegramId: String(req.telegramAuth?.telegramId || "").trim(),
        telegramUsername: normalizeTelegramUsername(req.telegramAuth?.telegramUsername),
        statuses: ["cancelled"],
        limit: 1,
      });
      if (!order?.customer_id) return res.status(404).json({ error: "not_found" });
      const customer = db.prepare("SELECT * FROM customers WHERE id = ?").get(order.customer_id);
      if (!customer) return res.status(404).json({ error: "not_found" });
      const customerName = [customer.first_name, customer.last_name].filter(Boolean).join(" ") || null;
      const explanation = reason === "other" ? `${labels[reason]}: ${text}` : labels[reason];
      const displayReason = reason === "other" ? text : labels[reason];
      db.prepare(`
        INSERT OR IGNORE INTO customer_feedbacks
          (id, customer_id, telegram_username, customer_name, reason)
        VALUES (?, ?, ?, ?, ?)
      `).run(`cancel_order_${order.id}`, customer.id, customer.telegram_username, customerName,
        `Отмена заказа №${order.order_number}: ${explanation}`);
      db.prepare(`
        UPDATE orders
           SET cancellation_reason = ?,
               updated_at = DATETIME('now')
         WHERE id = ?
      `).run(displayReason, order.id);
      return res.json({ success: true });
    } catch (error) {
      console.error("[public] Cancellation feedback error:", error);
      return res.status(500).json({ error: "feedback_failed" });
    }
  },
);

publicRouter.put(
  "/api/orders/:id/modify-by-customer",
  publicMiniAppMutationLimiter,
  requireMiniAppAccess,
  async (req, res) => {
    try {
      const { id } = req.params;
      const {
        telegram_username,
        first_name,
        last_name,
        phone,
        delivery_type = "pickup",
        delivery_address,
        notes,
        items = [],
        lots = [],
        updated_payment_method,
        expected_audit_revision,
        expected_final_amount,
      } = req.body || {};

      if (!["pickup", "delivery"].includes(delivery_type)) return res.status(400).json({ error: "invalid_delivery_type" });
      // Не блокируем редактирование из-за устаревшей ревизии, если заказ всё ещё
      // в активном статусе и не оплачен (например, продавец успел нажать «Собрано»).
      if (updated_payment_method !== undefined && !["cash", "card", "bank_transfer"].includes(updated_payment_method)) return res.status(400).json({ error: "invalid_payment_method" });
      if (updated_payment_method !== undefined && ((delivery_type === "delivery") !== (updated_payment_method === "bank_transfer"))) return res.status(400).json({ error: "invalid_payment_method" });

      const hasRegularItems = Array.isArray(items) && items.length > 0;
      const hasLotItems = Array.isArray(lots) && lots.length > 0;
      if (!hasRegularItems && !hasLotItems) {
        return res.status(400).json({
          error: "items_required",
          message: "Товары обязательны",
        });
      }
      const requestKeys = new Set();
      for (const item of (Array.isArray(items) ? items : [])) {
        const key = JSON.stringify([item?.product_id || null, item?.variant_id || null]);
        if (requestKeys.has(key)) return res.status(400).json({ error: "duplicate_order_item" });
        requestKeys.add(key);
      }
      if (expected_final_amount !== undefined && (!Number.isFinite(Number(expected_final_amount)) || Number(expected_final_amount) < 0)) return res.status(400).json({ error: "invalid_amount" });

      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const authTelegramUsername = normalizeTelegramUsername(req.telegramAuth?.telegramUsername);
      const order = findOwnedActiveOrder({
        orderId: id,
        telegramId,
        telegramUsername: authTelegramUsername,
      });

      if (!order) {
        return res.status(404).json({
          error: "not_found",
          message: "Активный заказ не найден",
        });
      }

      if (updated_payment_method === undefined && (delivery_type !== order.delivery_type || order.payment_type === "bank_transfer")) {
        return res.status(409).json({ error: "update_required", message: "Обновите приложение, чтобы изменить способ получения." });
      }
      const normalizedUsername = await resolveVerifiedOrderUsername(
        req.telegramAuth,
        telegram_username || order.resolved_telegram_username || order.telegram_username,
      );

      if (!normalizedUsername) {
        return res.status(400).json({
          error: "telegram_username_required",
          message: "Укажите Telegram username",
        });
      }

      const previousStatus = order.status;
      const statusBeforePhysicalAssembly =
        order.previous_status === "in_progress" ? "in_progress" : previousStatus;
      const wholesaleContext = buildStoredWholesaleContext(
        order,
        { customerId: order.customer_id || null },
      );

      if (Number(order.is_wholesale || 0) === 1 && !wholesaleContext) {
        return res.status(400).json({
          error: "wholesale_context_missing",
          message: "Не удалось восстановить оптовый прайс для этого заказа",
        });
      }

      let nextCardAmountMinor = 0;
      let nextCashDueMinor = 0;
      let unchanged = false;
      let nextPaymentType = null;
      const tx = db.transaction(() => {
        const auditBefore = snapshotOrder(db, id);
        // Re-check under the write transaction: the seller may have issued or
        // cancelled the order while username verification was in flight.
        const freshOrder = db
          .prepare("SELECT status, paid_amount, updated_at, audit_revision FROM orders WHERE id = ?")
          .get(id);
        if (
          !freshOrder ||
          !ACTIVE_CUSTOMER_ORDER_STATUSES.has(freshOrder.status) ||
          Number(freshOrder.paid_amount || 0) > 0
        ) {
          const error = new Error("order_not_modifiable");
          error.code = "order_not_modifiable";
          throw error;
        }
        const previousItems = db
          .prepare(
            `
            SELECT *
            FROM order_items
            WHERE order_id = ?
            ORDER BY rowid ASC
          `,
          )
          .all(id);

        const requestedPayment = updated_payment_method || (Number(order.card_amount_minor || 0) > 0 ? "card" : "cash");
        const existingPayment = order.payment_type === "bank_transfer" ? "bank_transfer" : Number(order.card_amount_minor || 0) > 0 ? "card" : "cash";
        const oldQuantities = new Map();
        for (const oldItem of previousItems) {
          const key = JSON.stringify([oldItem.product_id || null, oldItem.variant_id || null]);
          oldQuantities.set(key, Number(oldQuantities.get(key) || 0) + Number(oldItem.quantity || 0));
        }
        const hasAnyLotsInEdit = (Array.isArray(lots) && lots.length > 0) || previousItems.some((i) => Boolean(i.lot_instance_id));
        const sameItems = !hasAnyLotsInEdit && items.length === oldQuantities.size && items.every(item => {
          const key = JSON.stringify([item.product_id || null, item.variant_id || null]);
          return Number(item.quantity) === oldQuantities.get(key);
        });
        if (updated_payment_method !== undefined && sameItems && delivery_type === order.delivery_type && requestedPayment === existingPayment) {
          // Списание кэшбэка — тоже изменение заказа: клиент мог включить или
          // выключить его, не трогая товары. Тогда «unchanged»-выход нельзя
          // делать, иначе списание молча теряется (200 без эффекта).
          const requestedRedeem = Number(req.body?.cashback_redeem_byn || 0);
          const currentRedeem = Number(order.cashback_redeemed_minor || 0) / 100;
          const redeemChanged = Math.abs(requestedRedeem - currentRedeem) > 1e-9;
          if (expected_final_amount !== undefined && !redeemChanged && roundMoney(Number(expected_final_amount)) !== roundMoney(Number(order.final_amount || 0))) {
            const error = new Error("Сумма заказа изменилась. Вернитесь в ассортимент и проверьте цены.");
            error.code = "price_changed";
            throw error;
          }
          if (!redeemChanged) {
            unchanged = true;
            nextPaymentType = existingPayment;
            nextCardAmountMinor = Number(order.card_amount_minor || 0);
            nextCashDueMinor = Number(order.cash_due_minor || 0);
            return;
          }
        }
        if (order.stock_deducted) {
          restoreStockForOrderItems(previousItems);
        }

        // Preserve the manager's fixed line discount while the item remains.
        const manualDiscounts = new Map();
        for (const oldItem of previousItems) {
          const key = JSON.stringify([oldItem.product_id || null, oldItem.variant_id || null]);
          manualDiscounts.set(key, roundMoney(Number(manualDiscounts.get(key) || 0) + Math.max(0, Number(oldItem.manual_discount_amount || 0))));
        }
        const orderBuild = buildPublicOrderItems({
          items: Array.isArray(items) ? items : [],
          lots: Array.isArray(lots) ? lots : [],
          customerId: order.customer_id || null,
          existingOrderId: id,
          wholesaleContext,
          manualDiscounts,
        });

        // Keep each existing quantity at its original price. New units use
        // the current catalog price, and remain separate rows for later edits.
        const oldPriceLayers = new Map();
        for (const oldItem of previousItems) {
          if (oldItem.lot_instance_id) continue;
          const key = JSON.stringify([oldItem.product_id || null, oldItem.variant_id || null]);
          const layers = oldPriceLayers.get(key) || [];
          layers.push(oldItem);
          oldPriceLayers.set(key, layers);
        }
        const repricedItems = [];
        let repricedTotal = 0;
        for (const item of orderBuild.items) {
          if (item.lot_instance_id) {
            repricedTotal = roundMoney(repricedTotal + Number(item.total_price || 0));
            repricedItems.push(item);
            continue;
          }
          const key = JSON.stringify([item.product_id || null, item.variant_id || null]);
          let remaining = item.quantity;
          let remainingDiscount = Number(item.manual_discount_amount || 0);
          const layers = oldPriceLayers.get(key) || [];
          const parts = [];
          for (const layer of layers) {
            const quantity = Math.min(remaining, Number(layer.quantity || 0));
            if (quantity > 0) parts.push({ quantity, price: Number(layer.price_per_unit || 0), old: layer });
            remaining -= quantity;
            if (remaining <= 0) break;
          }
          if (remaining > 0) parts.push({ quantity: remaining, price: Number(item.price_per_unit), old: null });
          for (const part of parts) {
            const gross = roundMoney(part.quantity * part.price);
            const discount = roundMoney(Math.min(remainingDiscount, gross));
            remainingDiscount = roundMoney(Math.max(0, remainingDiscount - discount));
            repricedTotal = roundMoney(repricedTotal + gross);
            repricedItems.push({
              ...item, id: generateId('oi'), quantity: part.quantity, price_per_unit: part.price,
              base_price_per_unit: part.old?.base_price_per_unit ?? item.base_price_per_unit,
              catalog_discount_per_unit: part.old?.catalog_discount_per_unit ?? item.catalog_discount_per_unit,
              manual_discount_amount: discount, discount_amount: discount,
              total_price: roundMoney(gross - discount), total_cost: roundMoney(part.quantity * Number(item.cost_per_unit || 0)),
            });
          }
        }
        orderBuild.items = repricedItems;
        orderBuild.totalAmount = repricedTotal;

        const wholesaleMinError = validateWholesaleMinimum(
          orderBuild,
          wholesaleContext,
          { customerId: order.customer_id || null },
        );
        if (wholesaleMinError) {
          const error = new Error(wholesaleMinError.message);
          error.code = wholesaleMinError.error;
          error.payload = wholesaleMinError;
          throw error;
        }

        // Клиент не может изменить установленную менеджером надбавку.
        const manualOrderDiscount = Math.max(0, Number(order.discount_amount || 0));
        const manualOrderPercent = Math.min(100, Math.max(0, Number(order.discount_percent || 0)));
        const manualItemDiscount = orderBuild.items.reduce((sum, item) => sum + Number(item.manual_discount_amount || 0), 0);
        const badWeatherSettingsOnEdit = getBadWeatherSettings();
        const existingBadWeatherDiscount = Math.max(0, Number(order.bad_weather_discount_amount || 0));
        const nextBadWeatherDiscount = !wholesaleContext
          ? (BAD_WEATHER_FEATURE_ENABLED && badWeatherSettingsOnEdit.enabled
            ? calculateBadWeatherDiscount(orderBuild.totalAmount, badWeatherSettingsOnEdit.tiers)
            : (existingBadWeatherDiscount > 0
              ? roundMoney(Math.min(orderBuild.totalAmount, existingBadWeatherDiscount))
              : 0))
          : 0;
        const discountedSubtotal = Math.max(0, orderBuild.totalAmount - manualItemDiscount - Number(orderBuild.totalLoyaltyDiscount || 0) - manualOrderDiscount);
        const nextBaseAmount = Math.max(
          0,
          roundMoney(discountedSubtotal * (1 - manualOrderPercent / 100) + Number(order.additional_cost || 0) - nextBadWeatherDiscount),
        );

        // Кэшбэк при редактировании: сначала возвращаем прежнее списание,
        // затем списываем заново по новым правилам. Клиент не может выйти
        // за баланс и лимит процента — проверка та же, что при создании.
        revertRedemptionForOrder(id);
        let nextCashbackRedeem = 0;
        const requestedNextRedeem = Number(req.body?.cashback_redeem_byn || 0);
        // No-op for logging removal
        if (requestedNextRedeem > 0 && order.customer_id && !wholesaleContext) {
          const eligibleRedeemTotal = Math.max(0, roundMoney(nextBaseAmount - Number(orderBuild.nonRedeemableLotsAmount || 0)));
          const cashbackCheck = validateRedemption({
            customerId: order.customer_id,
            redemptionByn: requestedNextRedeem,
            orderTotalByn: eligibleRedeemTotal,
          });
          if (!cashbackCheck.ok) {
            const error = new Error("Недействительное списание кэшбэка");
            error.code = cashbackCheck.error;
            error.payload = cashbackCheck;
            throw error;
          }
          nextCashbackRedeem = requestedNextRedeem;
        }
        const nextFinalAmount = Math.max(0, roundMoney(nextBaseAmount - nextCashbackRedeem));
        // Клиент присылает сумму, которую показал перед сохранением. Если
        // пересчёт по актуальным ценам даёт другую — цена изменилась, пока
        // он редактировал, и сохранять молча нельзя.
        if (
          expected_final_amount !== undefined &&
          roundMoney(Number(expected_final_amount)) !== roundMoney(nextFinalAmount)
        ) {
          const error = new Error("Сумма заказа изменилась. Вернитесь в ассортимент и проверьте цены.");
          error.code = "price_changed";
          throw error;
        }
        const nextProfit = roundMoney(nextFinalAmount - orderBuild.totalCost);
        const reservedCardOperation = db.prepare(`
          SELECT amount_minor
          FROM card_payment_operations
          WHERE order_id = ? AND operation_type = 'order' AND operation_status = 'reserved'
        `).get(id);
        nextCardAmountMinor = 0;
        if (updated_payment_method !== undefined) {
          // Recalculate the pickup reservation atomically; rollback restores it on failure.
          if (reservedCardOperation) reverseCardOrder(id);
          if (requestedPayment === "card") {
            const decision = checkCardOrder({ orderId: id, telegramId, telegramUsername: normalizedUsername, amountMinor: toMinorUnits(nextFinalAmount) });
            if (!decision.ok) {
              const error = new Error("Оплата картой недоступна для этой суммы.");
              error.code = "card_limit_exceeded_on_edit";
              error.payload = { error: error.code, message: error.message };
              throw error;
            }
            nextCardAmountMinor = decision.cardAmountMinor;
            const oldOperation = db.prepare("SELECT id FROM card_payment_operations WHERE id = ?").get(`card_${id}`);
            if (oldOperation) {
              db.prepare("UPDATE card_payment_operations SET operation_status = 'reserved', customer_telegram_id = ?, amount_minor = ?, business_date = ?, issued_at = NULL, reversed_at = NULL WHERE id = ?")
                .run(telegramId, decision.cardAmountMinor, decision.businessDate, oldOperation.id);
            } else reserveCheckedCardOrder(decision);
          }
          nextPaymentType = requestedPayment === "cash" ? null : requestedPayment;
          nextCashDueMinor = requestedPayment === "cash" ? toMinorUnits(nextFinalAmount) : 0;
        } else {
        nextCardAmountMinor = 0;
        if (reservedCardOperation) {
          const previousCardAmountMinor = Number(reservedCardOperation.amount_minor || 0);
          const nextOrderMinor = toMinorUnits(nextFinalAmount);
          // Смешанной оплаты (часть картой, часть наличными) больше нет:
          // изменение карточного заказа всегда сверяется с живыми
          // лимитами — личным лимитом клиента и общим дневным остатком
          // магазина — и не может вылезти за старый карточный резерв.
          // Проверки лимитов действуют только на РОСТ суммы: уменьшение
          // заказа свободно проходит всегда (резерв уменьшается тоже).
          const isOrderGrowing = nextOrderMinor > previousCardAmountMinor;
          const personalLimitMinor = getCardGlobalSettings().max_order_minor;
          const editLimits = getCardLimitSnapshot();
          const shopRemainingMinor = Math.max(
            0,
            Number(editLimits.daily_limit_minor || 0)
              - Number(editLimits.spent_today_minor || 0)
              - Number(editLimits.reserved_minor || 0)
              + previousCardAmountMinor,
          );
          let failureMessage = null;
          if (isOrderGrowing && nextOrderMinor > personalLimitMinor) {
            failureMessage =
              `Лимит оплаты картой на один заказ — ${fromMinorUnits(personalLimitMinor).toFixed(2)} BYN. Уберите лишние товары или оплатите наличными.`;
          } else if (isOrderGrowing && nextOrderMinor > shopRemainingMinor) {
            failureMessage =
              "Дневной лимит оплаты картой исчерпан. Уберите лишние товары или оплатите наличными.";
          } else if (isOrderGrowing) {
            failureMessage =
              "Заказ больше суммы, зарезервированной картой. Оплатите заказ наличными или оформите новый в пределах лимита.";
          }
          if (failureMessage) {
            const error = new Error(failureMessage);
            error.code = "card_limit_exceeded_on_edit";
            error.payload = {
              error: "card_limit_exceeded_on_edit",
              message: failureMessage,
              personal_limit_minor: personalLimitMinor,
              order_minor: nextOrderMinor,
              reserved_minor: previousCardAmountMinor,
            };
            throw error;
          }
          nextCardAmountMinor = nextOrderMinor > 0
            ? Math.min(previousCardAmountMinor, nextOrderMinor)
            : 0;
        }
        nextCashDueMinor = Math.max(0, toMinorUnits(nextFinalAmount) - nextCardAmountMinor);
          nextPaymentType = nextCardAmountMinor > 0 ? "card" : null;
        }
        const itemChanges = buildManagerActionNote({
          previousItems,
          nextItems: orderBuild.items,
        });
        const deliveryLabel = (value) => value === "delivery" ? "Яндекс Доставка" : "самовывоз";
        const paymentLabel = (value) => value === "bank_transfer" ? "доставка" : value === "card" ? "картой" : "наличными";
        const nextManagerActionNote = [
          delivery_type !== order.delivery_type ? `получение: ${deliveryLabel(order.delivery_type)} → ${deliveryLabel(delivery_type)}` : null,
          requestedPayment !== existingPayment ? `оплата: ${paymentLabel(existingPayment)} → ${paymentLabel(requestedPayment)}` : null,
          itemChanges === "Клиент обновил заказ" ? null : itemChanges,
        ].filter(Boolean).join("; ") || "Клиент обновил заказ";

        if (reservedCardOperation && updated_payment_method === undefined) {
          if (nextCardAmountMinor > 0) {
            db.prepare(`
              UPDATE card_payment_operations
              SET amount_minor = ?
              WHERE order_id = ? AND operation_type = 'order' AND operation_status = 'reserved'
            `).run(nextCardAmountMinor, id);
          } else {
            reverseCardOrder(id);
          }
        }
        db.prepare("DELETE FROM order_items WHERE order_id = ?").run(id);

        const updatedItemStmt = db.prepare(`
          INSERT INTO order_items (
            id, order_id, product_id, product_title, group_name, base_product_title, base_product_id, variant_id, variant_name, quantity,
            price_per_unit, base_price_per_unit, catalog_discount_per_unit,
            cost_per_unit, manual_discount_amount, discount_amount, total_price, total_cost,
            lot_id, lot_instance_id, lot_title, lot_step_id, lot_cashback_accrual, lot_cashback_redemption, lot_cashback_level_progress
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        for (const item of orderBuild.items) {
          updatedItemStmt.run(
            item.id,
            id,
            item.product_id,
            item.product_title,
            item.group_name,
            item.base_product_title,
            item.base_product_id,
            item.variant_id || null,
            item.variant_name,
            item.quantity,
            item.price_per_unit,
            item.base_price_per_unit,
            item.catalog_discount_per_unit,
            item.cost_per_unit,
            item.manual_discount_amount,
            item.discount_amount,
            item.total_price,
            item.total_cost,
            item.lot_id || null,
            item.lot_instance_id || null,
            item.lot_title || null,
            item.lot_step_id || null,
            item.lot_cashback_accrual !== undefined ? item.lot_cashback_accrual : 1,
            item.lot_cashback_redemption !== undefined ? item.lot_cashback_redemption : 1,
            item.lot_cashback_level_progress !== undefined ? item.lot_cashback_level_progress : 1,
          );
        }

        deductStockForOrderItems(repricedItems);
        invalidatePublicLotsCache();

        db.prepare(
          `
          UPDATE orders
          SET status = 'new',
              previous_status = ?,
              delivery_type = ?,
              delivery_address = ?,
              notes = ?,
              phone = ?,
              telegram_username = ?,
              total_amount = ?,
              discount_amount = ?,
              discount_percent = ?,
              bad_weather_discount_amount = ?,
              final_amount = ?,
              profit = ?,
              needs_manager_action = 1,
              manager_action_type = 'modified',
              manager_action_note = ?,
              manager_action_resolved_at = NULL,
              is_wholesale = ?,
              wholesale_tier_id = ?,
              wholesale_tier_label = ?,
              wholesale_min_amount = ?,
              wholesale_min_quantity = ?,
              payment_type = ?,
              card_amount_minor = ?,
              cash_due_minor = ?,
              cashback_redeemed_minor = ?,
              stock_deducted = 1,
              cancelled_at = NULL,
              updated_at = DATETIME('now')
          WHERE id = ?
        `,
        ).run(
          statusBeforePhysicalAssembly,
          delivery_type,
          delivery_type === "delivery" ? delivery_address || null : null,
          notes || null,
          delivery_type === "delivery" ? phone || null : null,
          normalizedUsername,
          orderBuild.totalAmount,
          manualOrderDiscount,
          manualOrderPercent,
          nextBadWeatherDiscount,
          nextFinalAmount,
          nextProfit,
          nextManagerActionNote,
          wholesaleContext ? 1 : 0,
          wholesaleContext?.tier?.id || null,
          wholesaleContext?.tier?.label || null,
          wholesaleContext?.tier
            ? Number(wholesaleContext.tier.minOrderAmount || 0)
            : null,
          // Снапшот применённого минимума (с персональным override).
          wholesaleContext
            ? Number(
                wholesaleContext.effectiveMinQuantity
                  ?? wholesaleContext.tier?.minOrderQuantity
                  ?? 0,
              ) || null
            : null,
          nextPaymentType,
          nextCardAmountMinor,
          nextCashDueMinor,
          toMinorUnits(nextCashbackRedeem),
          id,
        );

        if (order.customer_id) {
          db.prepare(
            `
            UPDATE customers
            SET telegram_username = ?,
                first_name = COALESCE(?, first_name),
                last_name = COALESCE(?, last_name),
                phone = COALESCE(?, phone),
                updated_at = DATETIME('now')
            WHERE id = ?
          `,
          ).run(
            normalizedUsername,
            req.telegramAuth?.firstName || first_name || null,
            req.telegramAuth?.lastName || last_name || null,
            delivery_type === "delivery" ? phone || null : null,
            order.customer_id,
          );
        }

        if (nextCashbackRedeem > 0 && order.customer_id) {
          redeemForOrder({
            orderId: id,
            customerId: order.customer_id,
            redemptionByn: nextCashbackRedeem,
          });
        }
        // A changed order starts a new cycle, invalidating in-flight notifications
        // that contain the previous amount, delivery method or pickup code.
        restartPickupCellAssignmentCycle(id, "modified_by_customer");
        recordOrderStatusChange(id, auditBefore.order.status, "new", "Клиент изменил заказ");
        recordOrderAudit(db, {
          orderId: id, before: auditBefore,
          actor: verifiedRequestAuditActor(req), source: "miniapp.modify",
        });
      });

      tx.immediate();

      void autoNotifyOrderCancelledByCustomer({ orderId: id }).catch((notifyError) => {
        console.error("[public] Cancel by customer auto-notify error:", notifyError);
      });

      return res.json({
        success: true,
        order_id: id,
        unchanged,
        payment_type: nextPaymentType || "cash",
        card_amount_minor: nextCardAmountMinor,
        cash_due_minor: nextCashDueMinor,
      });
    } catch (error) {
      const errorCode = String(error.code || error.message || "");
      if (error.payload?.error === "min_delivery_amount_not_met") {
        return res.status(400).json(error.payload);
      }
      if (error.payload?.error === "wholesale_min_not_met") {
        return res.status(400).json(error.payload);
      }
      if (error.payload?.error === "discount_blocked") {
        return res.status(403).json(error.payload);
      }
      if (CASHBACK_ERROR_CODES.has(errorCode)) {
        return res.status(400).json(cashbackErrorPayload(errorCode, error.payload));
      }
      if (errorCode === "discount_blocked") {
        return res.status(403).json({
          error: "discount_blocked",
          message: error.userMessage || "Кэшбэк временно заморожен: списание недоступно",
        });
      }
      if (errorCode === "price_changed") return res.status(409).json({ error: errorCode, message: error.message });
      if (
        errorCode === "order_not_modifiable"
      ) {
        return res.status(409).json({
          error: errorCode,
          message: "Заказ уже изменился и больше не может быть отредактирован. Обновите страницу.",
        });
      }
      if (
        errorCode === "invalid_item_quantity" ||
        errorCode === "duplicate_order_item" ||
        errorCode === "variant_required" ||
        errorCode === "variant_product_mismatch" ||
        errorCode === "telegram_username_required" ||
        errorCode === "telegram_username_not_verified" ||
        errorCode === "wholesale_price_unavailable" ||
        errorCode === "card_limit_exceeded_on_edit"
      ) {
        if (error.payload?.error === "card_limit_exceeded_on_edit") {
          return res.status(400).json(error.payload);
        }
        return res.status(400).json({
          error: errorCode,
          message: error.userMessage || error.message || errorCode,
        });
      }
      console.error("[public] Modify by customer error:", error);
      return res.status(500).json({
        error: "modify_failed",
        message: error.message || "Не удалось изменить заказ",
      });
    }
  },
);

publicRouter.post(
  "/api/orders",
  publicMiniAppMutationLimiter,
  requireMiniAppAccess,
  async (req, res) => {
    try {
      const {
        telegram_username,
        first_name,
        last_name,
        phone,
        delivery_type = "pickup",
        delivery_address,
        notes,
        items = [],
        lots = [],
        accepted_agreement_ids,
        inviter_username,
        payment_method = "cash",
      } = req.body || {};

      if (!["pickup", "delivery"].includes(delivery_type)) return res.status(400).json({ error: "invalid_delivery_type" });
      if (!["cash", "card", "bank_transfer"].includes(payment_method)) {
        return res.status(400).json({ error: "invalid_payment_method" });
      }
      if ((delivery_type === "delivery") !== (payment_method === "bank_transfer")) {
        return res.status(400).json({ error: "invalid_payment_method" });
      }
      if (delivery_type === "delivery" && !String(delivery_address || "").trim()) {
        return res.status(400).json({
          error: "delivery_address_required",
          message: "Введите улицу и дом для доставки",
        });
      }
      const hasRegularItemsOnCreate = Array.isArray(items) && items.length > 0;
      const hasLotItemsOnCreate = Array.isArray(lots) && lots.length > 0;
      if (!hasRegularItemsOnCreate && !hasLotItemsOnCreate) {
        return res
          .status(400)
          .json({ error: "items_required", message: "Товары обязательны" });
      }

      const verifiedTelegramUsername = await resolveVerifiedOrderUsername(
        req.telegramAuth,
        telegram_username,
      );

      if (!verifiedTelegramUsername) {
        return res.status(400).json({
          error: "telegram_username_required",
          message: "Укажите Telegram username",
        });
      }

      if (!/^[a-zA-Z0-9_]{5,32}$/.test(verifiedTelegramUsername)) {
        return res.status(400).json({
          error: "telegram_username_invalid",
          message: "Username должен содержать от 5 до 32 символов",
        });
      }

      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      if (req.telegramAuth?.verified) {
        activatePendingStaffAccess({
          telegramId,
          telegramUsername: verifiedTelegramUsername,
          firstName: req.telegramAuth?.firstName || first_name || null,
          lastName: req.telegramAuth?.lastName || last_name || null,
        });
      }
      const existingActiveOrder = findOwnedActiveOrder({
        telegramId,
        telegramUsername: verifiedTelegramUsername,
      });

      if (existingActiveOrder) {
        const existingPickupCell = getActivePickupCellAssignment(existingActiveOrder.id);
        return res.status(409).json({
          error: "active_order_exists",
          message: "У вас уже есть активный заказ. Его можно только изменить или отменить.",
          order_id: existingActiveOrder.id,
          order_number: existingPickupCell?.cell_number ?? null,
        });
      }

      // Блокировка клиента — отказываем в новом заказе.
      // Сначала pending (превентивный бан по @username, клиент ещё не в БД),
      // потом активный блок по telegram_id (если клиент уже есть).
      //
      // Важно: эта проверка идёт ПОСЛЕ existingActiveOrder. Это намеренно —
      // согласно ТЗ активные заказы заблокированного клиента должны выдаваться
      // как обычно. Если у заблокированного есть активный заказ, он получит
      // 409 active_order_exists вместо 403 customer_blocked — экран блокировки
      // он всё равно увидит при следующем входе через /check-blocks (он же
      // вызывается в App.vue:onMounted).
      const pendingBan = getPendingBanForUsername(verifiedTelegramUsername);
      if (pendingBan) {
        return res.status(403).json({
          error: "customer_blocked",
          block: serializeBlock(pendingBan, "pending"),
        });
      }
      const activeBlock = getActiveBlockForTelegramId(telegramId);
      if (activeBlock) {
        return res.status(403).json({
          error: "customer_blocked",
          block: serializeBlock(activeBlock, "active"),
        });
      }

      const wholesaleContext = resolveWholesaleContextOrSendError(req, res);
      if (!wholesaleContext && res.headersSent) {
        return;
      }

      const preflightCustomerId = resolveCustomerIdFromVerifiedAuth(req);
      // Заморозка кэшбэка: новый заказ можно оформить без списания кэшбэка.
      // Проверка и здесь, и внутри транзакции ниже — заблокировать могут
      // между preflight и INSERT.
      const discountBlockStatus = resolveDiscountBlockForRequest(req);
      if (discountBlockStatus.blocked && requestUsesDiscountPrivileges({ cashbackRedeemByn: req.body?.cashback_redeem_byn })) {
        return res.status(403).json(discountBlockedError(discountBlockStatus));
      }
      const runBusinessPreflight = () => validatePublicOrderPreflight({
        items: Array.isArray(items) ? items : [],
        lots: Array.isArray(lots) ? lots : [],
        customerId: preflightCustomerId,
        wholesaleContext,
        deliveryType: delivery_type,
        discountBlocked: discountBlockStatus.blocked,
      });

      // Ошибки товара, остатков, скидок и оптового минимума должны вернуться
      // раньше проверки пригласившего и никогда не расходовать попытку.
      db.transaction(runBusinessPreflight).immediate();

      const referralStatus = getReferralAuthorizationStatus(telegramId);
      if (referralStatus.blocked) {
        const block = getActiveBlockForTelegramId(telegramId);
        return res.status(403).json({
          error: "customer_blocked",
          message: "Авторизация не пройдена",
          block: serializeBlock(block, "active"),
          attempts_used: referralStatus.attempts_used,
          attempts_remaining: 0,
        });
      }
      const sendReferralFailure = (inspected) => {
        const nextStatus = db.transaction(() => {
          runBusinessPreflight();
          return recordReferralOutcome({
            identity: {
              telegramId,
              telegramUsername: verifiedTelegramUsername,
              firstName: req.telegramAuth?.firstName || first_name || null,
              lastName: req.telegramAuth?.lastName || last_name || null,
            },
            rawUsername: inviter_username,
            result: inspected,
          });
        }).immediate();
        if (nextStatus.customer_blocked) {
          const block = getActiveBlockForTelegramId(telegramId);
          return res.status(403).json({
            error: "customer_blocked",
            block: serializeBlock(block, "active"),
            attempts_used: nextStatus.attempts_used,
            attempts_remaining: nextStatus.attempts_remaining,
          });
        }
        if (nextStatus.blocked) {
          const block = getActiveBlockForTelegramId(telegramId);
          return res.status(403).json({
            error: "customer_blocked",
            message: "Авторизация не пройдена",
            block: serializeBlock(block, "active"),
            attempts_used: REFERRAL_MAX_ATTEMPTS,
            attempts_remaining: 0,
          });
        }
        const messages = {
          referral_username_invalid: "Проверьте username пригласившего",
          referral_inviter_not_eligible: "Пользователь не найден или ещё не забирал заказ",
          referral_self_invite: "Нельзя указать самого себя",
          referral_inviter_blocked: "Пользователь заблокирован и не может быть пригласившим",
          referral_inviter_forbidden: "Данный пользователь не может приглашать новых людей",
          referral_inviter_reserved: "Данный пользователь не может приглашать новых людей",
          referral_username_ambiguous: "Не удалось однозначно проверить username. Напишите менеджеру",
        };
        return res.status(422).json({
          error: inspected.code,
          message: messages[inspected.code] || "Не удалось проверить пригласившего",
          attempts_used: nextStatus.attempts_used,
          attempts_remaining: nextStatus.attempts_remaining,
        });
      };
      if (referralStatus.required) {
        if (typeof inviter_username !== "string" || !inviter_username.trim()) {
          return res.status(428).json({
            error: "referral_authorization_required",
            message: "Укажите username пригласившего",
            attempts_used: referralStatus.attempts_used,
            attempts_remaining: referralStatus.attempts_remaining,
          });
        }

        const inspected = inspectInviter({
          telegramId,
          telegramUsername: verifiedTelegramUsername,
          rawUsername: inviter_username,
        });
        if (!inspected.ok) {
          return sendReferralFailure(inspected);
        }
      }

      const tx = db.transaction(() => {
        const acceptedAgreementsSnapshot = null;

        // Повторная проверка уже под write-lock: параллельный запрос мог
        // успеть создать заказ между внешней проверкой и транзакцией.
        const concurrentActiveOrder = findOwnedActiveOrder({
          telegramId,
          telegramUsername: verifiedTelegramUsername,
        });
        if (concurrentActiveOrder) {
          return {
            activeOrderConflict: {
              id: concurrentActiveOrder.id,
              order_number: concurrentActiveOrder.order_number,
            },
          };
        }

        // Проверяем пригласившего повторно уже под write-lock. Менеджер мог
        // успеть заблокировать его или запретить приглашения между запросами.
        const finalReferralStatus = getReferralAuthorizationStatus(telegramId);
        if (finalReferralStatus.blocked) {
          return { referralBlocked: true };
        }
        if (
          finalReferralStatus.required &&
          (typeof inviter_username !== "string" || !inviter_username.trim())
        ) {
          return { referralRequired: finalReferralStatus };
        }
        let transactionInviter = null;
        if (finalReferralStatus.required) {
          transactionInviter = inspectInviter({
            telegramId,
            telegramUsername: verifiedTelegramUsername,
            rawUsername: inviter_username,
          });
          if (!transactionInviter.ok) {
            return { referralViolation: transactionInviter };
          }
        }

        const resolvedCustomerId = upsertPublicCustomer({
          telegramId,
          telegramUsername: verifiedTelegramUsername || null,
          firstName: req.telegramAuth?.firstName || first_name || null,
          lastName: req.telegramAuth?.lastName || last_name || null,
          phone: phone || null,
        });

        // Эффективный минимум с персональным override — для снапшота заказа.
        if (wholesaleContext) {
          attachWholesaleCustomerContext(wholesaleContext, {
            customerId: resolvedCustomerId || null,
          });
        }

        const createdOrderId = generateId("order");
        const createdOrderNumber = getNextNumber("orders", "order_number");
        // Повторная проверка заморозки внутри транзакции: блокировка могла
        // быть установлена между preflight и INSERT.
        const txDiscountBlock = resolveDiscountBlockForRequest(req);
        if (txDiscountBlock.blocked && requestUsesDiscountPrivileges({ cashbackRedeemByn: req.body?.cashback_redeem_byn })) {
          const error = new Error("Кэшбэк временно заморожен: списание недоступно");
          error.code = "discount_blocked";
          error.payload = discountBlockedError(txDiscountBlock);
          throw error;
        }
        const orderBuild = buildPublicOrderItems({
          items: Array.isArray(items) ? items : [],
          lots: Array.isArray(lots) ? lots : [],
          customerId: resolvedCustomerId,
          wholesaleContext,
          discountBlocked: txDiscountBlock.blocked,
        });

        const wholesaleMinError = validateWholesaleMinimum(
          orderBuild,
          wholesaleContext,
          { customerId: resolvedCustomerId || null },
        );
        if (wholesaleMinError) {
          const error = new Error(wholesaleMinError.message);
          error.code = wholesaleMinError.error;
          error.payload = wholesaleMinError;
          throw error;
        }

        const badWeatherSettingsOnCreate = getBadWeatherSettings();
        const createdBadWeatherDiscount = BAD_WEATHER_FEATURE_ENABLED && !wholesaleContext && badWeatherSettingsOnCreate.enabled
          ? calculateBadWeatherDiscount(orderBuild.totalAmount, badWeatherSettingsOnCreate.tiers)
          : 0;
        const createdFinalAmount = Math.max(
          0,
          roundMoney(orderBuild.totalAmount - orderBuild.totalLoyaltyDiscount - createdBadWeatherDiscount),
        );

        // Кэшбэк: списание кратное 1 BYN, в пределах баланса и лимита % от заказа.
        // Опт — кэшбэк не списываем. Заморозка блокирует.
        let createdCashbackRedeem = 0;
        const requestedCashbackRedeem = Number(req.body?.cashback_redeem_byn || 0);
        // No-op for logging removal
        if (requestedCashbackRedeem > 0 && resolvedCustomerId && !wholesaleContext) {
          const eligibleRedeemTotal = Math.max(0, roundMoney(createdFinalAmount - Number(orderBuild.nonRedeemableLotsAmount || 0)));
          const check = validateRedemption({
            customerId: resolvedCustomerId,
            redemptionByn: requestedCashbackRedeem,
            orderTotalByn: eligibleRedeemTotal,
          });
          if (!check.ok) {
            const error = new Error("Недействительное списание кэшбэка");
            error.code = check.error;
            error.payload = check;
            throw error;
          }
          createdCashbackRedeem = requestedCashbackRedeem;
        }

        const createdFinalWithCashback = Math.max(
          0,
          roundMoney(createdFinalAmount - createdCashbackRedeem),
        );
        const createdProfit = createdFinalWithCashback - orderBuild.totalCost;
        let cardPayment = {
          cardAmountMinor: 0,
          cashDueMinor: payment_method === "bank_transfer" ? 0 : toMinorUnits(createdFinalWithCashback),
        };
        if (payment_method === "card") {
          const decision = checkCardOrder({
            orderId: createdOrderId,
            telegramId,
            telegramUsername: verifiedTelegramUsername,
            amountMinor: toMinorUnits(createdFinalWithCashback),
          });
          if (!decision.ok) {
            const error = new Error(decision.reason || "card_payment_unavailable");
            error.code = decision.reason || "card_payment_unavailable";
            error.cardPaymentError = decision;
            throw error;
          }
          cardPayment = decision;
        }

        db.prepare(
          `
          INSERT INTO orders (
            id, order_number, customer_id, status, delivery_type, delivery_address,
            total_amount, discount_amount, discount_percent, bad_weather_discount_amount, final_amount, profit, notes, phone, telegram_username,
            is_wholesale, wholesale_tier_id, wholesale_tier_label, wholesale_min_amount, wholesale_min_quantity,
            accepted_agreements, payment_type, card_amount_minor, cash_due_minor, cashback_redeemed_minor, stock_deducted
          ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1
          )
        `,
        ).run(
          createdOrderId,
          createdOrderNumber,
          resolvedCustomerId,
          "new",
          delivery_type,
          delivery_type === "delivery" ? delivery_address || null : null,
          orderBuild.totalAmount,
          0,
          0,
          createdBadWeatherDiscount,
          createdFinalWithCashback,
          createdProfit,
          notes || null,
          delivery_type === "delivery" ? phone || null : null,
          verifiedTelegramUsername || null,
          wholesaleContext ? 1 : 0,
          wholesaleContext?.tier?.id || null,
          wholesaleContext?.tier?.label || null,
          wholesaleContext?.tier
            ? Number(wholesaleContext.tier.minOrderAmount || 0)
            : null,
          // Снапшот применённого минимума (с персональным override).
          wholesaleContext
            ? Number(
                wholesaleContext.effectiveMinQuantity
                  ?? wholesaleContext.tier?.minOrderQuantity
                  ?? 0,
              ) || null
            : null,
          acceptedAgreementsSnapshot,
          payment_method === "cash" ? null : payment_method,
          cardPayment.cardAmountMinor,
          cardPayment.cashDueMinor,
          toMinorUnits(createdCashbackRedeem),
        );

        if (payment_method === "card") {
          reserveCheckedCardOrder(cardPayment);
        }

        if (transactionInviter?.ok) {
          markReferralAuthorized({
            customerId: resolvedCustomerId,
            telegramId,
            inviter: transactionInviter.inviter,
            submittedUsername: inviter_username,
            orderId: createdOrderId,
          });
        } else if (!isReferralAuthorizationEnabled()) {
          authorizeCustomerWithoutReferral(resolvedCustomerId, "feature_disabled");
        }
        attachFirstOrderToReferral(resolvedCustomerId, createdOrderId);

        const createdItemStmt = db.prepare(`
          INSERT INTO order_items (
            id, order_id, product_id, product_title, group_name, base_product_title, base_product_id, variant_id, variant_name, quantity,
            price_per_unit, base_price_per_unit, catalog_discount_per_unit,
            cost_per_unit, manual_discount_amount, discount_amount, total_price, total_cost,
            lot_id, lot_instance_id, lot_title, lot_step_id, lot_cashback_accrual, lot_cashback_redemption, lot_cashback_level_progress
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        for (const item of orderBuild.items) {
          createdItemStmt.run(
            item.id,
            createdOrderId,
            item.product_id,
            item.product_title,
            item.group_name,
            item.base_product_title,
            item.base_product_id,
            item.variant_id || null,
            item.variant_name,
            item.quantity,
            item.price_per_unit,
            item.base_price_per_unit,
            item.catalog_discount_per_unit,
            item.cost_per_unit,
            item.manual_discount_amount,
            item.discount_amount,
            item.total_price,
            item.total_cost,
            item.lot_id || null,
            item.lot_instance_id || null,
            item.lot_title || null,
            item.lot_step_id || null,
            item.lot_cashback_accrual !== undefined ? item.lot_cashback_accrual : 1,
            item.lot_cashback_redemption !== undefined ? item.lot_cashback_redemption : 1,
            item.lot_cashback_level_progress !== undefined ? item.lot_cashback_level_progress : 1,
          );
        }

        // Резервируем и списываем остаток сразу в момент создания заказа
        deductStockForOrderItems(orderBuild.items);
        invalidatePublicLotsCache();

        if (createdCashbackRedeem > 0 && resolvedCustomerId) {
          redeemForOrder({
            orderId: createdOrderId,
            customerId: resolvedCustomerId,
            redemptionByn: createdCashbackRedeem,
          });
        }

        if (resolvedCustomerId) {
          db.prepare(
            `
            UPDATE customers
            SET total_orders = total_orders + 1,
                total_spent = total_spent + ?,
                last_order_at = DATETIME('now'),
                updated_at = DATETIME('now')
            WHERE id = ?
          `,
          ).run(createdFinalAmount, resolvedCustomerId);
        }

        const pickupCell = assignLowestAvailablePickupCell(createdOrderId);
        recordOrderAudit(db, {
          orderId: createdOrderId, before: null,
          actor: verifiedRequestAuditActor(req), source: "miniapp.create",
        });

        return {
          orderId: createdOrderId,
          orderNumber: createdOrderNumber,
          pickupCellNumber: pickupCell.cell_number,
        };
      });

      const created = tx.immediate();
      // Sentinel из транзакции: если активировалось новое соглашение между
      // preliminary-проверкой и началом tx — возвращаем 400 с актуальным
      // missing[].
      if (created?.agreementsViolation) {
        return res.status(400).json({
          error: "agreements_required",
          message: "Подтвердите согласие для оформления заказа",
          missing: created.agreementsViolation,
        });
      }
      if (created?.activeOrderConflict) {
        const conflictPickupCell = getActivePickupCellAssignment(
          created.activeOrderConflict.id,
        );
        return res.status(409).json({
          error: "active_order_exists",
          message: "У вас уже есть активный заказ. Его можно только изменить или отменить.",
          order_id: created.activeOrderConflict.id,
          order_number: conflictPickupCell?.cell_number ?? null,
        });
      }
      if (created?.referralBlocked) {
        const block = getActiveBlockForTelegramId(telegramId);
        const latestStatus = getReferralAuthorizationStatus(telegramId);
        return res.status(403).json({
          error: "customer_blocked",
          message: "Авторизация не пройдена",
          block: serializeBlock(block, "active"),
          attempts_used: latestStatus.attempts_used,
          attempts_remaining: 0,
        });
      }
      if (created?.referralRequired) {
        return res.status(428).json({
          error: "referral_authorization_required",
          message: "Укажите username пригласившего",
          attempts_used: created.referralRequired.attempts_used,
          attempts_remaining: created.referralRequired.attempts_remaining,
        });
      }
      if (created?.referralViolation) {
        return sendReferralFailure(created.referralViolation);
      }
      setImmediate(() => {
        void autoNotifyOrderAcceptedAfterRecipientWarmup({ orderId: created.orderId }).catch((notifyErr) => {
          console.error("[public] deferred order-accepted notify error:", notifyErr);
        });
      });

      return res.json({
        success: true,
        order_id: created.orderId,
        order_number: created.pickupCellNumber,
        pickup_cell_number: created.pickupCellNumber,
      });
    } catch (error) {
      if (error.cardPaymentError) {
        const denied = error.cardPaymentError;
        if (denied.reason === "card_payment_not_allowed") {
          return res.status(403).json({
            error: denied.reason,
            message: "Оплата картой недоступна для вашего аккаунта. Вы можете оформить этот заказ за наличные.",
          });
        }
        if (denied.reason === "active_card_order_exists") {
          return res.status(409).json({
            error: denied.reason,
            message: "У вас уже есть активный заказ с оплатой картой. Дождитесь его выдачи или оформите новый за наличные.",
          });
        }
        if (denied.reason === "personal_limit_exceeded") {
          return res.status(409).json({
            error: denied.reason,
            message: `Лимит оплаты картой на один заказ — ${(denied.personalLimitMinor / 100).toFixed(2)} BYN. Сумма заказа — ${(denied.orderAmountMinor / 100).toFixed(2)} BYN.`,
            personal_limit_minor: denied.personalLimitMinor,
            order_amount_minor: denied.orderAmountMinor,
          });
        }
        if (denied.reason === "personal_cooldown") {
          const untilFormatted = formatCardCooldownMinsk(denied.cooldownUntil);
          return res.status(409).json({
            error: denied.reason,
            message: untilFormatted
              ? `Оплата картой будет доступна после ${untilFormatted}.`
              : "Оплата картой временно на паузе.",
            cooldown_until: denied.cooldownUntil,
          });
        }
        return res.status(409).json({
          error: denied.reason || "daily_limit_exhausted",
          message: "Лимит оплаты по карте на сегодня уже занят другим заказом. Вы можете оформить этот заказ только за наличные.",
        });
      }
      const errorCode = String(error.code || error.message || "");
      if (error.payload?.error === "agreements_required") {
        return res.status(400).json(error.payload);
      }
      if (error.payload?.error === "min_delivery_amount_not_met") {
        return res.status(400).json(error.payload);
      }
      if (error.payload?.error === "wholesale_min_not_met") {
        return res.status(400).json(error.payload);
      }
      if (error.payload?.error === "discount_blocked") {
        return res.status(403).json(error.payload);
      }
      if (CASHBACK_ERROR_CODES.has(errorCode)) {
        return res.status(400).json(cashbackErrorPayload(errorCode, error.payload));
      }
      if (errorCode === "pickup_cells_full") {
        return res.status(409).json({
          error: "pickup_cells_full",
          message: "Свободных мест для заказов нет. Попробуйте позже.",
        });
      }
      if (errorCode === "discount_blocked") {
        return res.status(403).json({
          error: "discount_blocked",
          message: error.userMessage || "Кэшбэк временно заморожен: списание недоступно",
        });
      }
      if (
        errorCode === "invalid_item_quantity" ||
        errorCode === "duplicate_order_item" ||
        errorCode === "variant_required" ||
        errorCode === "variant_product_mismatch" ||
        errorCode === "telegram_username_required" ||
        errorCode === "telegram_username_not_verified" ||
        errorCode === "wholesale_price_unavailable"
      ) {
        return res.status(400).json({
          error: errorCode,
          message: error.userMessage || error.message || errorCode,
        });
      }
      console.error("[public] Create order error:", error);
      const status = Number(error?.status);
      if (Number.isInteger(status) && status >= 400 && status < 500) {
        return res.status(status).json({
          error: error.code || "validation_error",
          message: error.message || "Не удалось создать заказ",
        });
      }
      return res.status(500).json({
        error: "create_failed",
        message: error.message || "Не удалось создать заказ",
      });
    }
  },
);

// ===== Избранное клиента (мини-апп) =====
// Одна запись — товар или конкретный вкус/вариант. Список отдаётся без
// фильтра наличия: закончившийся товар клиент должен видеть в избранном.

function validateFavoriteTarget({ productId, variantId }) {
  const product = db
    .prepare(
      "SELECT id, groupId, has_variants AS hasVariants, priceRub, stock FROM products WHERE id = ?",
    )
    .get(productId);
  if (!product) {
    return { error: "product_not_found" };
  }
  if (variantId) {
    const variant = db
      .prepare("SELECT id, product_id, name, stock FROM product_variants WHERE id = ?")
      .get(variantId);
    if (!variant || variant.product_id !== productId) {
      return { error: "variant_not_found" };
    }
  } else if (Number(product.hasVariants || 0) === 1) {
    // У товара есть вкусы — звёздочка относится к конкретному варианту.
    return { error: "variant_required" };
  }
  return { product };
}

function findCustomerFavoriteRow(customerId, productId, variantId) {
  return (
    db
      .prepare(
        `
      SELECT id FROM customer_favorites
      WHERE customer_id = ? AND product_id = ? AND variant_id IS ?
    `,
      )
      .get(customerId, productId, variantId) || null
  );
}

function resolveFavoriteDisplayPrice({ productRow, variantRow }) {
  // Розничная логика каталога: цена варианта, если задана, иначе цена товара.
  if (variantRow) {
    const raw = variantRow.priceRub;
    const n = raw != null && raw !== "" ? Number(raw) : NaN;
    if (Number.isFinite(n) && n > 0) return n;
  }
  return Number(productRow.priceRub ?? 0);
}

/**
 * Цена избранного с каталогными скидками — та же логика, что в карточке
 * товара: pickDiscountFromMaps + applyDiscountToPrice. Иначе карточка в
 * избранном и корзина показывают цену до скидки при активной акции.
 */
function resolveFavoritePricedRub({ productRow, variantRow, activeDiscounts }) {
  const base = resolveFavoriteDisplayPrice({ productRow, variantRow });
  const discount = activeDiscounts
    ? pickDiscountFromMaps(activeDiscounts, {
        variantId: variantRow?.id || null,
        productId: productRow.id,
        groupId: productRow.groupId,
      })
    : null;
  return applyDiscountToPrice(base, discount);
}

publicRouter.get(
  "/api/favorites",
  publicMiniAppReadLimiter,
  requireMiniAppAccess,
  (req, res) => {
    // Без кэша: express-ETag + HTTP-кэш WebView отдавали 304 со СТАРЫМ
    // списком после удаления — «линейки не убираются из избранного».
    res.set("Cache-Control", "no-cache, no-store, must-revalidate");
    try {
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const username = normalizeCardTelegramUsername(req.telegramAuth?.telegramUsername);
      if (!telegramId) {
        return res.status(401).json({ error: "telegram_identity_required" });
      }

      const rows = db
        .prepare(
          `
        SELECT cf.id AS favoriteId, cf.product_id AS productId, cf.variant_id AS variantId,
               cf.created_at AS createdAt, cf.added_group_id AS addedGroupId,
               cf.group_position AS groupPosition
        FROM customer_favorites cf
        JOIN customers c ON c.id = cf.customer_id
        WHERE c.telegram_id = ?
        ORDER BY cf.created_at DESC, cf.id DESC
      `,
        )
        .all(telegramId);

      // Каталогные скидки применяются к цене так же, как в каталоге.
      const activeDiscounts = loadActiveDiscounts();

      // ОПТИМИЗАЦИЯ: батч-выборки вместо запроса на каждую запись (N+1).
      // На линейке из 40 вкусов старый код делал ~200 запросов к SQLite
      // и держал ответ сотни миллисекунд; теперь — четыре выборки всего.
      const productIds = [...new Set(rows.map((r) => r.productId))];
      const variantIds = [...new Set(rows.map((r) => r.variantId).filter(Boolean))];
      const groupIdsAll = [...new Set(rows.map((r) => r.addedGroupId).filter(Boolean))];

      const chunkArray = (arr, size = 500) => {
        const out = [];
        for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
        return out;
      };

      const productsById = new Map();
      for (const chunk of chunkArray(productIds)) {
        const placeholders = chunk.map(() => "?").join(",");
        db.prepare(`
          SELECT p.id, p.title, p.priceRub, p.stock, p.has_variants AS hasVariants,
                 p.use_category_image AS useCategoryImage, p.groupId, p.strength,
                 p.categoryId
          FROM products p WHERE p.id IN (${placeholders})
        `).all(...chunk).forEach((p) => productsById.set(p.id, p));
      }

      const variantsById = new Map();
      for (const chunk of chunkArray(variantIds)) {
        const placeholders = chunk.map(() => "?").join(",");
        db.prepare(`
          SELECT id, name, price_rub AS priceRub, stock, color_code AS colorCode
          FROM product_variants WHERE id IN (${placeholders})
        `).all(...chunk).forEach((v) => variantsById.set(v.id, v));
      }

      // Первая картинка товара (по позиции) — одной выборкой на все товары.
      const firstImageByProduct = new Map();
      for (const chunk of chunkArray(productIds)) {
        const placeholders = chunk.map(() => "?").join(",");
        db.prepare(`
          SELECT productId, url FROM product_images
          WHERE productId IN (${placeholders}) AND variant_id IS NULL
          ORDER BY position ASC
        `).all(...chunk).forEach((img) => {
          if (!firstImageByProduct.has(img.productId)) {
            firstImageByProduct.set(img.productId, img.url);
          }
        });
      }

      // Первая картинка варианта.
      const firstImageByVariant = new Map();
      for (const chunk of chunkArray(variantIds)) {
        const placeholders = chunk.map(() => "?").join(",");
        db.prepare(`
          SELECT productId, variant_id AS variantId, url FROM product_images
          WHERE variant_id IN (${placeholders})
          ORDER BY position ASC
        `).all(...chunk).forEach((img) => {
          const key = String(img.variantId);
          if (!firstImageByVariant.has(key)) {
            firstImageByVariant.set(key, img.url);
          }
        });
      }

      // Группы: имя, слаг, обложка — одна выборка.
      const groupsById = new Map();
      for (const chunk of chunkArray(groupIdsAll)) {
        const placeholders = chunk.map(() => "?").join(",");
        db.prepare(`
          SELECT id, name, slug, cover_image AS coverImage
          FROM category_groups WHERE id IN (${placeholders})
        `).all(...chunk).forEach((g) => groupsById.set(g.id, g));
      }

      const items = rows.map((row) => {
        const productRow = productsById.get(row.productId);

        if (!productRow) {
          return {
            product_id: row.productId,
            variant_id: row.variantId,
            created_at: row.createdAt,
            deleted: true,
            title: null,
            variant_name: null,
            priceRub: null,
            image: null,
            in_stock: false,
          };
        }

        const variantRow = row.variantId ? variantsById.get(row.variantId) ?? null : null;
        const variantName = variantRow?.name ?? null;

        // Остаток по той же логике каталога: вариант — своим stock,
        // товар без вариантов — stock товара; NULL = неограниченно.
        let inStock;
        let stock;
        if (row.variantId) {
          stock = variantRow ? (typeof variantRow.stock === "number" ? variantRow.stock : null) : 0;
          inStock = variantRow ? (stock === null ? true : stock > 0) : false;
        } else {
          stock = typeof productRow.stock === "number" ? productRow.stock : null;
          inStock = stock === null ? true : stock > 0;
        }

        // Лёгкие картинки: у товаров-вкусов и вариантов — прямые URL
        // файлов; товары с useCategoryImage показывают обложку линейки.
        // Обложку отдаём URL-ом cover-роута (тот режет в webp-миниатюру
        // и кэширует), а НЕ base64 из БД: на линейке из сотен вкусов
        // base64-обложка (159 КБ) на каждый item раздувала ответ до
        // 100+ МБ и вешала страницу избранного.
        let image = null;
        if (row.variantId && variantRow) {
          image = firstImageByVariant.get(String(row.variantId)) ?? null;
        }
        if (!image) {
          image = firstImageByProduct.get(row.productId) ?? null;
        }
        if (!image && productRow.useCategoryImage) {
          const groupIdForImage = row.addedGroupId || productRow.groupId || null;
          if (groupIdForImage) {
            image = `/api/category-groups/${encodeURIComponent(groupIdForImage)}/cover`;
          }
          if (!image && productRow.categoryId) {
            image = `/api/categories/${encodeURIComponent(productRow.categoryId)}/cover`;
          }
        }

        // Группа для сердец линеек: запись, добавленная через группу
        // (в т.ч. родительскую с товарами в подгруппах), помечена ею;
        // записи с отдельного товара — группа самого товара.
        const groupId = row.addedGroupId || productRow.groupId || null;
        const groupName = groupId ? groupsById.get(groupId)?.name ?? null : null;

        return {
          product_id: row.productId,
          variant_id: row.variantId,
          created_at: row.createdAt,
          deleted: false,
          title: productRow.title,
          group_id: groupId,
          group_name: groupName,
          group_position: row.groupPosition ?? null,
          variant_name: variantName,
          strength: productRow.strength ?? null,
          priceRub: resolveFavoritePricedRub({ productRow, variantRow, activeDiscounts }),
          image,
          stock,
          in_stock: inStock,
        };
      });

      // Избранное линейками: записи группируются по группе добавления
      // (added_group_id). Вкусы/товары не в наличии ВНУТРИ группы не
      // показываем (как в каталоге); если живых вкусов нет — группа
      // остаётся карточкой «Нет в наличии» внизу списка.
      const groupsMap = new Map();
      for (const item of items) {
        const gid = item.group_id;
        if (!gid) continue;
        if (!groupsMap.has(gid)) {
          const groupRow = groupsById.get(gid);
          groupsMap.set(gid, {
            group_id: gid,
            group_name: item.group_name || groupRow?.name || null,
            group_slug: groupRow?.slug ?? null,
            // Обложка — URL cover-роута (webp-миниатюра с кэшем),
            // не base64 из БД: см. комментарий в items-сериализации.
            group_cover: groupRow ? `/api/category-groups/${encodeURIComponent(gid)}/cover` : null,
            group_position: item.group_position ?? null,
            group_unavailable: false,
            total_count: 0,
            items: [],
          });
        }
        const group = groupsMap.get(gid);
        group.total_count++;
        // Позиция группы: минимальная позиция её записей (все записи
        // одной группы ставятся одним пакетом с одной позицией).
        if (item.group_position != null) {
          if (group.group_position == null || item.group_position < group.group_position) {
            group.group_position = item.group_position;
          }
        }
        // Недоступные вкусы не отдаём — только в счётчике.
        if (!item.deleted && item.in_stock) {
          group.items.push(item);
        }
      }

      // Группа без единого живого вкуса: карточка с «Нет в наличии».
      for (const group of groupsMap.values()) {
        group.group_unavailable = group.items.length === 0;
      }

      const groups = [...groupsMap.values()].sort((a, b) => {
        // Доступные — выше недоступных.
        if (a.group_unavailable !== b.group_unavailable) {
          return a.group_unavailable ? 1 : -1;
        }
        // Ручной порядок (drag-n-drop); NULL — по времени добавления.
        const pa = a.group_position;
        const pb = b.group_position;
        if (pa != null && pb != null && pa !== pb) return pa - pb;
        if (pa != null && pb == null) return -1;
        if (pa == null && pb != null) return 1;
        return 0;
      });

      // Позиции без группы (старые поштучные записи): каждой — своя
      // мини-карточка; недоступные тоже не показываем.
      const ungrouped = items.filter((item) => !item.group_id && item.in_stock && !item.deleted);

      return res.json({ items, groups, ungrouped });
    } catch (error) {
      console.error("[public] List favorites error:", error);
      return res.status(500).json({ error: "favorites_failed" });
    }
  },
);

/**
 * Собирает цели избранного для пакетного добавления.
 * - Один товар: { product_id, variant_id }.
 * - Список: { items: [{ product_id, variant_id }, ...] }.
 * - Вся линейка: { group_id } — каждый вкус/вариант каждого товара
 *   группы становится отдельной записью (у товаров без вариантов —
 *   запись товара).
 */
/**
 * Группа со всеми вложенными подгруппами: для групповых операций
 * избранного (добавить/убрать линейку целиком).
 */
function collectGroupTreeIds(groupId) {
  const groupIds = [groupId];
  let cursor = 0;
  while (cursor < groupIds.length) {
    const children = db
      .prepare("SELECT id FROM category_groups WHERE parent_group_id = ?")
      .all(groupIds[cursor]);
    for (const child of children) {
      if (!groupIds.includes(child.id)) groupIds.push(child.id);
    }
    cursor++;
  }
  return groupIds;
}

function resolveFavoriteTargetsFromRequest(body) {
  const rawItems = Array.isArray(body?.items) ? body.items : null;
  if (rawItems) {
    if (rawItems.length > 500) {
      return { error: "too_many_items" };
    }
    const targets = [];
    for (const raw of rawItems) {
      const productId = String(raw?.product_id || "").trim();
      const variantId = String(raw?.variant_id || "").trim() || null;
      if (!productId) {
        return { error: "invalid_request" };
      }
      const target = validateFavoriteTarget({ productId, variantId });
      if (target.error) {
        return { error: target.error };
      }
      targets.push({ productId, variantId });
    }
    return { targets };
  }

  const groupId = String(body?.group_id || "").trim();
  if (groupId) {
    const groupIds = collectGroupTreeIds(groupId);

    const products = db
      .prepare(
        `
      SELECT id, has_variants AS hasVariants
      FROM products
      WHERE groupId IN (${groupIds.map(() => "?").join(",")})
    `,
      )
      .all(...groupIds);

    const targets = [];
    for (const product of products) {
      if (Number(product.hasVariants || 0) === 1) {
        const variants = db
          .prepare("SELECT id FROM product_variants WHERE product_id = ?")
          .all(product.id);
        for (const variant of variants) {
          targets.push({ productId: product.id, variantId: variant.id });
        }
      } else {
        targets.push({ productId: product.id, variantId: null });
      }
    }
    if (targets.length === 0) {
      return { error: "group_empty" };
    }
    return { targets, groupId };
  }

  const productId = String(body?.product_id || "").trim();
  const variantId = String(body?.variant_id || "").trim() || null;
  if (!productId) {
    return { error: "invalid_request" };
  }
  const target = validateFavoriteTarget({ productId, variantId });
  if (target.error) {
    return { error: target.error };
  }
  return { targets: [{ productId, variantId }] };
}

publicRouter.post(
  "/api/favorites",
  publicMiniAppMutationLimiter,
  requireMiniAppAccess,
  (req, res) => {
    try {
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const username = normalizeCardTelegramUsername(req.telegramAuth?.telegramUsername);
      if (!telegramId) {
        return res.status(401).json({ error: "telegram_identity_required" });
      }

      const resolved = resolveFavoriteTargetsFromRequest(req.body);
      if (resolved.error) {
        const status =
          resolved.error === "invalid_request" || resolved.error === "too_many_items"
            ? 400
            : resolved.error === "group_empty"
              ? 404
              : 400;
        return res.status(status).json({ error: resolved.error });
      }

      const customerId = upsertPublicCustomer({
        telegramId,
        telegramUsername: username,
        firstName: req.telegramAuth?.firstName || null,
        lastName: req.telegramAuth?.lastName || null,
        phone: null,
      });
      if (!customerId) {
        return res.status(401).json({ error: "telegram_identity_required" });
      }

      const result = db.transaction(() => {
        let inserted = 0;
        let already = 0;
        let firstId = null;
        for (const target of resolved.targets) {
          const existing = findCustomerFavoriteRow(
            customerId,
            target.productId,
            target.variantId,
          );
          if (existing) {
            already++;
            continue;
          }
          const favoriteId = generateId("fav");
          // Двойная защита от дублей: WHERE NOT EXISTS гонит повторные
          // вставки в пустышку (changes=0) — быстрые двойные тапы и
          // параллельные запросы больше не создают дубликатов.
          const result = db.prepare(
            `
          INSERT INTO customer_favorites (id, customer_id, product_id, variant_id, created_at, added_group_id)
          SELECT ?, ?, ?, ?, DATETIME('now'), ?
          WHERE NOT EXISTS (
            SELECT 1 FROM customer_favorites
            WHERE customer_id = ? AND product_id = ? AND variant_id IS ?
          )
        `,
          ).run(
            favoriteId,
            customerId,
            target.productId,
            target.variantId,
            resolved.groupId ?? null,
            customerId,
            target.productId,
            target.variantId,
          );
          if (result.changes === 0) {
            already++;
            continue;
          }
          inserted++;
          if (!firstId) firstId = favoriteId;
        }
        return { inserted, already, total: resolved.targets.length, firstId };
      }).immediate();

      return res.status(result.inserted > 0 ? 201 : 200).json({
        success: true,
        inserted: result.inserted,
        already: result.already,
        total: result.total,
        id: result.firstId ?? null,
      });
    } catch (error) {
      console.error("[public] Add favorite error:", error);
      return res.status(500).json({ error: "favorites_failed" });
    }
  },
);

publicRouter.post(
  "/api/favorites/reorder",
  publicMiniAppMutationLimiter,
  requireMiniAppAccess,
  (req, res) => {
    try {
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      const username = normalizeCardTelegramUsername(req.telegramAuth?.telegramUsername);
      if (!telegramId) {
        return res.status(401).json({ error: "telegram_identity_required" });
      }

      const ordered = Array.isArray(req.body?.group_ids) ? req.body.group_ids : null;
      if (!ordered || ordered.length === 0 || ordered.length > 500) {
        return res.status(400).json({ error: "invalid_request" });
      }
      const ids = ordered.map((id) => String(id || "").trim()).filter(Boolean);
      if (ids.length !== ordered.length) {
        return res.status(400).json({ error: "invalid_request" });
      }

      const customerId = upsertPublicCustomer({
        telegramId,
        telegramUsername: username,
        firstName: req.telegramAuth?.firstName || null,
        lastName: req.telegramAuth?.lastName || null,
        phone: null,
      });
      if (!customerId) {
        return res.status(401).json({ error: "telegram_identity_required" });
      }

      // Позиция ставится записям, добавленным через эту группу
      // (added_group_id). Все записи одной линейки получают один номер.
      const update = db.prepare(
        `UPDATE customer_favorites
         SET group_position = ?
         WHERE customer_id = ? AND added_group_id = ?`,
      );
      let updated = 0;
      db.transaction(() => {
        ids.forEach((gid, index) => {
          updated += update.run(index, customerId, gid).changes;
        });
      }).immediate();

      return res.json({ success: true, updated });
    } catch (error) {
      console.error("[public] Reorder favorites error:", error);
      return res.status(500).json({ error: "favorites_failed" });
    }
  },
);

publicRouter.delete(
  "/api/favorites",
  publicMiniAppMutationLimiter,
  requireMiniAppAccess,
  (req, res) => {
    try {
      const telegramId = String(req.telegramAuth?.telegramId || "").trim();
      if (!telegramId) {
        return res.status(401).json({ error: "telegram_identity_required" });
      }

      const customerId = resolveCustomerIdFromVerifiedAuth(req);
      if (!customerId) {
        return res.json({ success: true, removed: 0 });
      }

      // Удаление всей линейки одной командой: с сердечка группы.
      // Дерево подгрупп — то же, что при добавлении: товары могут лежать
      // во вложенных линейках, а не в самой группе.
      const groupId = String(req.body?.group_id || "").trim();
      if (groupId) {
        const groupIds = collectGroupTreeIds(groupId);
        const placeholders = groupIds.map(() => "?").join(",");
        const result = db
          .prepare(
            `
          DELETE FROM customer_favorites
          WHERE customer_id = ?
            AND (
              added_group_id IN (${placeholders})
              OR product_id IN (
                SELECT p.id FROM products p
                WHERE p.groupId IN (${placeholders})
              )
            )
        `,
          )
          .run(customerId, ...groupIds, ...groupIds);
        // Идемпотентно: записей уже нет — тоже успех.
        return res.json({ success: true, removed: result.changes });
      }

      const productId = String(req.body?.product_id || "").trim();
      const rawVariantId = String(req.body?.variant_id || "").trim();
      const variantId = rawVariantId || null;
      if (!productId) {
        return res.status(400).json({ error: "invalid_request" });
      }

      const result = db
        .prepare(
          `
        DELETE FROM customer_favorites
        WHERE customer_id = ? AND product_id = ? AND variant_id IS ?
      `,
        )
        .run(customerId, productId, variantId);

      // Идемпотентно: записи уже нет — тоже успех.
      return res.json({ success: true, removed: result.changes });
    } catch (error) {
      console.error("[public] Remove favorite error:", error);
      return res.status(500).json({ error: "favorites_failed" });
    }
  },
);


publicRouter.get(
  "/api/cashback/me",
  publicMiniAppReadLimiter,
  requireMiniAppAccess,
  (req, res) => {
    const telegramId = String(req.telegramAuth?.telegramId || "").trim();
    const customerId = db
      .prepare("SELECT id FROM customers WHERE telegram_id = ?")
      .get(telegramId)?.id;
    if (!customerId) return res.json({ found: false });
    return res.json({ found: true, ...getCustomerCashbackSummary(customerId) });
  },
);

publicRouter.post(
  "/api/cashback/validate-redemption",
  publicMiniAppMutationLimiter,
  requireMiniAppAccess,
  (req, res) => {
    const telegramId = String(req.telegramAuth?.telegramId || "").trim();
    const customerId = db
      .prepare("SELECT id FROM customers WHERE telegram_id = ?")
      .get(telegramId)?.id;
    if (!customerId) return res.status(404).json({ error: "customer_not_found" });
    const { redemption_byn, order_total_byn } = req.body;
    const result = validateRedemption({ customerId, redemptionByn: redemption_byn, orderTotalByn: order_total_byn });
    return res.json(result);
  },
);

publicRouter.get(
  "/api/lots",
  publicMiniAppReadLimiter,
  (req, res) => {
    try {
      const wholesaleCode = String(req.headers["x-wholesale-code"] || req.query?.wholesale_code || "").trim();
      if (wholesaleCode) {
        return res.json({ lots: [] });
      }
      const summary = String(req.query?.summary || "").trim() === "1";
      const lots = summary ? getPublicLotCards() : getPublicLots();
      return res.json({ lots });
    } catch (error) {
      console.error("[public/lots] load error:", error);
      return res.status(500).json({ error: "lots_load_failed", lots: [] });
    }
  },
);

publicRouter.get(
  "/api/lots/:id",
  publicMiniAppReadLimiter,
  (req, res) => {
    try {
      const wholesaleCode = String(req.headers["x-wholesale-code"] || req.query?.wholesale_code || "").trim();
      if (wholesaleCode) {
        return res.status(404).json({ error: "lot_not_found" });
      }
      const lot = getPublicLotById(String(req.params.id || "").trim());
      if (!lot) {
        return res.status(404).json({ error: "lot_not_found" });
      }
      return res.json({ lot });
    } catch (error) {
      console.error("[public/lots/:id] load error:", error);
      return res.status(500).json({ error: "lot_load_failed" });
    }
  },
);
