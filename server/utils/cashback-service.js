import { db } from "../db.js";
import { sendViaUserbot } from "./userbot-client.js";
import { getActiveBlockForCustomerId } from "./customer-blocks.js";
import { assertOutgoingRecipientAllowed } from "./beta-guard.js";
import { convertLegacyTelegramMarkup, escapeTelegramHtml, TELEGRAM_HTML_PARSE_MODE } from "./telegram-message-format.js";

/**
 * Кэшбэк: 2 уровня по сумме розничных выданных заказов за всё время,
 * начисление при выдаче (на 2-м уровне — по шкале от суммы заказа), списание в чекауте кратно 1 BYN.
 * Все деньги — целые копейки (minor units).
 */

export const CASHBACK_LEVELS = [
  { level: 1, min_minor: 0, rate: 3 },
  { level: 2, min_minor: 50000, rate: 5 },
];

export const DEFAULT_ORDER_TIERS = [
  { min_order_byn: 0, rate: 5 },
  { min_order_byn: 100, rate: 7 },
  { min_order_byn: 250, rate: 10 },
];

export const DEFAULT_LEVEL2_TIER_PREFIX = "🪙";

export const DEFAULT_LEVEL2_MESSAGE = [
  "⚡ <b>Поздравляю! Ты на новом уровне!</b>",
  "",
  "Теперь у тебя <b>{level2_rate}% кэшбэка навсегда</b> и доступ к повышенному кэшбэку.",
  "",
  "Чем больше сумма заказа, тем выше кэшбэк:",
  "",
  "{order_tiers}",
  "",
  "❤️ Спасибо, что выбираешь нас и остаёшься с нами. Мы ценим твоё доверие и продолжаем становиться лучше для тебя. Дальше — больше!",
].join("\n");

export const DEFAULT_MANUAL_CREDIT_MESSAGE = [
  "💰 Менеджер начислил вам <b>{amount} BYN</b> кэшбэка.",
  "",
  "Текущий баланс: <b>{cashback_balance} BYN</b>.",
].join("\n");

export const DEFAULT_MANUAL_DEBIT_MESSAGE = [
  "💸 Менеджер списал у вас <b>{amount} BYN</b> кэшбэка.",
  "",
  "Текущий баланс: <b>{cashback_balance} BYN</b>.",
].join("\n");

const DEFAULT_SETTINGS = {
  /** Минимальная сумма списания за раз, копейки. */
  min_redemption_minor: 100,
  /** Списание не больше этой доли суммы заказа, проценты. */
  max_redemption_percent: 50,
  /** Ставка кэшбэка для оптовых заказов, проценты. */
  wholesale_rate: 1,
  /** Сколько кэшбэка даёт один штамп при переносе, копейки. */
  stamp_conversion_minor: 100,
  /** Отправлять ли сообщение при достижении 2-го уровня. */
  level2_notify_enabled: true,
  /** Префикс (обычный или премиум-эмодзи Telegram) перед каждой ступенью в сообщении. */
  level2_tier_prefix: DEFAULT_LEVEL2_TIER_PREFIX,
  /** HTML-шаблон сообщения при переходе на 2-й уровень. */
  level2_notify_message: DEFAULT_LEVEL2_MESSAGE,
  /** Отправлять ли сообщение при ручном начислении/списании кэшбэка менеджером. */
  manual_notify_enabled: true,
  /** HTML-шаблон сообщения при ручном начислении кэшбэка. */
  manual_credit_notify_message: DEFAULT_MANUAL_CREDIT_MESSAGE,
  /** HTML-шаблон сообщения при ручном списании кэшбэка. */
  manual_debit_notify_message: DEFAULT_MANUAL_DEBIT_MESSAGE,
  levels: CASHBACK_LEVELS.map((l) => ({ level: l.level, min_byn: l.min_minor / 100, rate: l.rate })),
  order_tiers: DEFAULT_ORDER_TIERS.map((t) => ({ min_order_byn: t.min_order_byn, rate: t.rate })),
};

export function toMinor(byn) {
  return Math.round(Number(byn || 0) * 100);
}

export function toByn(minor) {
  return Math.round(Number(minor || 0)) / 100;
}

function normalizeOrderTiers(rawTiers, fallbackBaseRate = 5) {
  const source = Array.isArray(rawTiers) && rawTiers.length > 0
    ? rawTiers
    : DEFAULT_ORDER_TIERS.map((t, idx) => ({
        min_order_byn: t.min_order_byn,
        rate: idx === 0 ? fallbackBaseRate : t.rate,
      }));

  const byThreshold = new Map();
  for (const item of source) {
    const minOrderByn = Math.max(0, Number(item?.min_order_byn ?? 0));
    const rate = Math.max(0, Number(item?.rate ?? 0));
    if (!Number.isFinite(minOrderByn) || !Number.isFinite(rate)) continue;
    byThreshold.set(Math.round(minOrderByn * 100), {
      min_order_byn: Math.round(minOrderByn * 100) / 100,
      rate,
    });
  }

  if (!byThreshold.has(0)) {
    byThreshold.set(0, { min_order_byn: 0, rate: fallbackBaseRate });
  }

  return Array.from(byThreshold.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, tier]) => tier);
}

