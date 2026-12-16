import { db } from "../db.js";

/**
 * Кэшбэк: уровни по сумме выданных заказов за календарный год,
 * начисление при выдаче, списание в чекауте кратно 1 BYN.
 * Все деньги — целые копейки (minor units). Правила см. docs/cashback-rules.md.
 */

export const CASHBACK_LEVELS = [
  { level: 1, min_minor: 0, rate: 3 },
  { level: 2, min_minor: 50000, rate: 5 },
  { level: 3, min_minor: 100000, rate: 7 },
];

const DEFAULT_SETTINGS = {
  /** Минимальная сумма списания за раз, копейки. */
  min_redemption_minor: 100,
  /** Списание не больше этой доли суммы заказа, проценты. */
  max_redemption_percent: 50,
  /** Ставка кэшбэка для оптовых заказов, проценты. */
  wholesale_rate: 1,
  /** Сколько кэшбэка даёт один штамп при переносе, копейки. */
  stamp_conversion_minor: 100,
  levels: CASHBACK_LEVELS.map((l) => ({ level: l.level, min_byn: l.min_minor / 100, rate: l.rate })),
};

export function toMinor(byn) {
  return Math.round(Number(byn || 0) * 100);
}

export function toByn(minor) {
  return Math.round(Number(minor || 0)) / 100;
}

export function getCashbackSettings() {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'cashback_settings'").get();
  if (!row) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(row.value);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function setCashbackSettings(patch) {
  const next = { ...getCashbackSettings(), ...patch };
  db.prepare(
    "INSERT INTO settings (key, value) VALUES ('cashback_settings', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run(JSON.stringify(next));
  return next;
}

/** Сумма выданных заказов клиента за календарный год (копейки). POS-продажи мимо кэшбэка — их тут нет. */
export function getYearSpentMinor(customerId, year = new Date().getFullYear()) {
  const from = `${year}-01-01`;
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(final_amount), 0) AS s
       FROM orders
       WHERE customer_id = ?
         AND status IN ('delivered', 'completed')
         AND paid_at >= ?`,
    )
    .get(customerId, from);
  return Math.round(Number(row?.s || 0) * 100);
}

export function resolveLevel(yearSpentMinor, manualOverride) {
  if (manualOverride != null && manualOverride >= 1 && manualOverride <= 3) {
    return manualOverride;
  }
  if (yearSpentMinor > 100000) return 3;
  if (yearSpentMinor >= 50000) return 2;
  return 1;
}

export function getRateForLevel(level, { wholesale = false } = {}) {
  if (wholesale) return Number(getCashbackSettings().wholesale_rate) || 0;
  const settings = getCashbackSettings();
  const found = (settings.levels || []).find((l) => Number(l.level) === Number(level));
  return Number(found?.rate ?? 3);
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

/** Начисление при выдаче заказа. База = final_amount (уже после всех скидок и списаний). */
export function accrueForIssuedOrder({ orderId, customerId, finalAmountByn, isWholesale, actor }) {
  if (!customerId) return null;
  if (isCashbackFrozen(customerId)) return null;
  if (getBalanceRow(customerId) === null) ensureBalanceRow(customerId);

  const level = resolveLevel(getYearSpentMinor(customerId), getBalanceRow(customerId)?.manual_level_override ?? null);
  const rate = getRateForLevel(level, { wholesale: Boolean(isWholesale) });
  if (rate <= 0) return null;

  const baseMinor = toMinor(finalAmountByn);
  const accrualMinor = Math.floor((baseMinor * rate) / 100);
  if (accrualMinor <= 0) return null;

  addCashbackMinor({
    customerId,
    deltaMinor: accrualMinor,
    reason: "order_issue",
    orderId,
    actor,
    note: `Начисление ${rate}% от ${finalAmountByn} BYN`,
  });
  return { accrualMinor, rate, level };
}

/** Откат начисления при отмене/откате выдачи. */
export function revertAccrualForOrder(orderId) {
  const row = db
    .prepare("SELECT customer_id, delta_minor FROM cashback_ledger WHERE order_id = ? AND reason = 'order_issue' ORDER BY created_at DESC LIMIT 1")
    .get(orderId);
  if (!row) return null;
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

/** Виджет клиента: баланс, уровень, ставка, сумма года и лимиты списания. */
export function getCustomerCashbackSummary(customerId) {
  const row = getBalanceRow(customerId);
  const yearSpentMinor = getYearSpentMinor(customerId);
  const manualOverride = row?.manual_level_override ?? null;
  const level = resolveLevel(yearSpentMinor, manualOverride);
  const frozen = isCashbackFrozen(customerId);
  const settings = getCashbackSettings();
  const levels = settings.levels || CASHBACK_LEVELS.map((l) => ({ level: l.level, min_byn: l.min_minor / 100 }));
  const nextThresholdByn = levels.find((l) => Number(l.level) === level + 1)?.min_byn ?? null;
  return {
    balanceMinor: Number(row?.balance_minor || 0),
    yearSpentMinor,
    level,
    manualLevelOverride: manualOverride,
    rate: getRateForLevel(level),
    frozen,
    nextLevelAt: nextThresholdByn == null ? null : Math.round(Number(nextThresholdByn) * 100),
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