function normalizeCashbackSettings(raw = {}) {
  const merged = { ...DEFAULT_SETTINGS, ...raw };
  const rawLevels = Array.isArray(merged.levels) ? merged.levels : [];
  const rawL1 = rawLevels.find((l) => Number(l.level) === 1);
  const rawL2 = rawLevels.find((l) => Number(l.level) === 2);

  const l1Rate = Number.isFinite(Number(rawL1?.rate)) ? Number(rawL1.rate) : 3;
  const l2MinByn = Number.isFinite(Number(rawL2?.min_byn)) && Number(rawL2.min_byn) > 0
    ? Number(rawL2.min_byn)
    : 500;
  const l2RateFallback = Number.isFinite(Number(rawL2?.rate)) ? Number(rawL2.rate) : 5;

  const orderTiers = normalizeOrderTiers(raw.order_tiers, l2RateFallback);
  const syncedL2Rate = raw.order_tiers ? Number(orderTiers[0].rate) : l2RateFallback;
  if (!raw.order_tiers && orderTiers[0]) {
    orderTiers[0] = { ...orderTiers[0], rate: syncedL2Rate };
  }

  return {
    ...merged,
    level2_notify_enabled: merged.level2_notify_enabled !== false,
    level2_tier_prefix: typeof merged.level2_tier_prefix === "string"
      ? merged.level2_tier_prefix
      : DEFAULT_LEVEL2_TIER_PREFIX,
    level2_notify_message: typeof merged.level2_notify_message === "string" && merged.level2_notify_message.trim()
      ? merged.level2_notify_message
      : DEFAULT_LEVEL2_MESSAGE,
    manual_notify_enabled: merged.manual_notify_enabled !== false,
    manual_credit_notify_message: typeof merged.manual_credit_notify_message === "string" && merged.manual_credit_notify_message.trim()
      ? merged.manual_credit_notify_message
      : DEFAULT_MANUAL_CREDIT_MESSAGE,
    manual_debit_notify_message: typeof merged.manual_debit_notify_message === "string" && merged.manual_debit_notify_message.trim()
      ? merged.manual_debit_notify_message
      : DEFAULT_MANUAL_DEBIT_MESSAGE,
    levels: [
      { level: 1, min_byn: 0, rate: l1Rate },
      { level: 2, min_byn: l2MinByn, rate: syncedL2Rate },
    ],
    order_tiers: orderTiers,
  };
}

export function getCashbackSettings() {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'cashback_settings'").get();
  if (!row) return normalizeCashbackSettings();
  try {
    return normalizeCashbackSettings(JSON.parse(row.value));
  } catch {
    return normalizeCashbackSettings();
  }
}

export function setCashbackSettings(patch) {
  const current = getCashbackSettings();
  const merged = { ...current, ...patch };
  // Если обновили только levels[1].rate без order_tiers — синхронизируем 1-ю ступень заказа.
  if (patch.levels && !patch.order_tiers && Array.isArray(current.order_tiers) && current.order_tiers.length > 0) {
    const nextL2 = patch.levels.find((l) => Number(l.level) === 2);
    if (nextL2 && Number.isFinite(Number(nextL2.rate))) {
      merged.order_tiers = current.order_tiers.map((tier, idx) =>
        idx === 0 ? { ...tier, rate: Number(nextL2.rate) } : tier,
      );
    }
  }
  const next = normalizeCashbackSettings(merged);
  db.prepare(
    "INSERT INTO settings (key, value) VALUES ('cashback_settings', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run(JSON.stringify(next));
  return next;
}

/** Сумма выданных розничных заказов клиента за всё время (копейки). Опт, POS и лоты с отключённым учётом прогресса не учитываются. */
export function getLifetimeSpentMinor(customerId, { excludeOrderId = null } = {}) {
  const params = [customerId];
  const excludeClause = excludeOrderId ? "AND o.id != ?" : "";
  if (excludeOrderId) params.push(excludeOrderId);
  const rows = db
    .prepare(
      `SELECT o.id, o.final_amount, o.total_amount,
              COALESCE((
                SELECT SUM(oi.total_price)
                FROM order_items oi
                WHERE oi.order_id = o.id
                  AND COALESCE(oi.lot_cashback_level_progress, 1) = 0
              ), 0) AS excluded_lot_amount
       FROM orders o
       WHERE o.customer_id = ?
         AND o.status IN ('delivered', 'completed')
         AND o.paid_at IS NOT NULL
         AND COALESCE(o.is_wholesale, 0) = 0
         ${excludeClause}`,
    )
    .all(...params);
  let totalMinor = 0;
  for (const row of rows) {
    const finalAmt = Math.max(0, Number(row.final_amount || 0));
    const excludedAmt = Math.max(0, Number(row.excluded_lot_amount || 0));
    if (excludedAmt <= 0) {
      totalMinor += Math.round(finalAmt * 100);
    } else {
      const totalAmt = Number(row.total_amount || 0);
      const ratio = totalAmt > 0 && finalAmt < totalAmt ? finalAmt / totalAmt : 1;
      const eligibleAmt = Math.max(0, finalAmt - excludedAmt * ratio);
      totalMinor += Math.round(eligibleAmt * 100);
    }
  }
  return totalMinor;
}

/** @deprecated Используйте getLifetimeSpentMinor. Оставлено для совместимости. */
export function getYearSpentMinor(customerId) {
  return getLifetimeSpentMinor(customerId);
}

export function resolveLevel(spentMinor, manualOverride, settings = getCashbackSettings()) {
  if (manualOverride != null && Number(manualOverride) >= 1) {
    return Number(manualOverride) >= 2 ? 2 : 1;
  }
  const level2 = (settings.levels || []).find((l) => Number(l.level) === 2);
  const thresholdMinor = toMinor(level2?.min_byn ?? 500);
  if (spentMinor >= thresholdMinor) return 2;
  return 1;
}

export function resolveOrderTierRate(orderAmountMinor, settings = getCashbackSettings()) {
  const tiers = settings.order_tiers || DEFAULT_ORDER_TIERS;
  let matched = tiers[0];
  for (const tier of tiers) {
    if (orderAmountMinor >= toMinor(tier.min_order_byn)) {
      matched = tier;
    }
  }
  return Number(matched?.rate ?? 5);
}

export function getRateForLevel(level, { wholesale = false, settings = getCashbackSettings() } = {}) {
  if (wholesale) return Number(settings.wholesale_rate) || 0;
  const normalizedLevel = Number(level) >= 2 ? 2 : 1;
  const found = (settings.levels || []).find((l) => Number(l.level) === normalizedLevel);
  return Number(found?.rate ?? (normalizedLevel === 2 ? 5 : 3));
}

export function getRateForOrder({ level, orderAmountMinor = 0, wholesale = false, settings = getCashbackSettings() }) {
  if (wholesale) return Number(settings.wholesale_rate) || 0;
  if (Number(level) >= 2) {
    return resolveOrderTierRate(orderAmountMinor, settings);
  }
  return getRateForLevel(1, { wholesale: false, settings });
}

export function getBalanceRow(customerId) {
  return db
    .prepare("SELECT * FROM cashback_balances WHERE customer_id = ?")
    .get(customerId) || null;
}

export function getBalanceMinor(customerId) {
  return Number(getBalanceRow(customerId)?.balance_minor || 0);
}

function ledger(customerId, orderId, reason, deltaMinor, actor, note) {
  const balanceAfter = getBalanceMinor(customerId);
  db.prepare(
    `INSERT INTO cashback_ledger (id, customer_id, order_id, reason, delta_minor, balance_after_minor, actor, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(`${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, customerId, orderId || null, reason, deltaMinor, balanceAfter, actor || null, note || null);
}

function ensureBalanceRow(customerId) {
  db.prepare(
    "INSERT INTO cashback_balances (customer_id) VALUES (?) ON CONFLICT(customer_id) DO NOTHING",
  ).run(customerId);
}

export function addCashbackMinor({ customerId, deltaMinor, reason, orderId = null, actor = null, note = null }) {
  ensureBalanceRow(customerId);
  const tx = db.transaction(() => {
    db.prepare("UPDATE cashback_balances SET balance_minor = balance_minor + ?, updated_at = DATETIME('now') WHERE customer_id = ?")
      .run(deltaMinor, customerId);
    ledger(customerId, orderId, reason, deltaMinor, actor, note);
  });
  tx();
  return getBalanceMinor(customerId);
}

/** Ручная корректировка и журнал фиксируются одной транзакцией. Повтор requestId безопасен. */
export function adjustCashbackManual({ customerId, deltaMinor, note = '', actor = 'crm.manual', requestId }) {
  const entryId = `manual:${customerId}:${requestId}`;
  const transaction = db.transaction(() => {
    const existing = db.prepare('SELECT customer_id, delta_minor, note FROM cashback_ledger WHERE id = ?').get(entryId);
    if (existing) {
      if (existing.customer_id !== customerId || Number(existing.delta_minor) !== deltaMinor || (existing.note || '') !== note) {
        return { error: 'request_id_conflict' };
      }
      return { duplicate: true };
    }
    ensureBalanceRow(customerId);
    const current = getBalanceMinor(customerId);
    const next = current + deltaMinor;
    if (!Number.isSafeInteger(next)) return { error: 'invalid_amount' };
    if (next < 0) return { error: 'insufficient_balance' };
    db.prepare("UPDATE cashback_balances SET balance_minor = ?, updated_at = DATETIME('now') WHERE customer_id = ?").run(next, customerId);
    db.prepare(`INSERT INTO cashback_ledger (id, customer_id, reason, delta_minor, balance_after_minor, actor, note)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(entryId, customerId, deltaMinor > 0 ? 'manual_credit' : 'manual_debit', deltaMinor, next, actor, note);
    return { duplicate: false };
  });
  return transaction.immediate();
}

export function isCashbackFrozen(customerId) {
  // Заморозка кэшбэка = активная блокировка скидочной системы (см. customer-discount-block.js).
  // Менеджер ставит «Заморозить кэшбэк» — ставим блок до 2099 года, снятие — убирает блок.
  const row = db
    .prepare("SELECT discount_blocked_until FROM customers WHERE id = ?")
    .get(customerId);
  if (!row?.discount_blocked_until) return false;
  const until = new Date(String(row.discount_blocked_until).replace(' ', 'T') + 'Z');
  return Number.isFinite(until.getTime()) && until.getTime() > Date.now();
}

/** Форматирует текущие ступени кэшбэка для вставки в Telegram-сообщение. */
export function formatOrderTiersForMessage(settings = getCashbackSettings()) {
  const tiers = [...(settings.order_tiers || DEFAULT_ORDER_TIERS)].sort(
    (a, b) => Number(a.min_order_byn) - Number(b.min_order_byn),
  );
  const rawPrefix = typeof settings.level2_tier_prefix === "string" ? settings.level2_tier_prefix.trim() : DEFAULT_LEVEL2_TIER_PREFIX;
  const prefix = rawPrefix ? `${rawPrefix} ` : "";
  return tiers
    .map((tier, idx) => {
      const min = Number(tier.min_order_byn);
      const next = tiers[idx + 1];
      let rangeLabel = "";
      if (min === 0) {
        rangeLabel = next ? `До ${next.min_order_byn} BYN` : "Любой заказ";
      } else if (next) {
        const upper = next.min_order_byn > min + 1 ? next.min_order_byn - 1 : next.min_order_byn;
        rangeLabel = `От ${min} до ${upper} BYN`;
      } else {
        rangeLabel = `От ${min} BYN`;
      }
      return `${prefix}${rangeLabel} — <b>${tier.rate}%</b>`;
    })
    .join("\n");
}

export function renderLevel2UpgradeMessage(settings = getCashbackSettings()) {
  const l2 = (settings.levels || []).find((l) => Number(l.level) === 2);
  const level2Rate = String(l2?.rate ?? 5);
  const orderTiersText = formatOrderTiersForMessage(settings);
  const rawTemplate = typeof settings.level2_notify_message === "string" && settings.level2_notify_message.trim()
    ? settings.level2_notify_message
    : DEFAULT_LEVEL2_MESSAGE;
  return convertLegacyTelegramMarkup(rawTemplate)
    .replace(/\{level2_rate\}/g, level2Rate)
    .replace(/\{order_tiers\}/g, orderTiersText);
}

/**
 * Единый расчёт базы начисления кэшбэка и прогресса уровня для заказа с учётом лотов.
 * Исключает позиции с lot_cashback_accrual = 0 (и lot_cashback_level_progress = 0).
 * Если все позиции заказа не участвуют в начислении — база всегда 0 (даже при надбавке).
 * Списание кэшбэка не уменьшает исключённую долю лотов с lot_cashback_redemption = 0.
 */
export function computeOrderCashbackBases(orderId, finalAmountByn) {
  const finalByn = Math.max(0, Number(finalAmountByn || 0));
  if (!orderId) {
    return {
      eligibleAccrualByn: finalByn,
      eligibleLevelProgressByn: finalByn,
      excludedAccrualNonRedeemableByn: 0,
      excludedAccrualRedeemableByn: 0,
      totalItemsByn: finalByn,
      allItemsNonAccruable: false,
    };
  }
  const row = db
    .prepare(
      `SELECT o.total_amount,
              COALESCE(o.cashback_redeemed_minor, 0) AS cashback_redeemed_minor,
              (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS items_count,
              (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id AND COALESCE(oi.lot_cashback_accrual, 1) != 0) AS accruable_items_count,
              (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id AND COALESCE(oi.lot_cashback_level_progress, 1) != 0) AS progress_items_count,
              COALESCE((SELECT SUM(oi.total_price) FROM order_items oi WHERE oi.order_id = o.id), 0) AS total_items_price,
              COALESCE((
                SELECT SUM(oi.total_price) FROM order_items oi
                WHERE oi.order_id = o.id AND COALESCE(oi.lot_cashback_accrual, 1) = 0 AND COALESCE(oi.lot_cashback_redemption, 1) = 0
              ), 0) AS excluded_accrual_non_redeemable,
              COALESCE((
                SELECT SUM(oi.total_price) FROM order_items oi
                WHERE oi.order_id = o.id AND COALESCE(oi.lot_cashback_accrual, 1) = 0 AND COALESCE(oi.lot_cashback_redemption, 1) != 0
              ), 0) AS excluded_accrual_redeemable,
              COALESCE((
                SELECT SUM(oi.total_price) FROM order_items oi
                WHERE oi.order_id = o.id AND COALESCE(oi.lot_cashback_level_progress, 1) = 0 AND COALESCE(oi.lot_cashback_redemption, 1) = 0
              ), 0) AS excluded_progress_non_redeemable,
              COALESCE((
                SELECT SUM(oi.total_price) FROM order_items oi
                WHERE oi.order_id = o.id AND COALESCE(oi.lot_cashback_level_progress, 1) = 0 AND COALESCE(oi.lot_cashback_redemption, 1) != 0
              ), 0) AS excluded_progress_redeemable
       FROM orders o WHERE o.id = ?`,
    )
    .get(String(orderId));

  if (!row) {
    return {
      eligibleAccrualByn: finalByn,
      eligibleLevelProgressByn: finalByn,
      excludedAccrualNonRedeemableByn: 0,
      excludedAccrualRedeemableByn: 0,
      totalItemsByn: finalByn,
      allItemsNonAccruable: false,
    };
  }

  const itemsCount = Number(row.items_count || 0);
  const accruableItemsCount = Number(row.accruable_items_count || 0);
  const progressItemsCount = Number(row.progress_items_count || 0);
  const totalItemsByn = Math.max(0, Number(row.total_items_price || row.total_amount || 0));
  const redeemedByn = Math.max(0, Number(row.cashback_redeemed_minor || 0) / 100);
  const amountBeforeRedeem = finalByn + redeemedByn;
  const orderDiscountRatio =
    totalItemsByn > 0 && amountBeforeRedeem < totalItemsByn
      ? amountBeforeRedeem / totalItemsByn
      : 1;
  const finalRatio =
    totalItemsByn > 0 && finalByn < totalItemsByn
      ? finalByn / totalItemsByn
      : 1;

  const excludedAccrualNonRedeemable = Math.max(0, Number(row.excluded_accrual_non_redeemable || 0));
  const excludedAccrualRedeemable = Math.max(0, Number(row.excluded_accrual_redeemable || 0));
  const excludedProgressNonRedeemable = Math.max(0, Number(row.excluded_progress_non_redeemable || 0));
  const excludedProgressRedeemable = Math.max(0, Number(row.excluded_progress_redeemable || 0));

  const allItemsNonAccruable = itemsCount > 0 && accruableItemsCount === 0;
  const allItemsNonProgress = itemsCount > 0 && progressItemsCount === 0;

  let eligibleAccrualByn = 0;
  if (!allItemsNonAccruable) {
    const excludedShare =
      excludedAccrualNonRedeemable * orderDiscountRatio +
      excludedAccrualRedeemable * finalRatio;
    eligibleAccrualByn = Math.max(0, Math.round((finalByn - excludedShare + Number.EPSILON) * 100) / 100);
  }

  let eligibleLevelProgressByn = 0;
  if (!allItemsNonProgress) {
    const excludedProgressShare =
      excludedProgressNonRedeemable * orderDiscountRatio +
      excludedProgressRedeemable * finalRatio;
    eligibleLevelProgressByn = Math.max(0, Math.round((finalByn - excludedProgressShare + Number.EPSILON) * 100) / 100);
  }

  return {
    eligibleAccrualByn,
    eligibleLevelProgressByn,
    excludedAccrualNonRedeemableByn: excludedAccrualNonRedeemable,
    excludedAccrualRedeemableByn: excludedAccrualRedeemable,
    totalItemsByn,
    allItemsNonAccruable,
  };
}

/** Начисление при выдаче заказа. База = final_amount (уже после всех скидок и списаний), за вычетом лотов с lot_cashback_accrual = 0. */
export function accrueForIssuedOrder({ orderId, customerId, finalAmountByn, isWholesale, actor }) {
  if (!customerId) return null;
  if (orderId) {
    const orderFlag = db
      .prepare("SELECT no_cashback_accrual FROM orders WHERE id = ?")
      .get(String(orderId));
    if (Number(orderFlag?.no_cashback_accrual || 0) === 1) {
      return null;
    }
  }
  if (isCashbackFrozen(customerId)) return null;
  if (getBalanceRow(customerId) === null) ensureBalanceRow(customerId);

  const settings = getCashbackSettings();
  const balanceRow = getBalanceRow(customerId);
  // Текущий заказ исключается из накопленной суммы: пороговый заказ идёт по 1-му уровню,
  // а 2-й уровень начинает действовать со следующего заказа.
  const spentBeforeOrderMinor = getLifetimeSpentMinor(customerId, { excludeOrderId: orderId });
  const level = resolveLevel(spentBeforeOrderMinor, balanceRow?.manual_level_override ?? null, settings);

  const { eligibleAccrualByn, eligibleLevelProgressByn } = computeOrderCashbackBases(orderId, finalAmountByn);

  const baseMinor = toMinor(eligibleAccrualByn);
  const progressBaseMinor = toMinor(eligibleLevelProgressByn);
  const rate = getRateForOrder({ level, orderAmountMinor: baseMinor, wholesale: Boolean(isWholesale), settings });

  const level2ThresholdMinor = toMinor((settings.levels || []).find((l) => Number(l.level) === 2)?.min_byn ?? 500);
  const crossedToLevel2 = Boolean(
    !isWholesale
    && level === 1
    && balanceRow?.manual_level_override == null
    && !balanceRow?.level2_notified_at
    && settings.level2_notify_enabled !== false
    && spentBeforeOrderMinor < level2ThresholdMinor
    && (spentBeforeOrderMinor + progressBaseMinor) >= level2ThresholdMinor,
  );

  if (rate <= 0) return crossedToLevel2 ? { accrualMinor: 0, rate: 0, level, crossedToLevel2 } : null;

  const accrualMinor = Math.floor((baseMinor * rate) / 100);
  if (accrualMinor <= 0) return crossedToLevel2 ? { accrualMinor: 0, rate, level, crossedToLevel2 } : null;

  const noteBase = eligibleAccrualByn < Number(finalAmountByn || 0)
    ? `Начисление ${rate}% от ${eligibleAccrualByn} BYN (из ${finalAmountByn} BYN, без учёта лотов)`
    : `Начисление ${rate}% от ${eligibleAccrualByn} BYN`;

  addCashbackMinor({
    customerId,
    deltaMinor: accrualMinor,
    reason: "order_issue",
    orderId,
    actor,
    note: noteBase,
  });
  return { accrualMinor, rate, level, crossedToLevel2 };
}

/**
 * Контекст расчёта кэшбэка для модалки «Стоимость заказа» в CRM:
 * позволяет динамически считать точное начисление прямо при вводе скидки/надбавки.
 */
export function getOrderCashbackPreviewContext({ orderId = null, customerId = null, isWholesale = false } = {}) {
  const settings = getCashbackSettings();
  const orderTiers = (settings.order_tiers || DEFAULT_ORDER_TIERS).map((t) => ({
    min_byn: Number(t.min_order_byn ?? t.min_byn ?? 0),
    rate: Number(t.rate || 0),
  }));
  const wholesaleRate = Number(settings.wholesale_rate ?? 0);
  const lotBases = orderId
    ? computeOrderCashbackBases(orderId, 0)
    : {
        excludedAccrualNonRedeemableByn: 0,
        excludedAccrualRedeemableByn: 0,
        totalItemsByn: 0,
        allItemsNonAccruable: false,
      };
  if (!customerId) {
    return {
      eligible: false,
      frozen: false,
      level: 1,
      base_rate: 0,
      is_wholesale: Boolean(isWholesale),
      wholesale_rate: wholesaleRate,
      order_tiers: orderTiers,
      excluded_accrual_non_redeemable_byn: lotBases.excludedAccrualNonRedeemableByn,
      excluded_accrual_redeemable_byn: lotBases.excludedAccrualRedeemableByn,
      total_items_byn: lotBases.totalItemsByn,
      all_items_non_accruable: lotBases.allItemsNonAccruable,
    };
  }
  const frozen = isCashbackFrozen(customerId);
  const balanceRow = getBalanceRow(customerId);
  const spentBeforeOrderMinor = getLifetimeSpentMinor(customerId, { excludeOrderId: orderId });
  const level = resolveLevel(spentBeforeOrderMinor, balanceRow?.manual_level_override ?? null, settings);
  const baseRate = getRateForLevel(level, { settings });
  return {
    eligible: !frozen,
    frozen,
    level,
    base_rate: baseRate,
    is_wholesale: Boolean(isWholesale),
    wholesale_rate: wholesaleRate,
    order_tiers: orderTiers,
    excluded_accrual_non_redeemable_byn: lotBases.excludedAccrualNonRedeemableByn,
    excluded_accrual_redeemable_byn: lotBases.excludedAccrualRedeemableByn,
    total_items_byn: lotBases.totalItemsByn,
    all_items_non_accruable: lotBases.allItemsNonAccruable,
  };
}

/** Отправляет клиенту поздравительное сообщение при переходе на 2-й уровень (не более 1 раза). */
export async function notifyCustomerLevel2Upgrade({ customerId, orderId = null, sender = sendViaUserbot }) {
  if (!customerId) return { sent: false, reason: "missing_customer" };
  const settings = getCashbackSettings();
  if (settings.level2_notify_enabled === false) return { sent: false, reason: "disabled" };

  const balanceRow = getBalanceRow(customerId);
  if (balanceRow?.level2_notified_at) return { sent: false, reason: "already_notified" };
  if (getActiveBlockForCustomerId(String(customerId))) return { sent: false, reason: "customer_blocked" };

  const customer = db
    .prepare("SELECT id, telegram_id, telegram_username FROM customers WHERE id = ? AND deleted_at IS NULL")
    .get(String(customerId));
  const chatId = customer?.telegram_id ? String(customer.telegram_id).trim() : "";
  if (!chatId) return { sent: false, reason: "missing_telegram_id" };

  try {
    assertOutgoingRecipientAllowed({ chatId, username: customer.telegram_username, context: "cashback.level2" });
  } catch (err) {
    return { sent: false, reason: err?.code || "beta_blocked" };
  }

  const text = renderLevel2UpgradeMessage(settings);
  const res = await sender({
    chatId,
    text,
    parseMode: TELEGRAM_HTML_PARSE_MODE,
    username: customer.telegram_username || undefined,
    orderId: orderId || undefined,
    auto: true,
  });

  if (res && res.ok === false) {
    return { sent: false, reason: res.error || "send_failed" };
  }

  ensureBalanceRow(customerId);
  db.prepare(
    "UPDATE cashback_balances SET level2_notified_at = DATETIME('now'), updated_at = DATETIME('now') WHERE customer_id = ? AND level2_notified_at IS NULL",
  ).run(customerId);

  return { sent: true, telegram_message_id: res?.telegram_message_id || null };
}

export function formatCashbackByn(minor) {
  const safeMinor = Math.max(0, Math.round(Math.abs(Number(minor || 0))));
  return (safeMinor / 100).toFixed(2).replace(/\.00$/, "");
}

export function renderManualAdjustMessage({
  deltaMinor,
  balanceAfterMinor,
  note = "",
  customerName = "",
  settings = getCashbackSettings(),
}) {
  const isCredit = Number(deltaMinor) > 0;
  const fallbackTemplate = isCredit ? DEFAULT_MANUAL_CREDIT_MESSAGE : DEFAULT_MANUAL_DEBIT_MESSAGE;
  const rawSetting = isCredit ? settings.manual_credit_notify_message : settings.manual_debit_notify_message;
  const rawTemplate = typeof rawSetting === "string" && rawSetting.trim() ? rawSetting : fallbackTemplate;

  const amountStr = formatCashbackByn(deltaMinor);
  const balanceStr = formatCashbackByn(balanceAfterMinor);
  const actionStr = isCredit ? "начислил" : "списал";
  const noteStr = escapeTelegramHtml(String(note || "").trim());
  const customerNameStr = escapeTelegramHtml(String(customerName || "").trim());

  return convertLegacyTelegramMarkup(rawTemplate)
    .replace(/\{amount\}/g, amountStr)
    .replace(/\{cashback\}/g, amountStr)
    .replace(/\{cashback_amount\}/g, amountStr)
    .replace(/\{cashback_balance\}/g, balanceStr)
    .replace(/\{balance\}/g, balanceStr)
    .replace(/\{action\}/g, actionStr)
    .replace(/\{note\}/g, noteStr)
    .replace(/\{customer_name\}/g, customerNameStr);
}

/** Отправляет клиенту уведомление в Telegram после ручного начисления или списания кэшбэка. */
export async function notifyCustomerManualCashbackAdjust({
  customerId,
  deltaMinor,
  balanceAfterMinor,
  note = "",
  sender = sendViaUserbot,
}) {
  if (!customerId) return { sent: false, reason: "missing_customer" };
  if (!Number.isFinite(Number(deltaMinor)) || Number(deltaMinor) === 0) {
    return { sent: false, reason: "zero_delta" };
  }
  const settings = getCashbackSettings();
  if (settings.manual_notify_enabled === false) return { sent: false, reason: "disabled" };

  if (getActiveBlockForCustomerId(String(customerId))) return { sent: false, reason: "customer_blocked" };

  const customer = db
    .prepare("SELECT id, telegram_id, telegram_username, first_name, last_name FROM customers WHERE id = ? AND deleted_at IS NULL")
    .get(String(customerId));
  const chatId = customer?.telegram_id ? String(customer.telegram_id).trim() : "";
  if (!chatId) return { sent: false, reason: "missing_telegram_id" };

  try {
    assertOutgoingRecipientAllowed({ chatId, username: customer.telegram_username, context: "cashback.manual_adjust" });
  } catch (err) {
    return { sent: false, reason: err?.code || "beta_blocked" };
  }

  const customerName = [customer.first_name, customer.last_name].filter(Boolean).join(" ").trim()
    || (customer.telegram_username ? `@${String(customer.telegram_username).replace(/^@/, "")}` : "");
  const effectiveBalanceMinor = balanceAfterMinor != null ? Number(balanceAfterMinor) : getBalanceMinor(customerId);

  const text = renderManualAdjustMessage({
    deltaMinor: Number(deltaMinor),
    balanceAfterMinor: effectiveBalanceMinor,
    note,
    customerName,
    settings,
  });

  const res = await sender({
    chatId,
    text,
    parseMode: TELEGRAM_HTML_PARSE_MODE,
    username: customer.telegram_username || undefined,
    auto: true,
  });

  if (res && res.ok === false) {
    return { sent: false, reason: res.error || "send_failed" };
  }

  return { sent: true, telegram_message_id: res?.telegram_message_id || null };
}

/** Откат начисления при отмене/откате выдачи. */
export function revertAccrualForOrder(orderId) {
  const row = db
    .prepare(
      `SELECT customer_id, reason, delta_minor
       FROM cashback_ledger
       WHERE order_id = ? AND reason IN ('order_issue', 'order_issue_revert')
       ORDER BY rowid DESC LIMIT 1`,
    )
    .get(orderId);
  if (!row || row.reason !== "order_issue" || Number(row.delta_minor || 0) <= 0) {
    return null;
  }
  addCashbackMinor({
    customerId: row.customer_id,
    deltaMinor: -Number(row.delta_minor),
    reason: "order_issue_revert",
    orderId,
  });
  return row.customer_id;
}

/**
 * Проверка заявки на списание в чекауте.
 * redemptionByn — кратно 1 BYN, не больше баланса и не больше maxPercent% суммы заказа.
 */
export function validateRedemption({ customerId, redemptionByn, orderTotalByn }) {
  const settings = getCashbackSettings();
  if (!Number.isFinite(Number(redemptionByn)) || redemptionByn <= 0) {
    return { ok: false, error: "invalid_amount" };
  }
  if (Math.abs(redemptionByn - Math.round(redemptionByn)) > 1e-9) {
    return { ok: false, error: "not_whole_ruble" };
  }
  if (isCashbackFrozen(customerId)) {
    return { ok: false, error: "cashback_frozen" };
  }
  const balanceMinor = getBalanceMinor(customerId);
  const requestedMinor = toMinor(redemptionByn);
  if (requestedMinor > balanceMinor) {
    return { ok: false, error: "insufficient_balance" };
  }
  const maxPercent = Number(settings.max_redemption_percent ?? 100);
  if (requestedMinor < Math.round(Number(settings.min_redemption_minor) || 0)) {
    return { ok: false, error: "below_min_redemption", minByn: toByn(Math.round(Number(settings.min_redemption_minor) || 0)) };
  }
  const capMinor = Math.floor((toMinor(orderTotalByn) * maxPercent) / 100);
  if (requestedMinor > capMinor) {
    return { ok: false, error: "redemption_cap_exceeded", capByn: toByn(capMinor) };
  }
  return { ok: true };
}

export function redeemForOrder({ orderId, customerId, redemptionByn }) {
  addCashbackMinor({
    customerId,
    deltaMinor: -toMinor(redemptionByn),
    reason: "order_redemption",
    orderId,
  });
  db.prepare(
    "INSERT INTO order_cashback_redemptions (order_id, customer_id, units_minor) VALUES (?, ?, ?)",
  ).run(orderId, customerId, toMinor(redemptionByn));
  // Дублируем сумму на самом заказе для отображения/отчётности.
  db.prepare("UPDATE orders SET cashback_redeemed_minor = ? WHERE id = ?").run(
    toMinor(redemptionByn),
    orderId,
  );
}

/** Откат списания при отмене заказа. */
export function revertRedemptionForOrder(orderId) {
  const row = db.prepare("SELECT customer_id, units_minor FROM order_cashback_redemptions WHERE order_id = ?").get(orderId);
  if (!row) return null;
  addCashbackMinor({
    customerId: row.customer_id,
    deltaMinor: Number(row.units_minor),
    reason: "order_redemption_revert",
    orderId,
  });
  db.prepare("DELETE FROM order_cashback_redemptions WHERE order_id = ?").run(orderId);
  db.prepare("UPDATE orders SET cashback_redeemed_minor = 0 WHERE id = ?").run(orderId);
  return row.customer_id;
}

/** Виджет клиента: баланс, уровень, ставка, накопленные розничные покупки и шкала от заказа. */
export function getCustomerCashbackSummary(customerId) {
  const row = getBalanceRow(customerId);
  const lifetimeSpentMinor = getLifetimeSpentMinor(customerId);
  const rawOverride = row?.manual_level_override ?? null;
  const manualOverride = rawOverride == null ? null : (Number(rawOverride) >= 2 ? 2 : 1);
  const settings = getCashbackSettings();
  const level = resolveLevel(lifetimeSpentMinor, manualOverride, settings);
  const frozen = isCashbackFrozen(customerId);
  const rate = getRateForLevel(level, { settings });
  const orderTiers = settings.order_tiers || DEFAULT_ORDER_TIERS;
  const maxTierRate = orderTiers.reduce((max, t) => Math.max(max, Number(t.rate || 0)), rate);
  const level2 = (settings.levels || []).find((l) => Number(l.level) === 2);
  const nextThresholdByn = level === 1 ? (level2?.min_byn ?? null) : null;
  const nextLevelRate = level === 1 && level2 ? Number(level2.rate) : null;
  return {
    balanceMinor: Number(row?.balance_minor || 0),
    lifetimeSpentMinor,
    yearSpentMinor: lifetimeSpentMinor,
    level,
    manualLevelOverride: manualOverride,
    rate,
    maxRate: level >= 2 ? maxTierRate : rate,
    nextLevelRate,
    frozen,
    nextLevelAt: nextThresholdByn == null ? null : Math.round(Number(nextThresholdByn) * 100),
    orderTiers,
    // Ограничения списания — клиент показывает их в чекауте.
    minRedemptionMinor: Number(settings.min_redemption_minor || 0),
    maxRedemptionPercent: Number(settings.max_redemption_percent ?? 50),
    /** Целые рубли на балансе: столько можно списать за раз. */
    redeemableMinor: Math.max(0, Math.floor(Number(row?.balance_minor || 0) / 100) * 100),
  };
}

// ---------------------------------------------------------------------------
// Перенос штампов (одноразовая кнопка в CRM)
// ---------------------------------------------------------------------------

/** Несовершенство схемы: есть оптовые клиенты без розничных заказов — им штампы не переносим. */
function hadOnlyWholesaleOrders(customerId) {
  const retail = db
    .prepare("SELECT COUNT(*) AS c FROM orders WHERE customer_id = ? AND COALESCE(is_wholesale, 0) = 0")
    .get(customerId);
  const wholesale = db
    .prepare("SELECT COUNT(*) AS c FROM orders WHERE customer_id = ? AND COALESCE(is_wholesale, 0) = 1")
    .get(customerId);
  return retail.c === 0 && wholesale.c > 0;
}

/** Предпросмотр переноса: сколько штампов и клиентов, во что это превратится. */
export function previewStampsMigration() {
  const conversionMinor = Math.round(Number(getCashbackSettings().stamp_conversion_minor) || 100);
  const row = db
    .prepare(
      `SELECT SUM(b.balance) AS stamps, COUNT(DISTINCT b.customer_id) AS customers
       FROM customer_loyalty_balances b
       JOIN customers c ON c.id = b.customer_id
       WHERE b.balance > 0 AND c.deleted_at IS NULL`,
    )
    .get();
  const stamps = Number(row?.stamps || 0);
  const customers = Number(row?.customers || 0);
  return {
    stamps,
    customers,
    conversionByn: conversionMinor / 100,
    totalByn: Math.round((stamps * conversionMinor) / 100) / 100,
  };
}

export function migrateStampsToCashback({ actor }) {
  const already = db.prepare("SELECT value FROM cashback_meta WHERE key = 'stamps_migrated_at'").get();
  if (already?.value) {
    return { ok: false, error: "already_migrated", migratedAt: already.value };
  }

  const conversionMinor = Math.round(Number(getCashbackSettings().stamp_conversion_minor) || 100);
  const customers = db
    .prepare(
      `SELECT b.customer_id, SUM(b.balance) AS stamps
       FROM customer_loyalty_balances b
       JOIN customers c ON c.id = b.customer_id
       WHERE b.balance > 0 AND c.deleted_at IS NULL
       GROUP BY b.customer_id`,
    )
    .all();

  let migrated = 0;
  let skippedWholesaleOnly = 0;
  let totalMinor = 0;
  const tx = db.transaction(() => {
    for (const row of customers) {
      if (hadOnlyWholesaleOrders(row.customer_id)) {
        skippedWholesaleOnly += 1;
        continue;
      }
      const amountMinor = Math.round(Number(row.stamps) * conversionMinor);
      if (amountMinor <= 0) continue;
      addCashbackMinor({
        customerId: row.customer_id,
        deltaMinor: amountMinor,
        reason: "stamps_migration",
        note: `Перенос ${row.stamps} штампов`,
        actor,
      });
      migrated += 1;
      totalMinor += amountMinor;
    }
    db.prepare("UPDATE cashback_meta SET value = DATETIME('now'), updated_at = DATETIME('now') WHERE key = 'stamps_migrated_at'").run();
  });
  tx();

  return { ok: true, migrated, skippedWholesaleOnly, totalMinor, conversionByn: conversionMinor / 100 };
}

export function getCustomerLoyaltyStamps(customerId) {
  if (!customerId) return 0;
  const row = db
    .prepare(
      `SELECT SUM(balance) AS stamps
       FROM customer_loyalty_balances
       WHERE customer_id = ? AND balance > 0`,
    )
    .get(String(customerId));
  return Math.max(0, Number(row?.stamps || 0));
}

export function migrateCustomerStampsToCashback({ customerId, rateByn = 1, actor = "crm.customer-hub" }) {
  const id = String(customerId || "").trim();
  if (!id) return { ok: false, error: "customer_required" };
  const parsedRate = Number(rateByn);
  if (!Number.isFinite(parsedRate) || parsedRate <= 0 || parsedRate > 1000) {
    return { ok: false, error: "invalid_rate" };
  }
  const conversionMinor = Math.round(parsedRate * 100);
  if (conversionMinor <= 0) {
    return { ok: false, error: "invalid_rate" };
  }

  const tx = db.transaction(() => {
    const stamps = getCustomerLoyaltyStamps(id);
    if (stamps <= 0) {
      return { ok: false, error: "no_stamps" };
    }
    const amountMinor = Math.round(stamps * conversionMinor);
    if (amountMinor <= 0) {
      return { ok: false, error: "invalid_amount" };
    }
    db.prepare(
      `UPDATE customer_loyalty_balances
       SET balance = 0, updated_at = DATETIME('now')
       WHERE customer_id = ? AND balance > 0`,
    ).run(id);
    addCashbackMinor({
      customerId: id,
      deltaMinor: amountMinor,
      reason: "stamps_migration",
      note: `Перенос ${stamps} штампов (${parsedRate} BYN/шт.)`,
      actor,
    });
    return {
      ok: true,
      stamps,
      amountMinor,
      rateByn: conversionMinor / 100,
      summary: getCustomerCashbackSummary(id),
    };
  });

  return tx();
}
