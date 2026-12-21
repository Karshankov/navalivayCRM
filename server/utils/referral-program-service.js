import { randomBytes, randomUUID } from "node:crypto";
import { db } from "../db.js";
import { addCashbackMinor, toByn } from "./cashback-service.js";
import { ACTIVE_BLOCK_PREDICATE } from "./customer-blocks.js";
import {
  isCustomerAccessAuthorized,
  isDisallowedInviterUsername,
  markReferralAuthorized,
} from "./referral-authorization.js";

export const REFERRAL_PROGRAM_STATUS = Object.freeze({
  ACTIVE: "active",
  PAUSED_NEW: "paused_new",
  PAUSED_ALL: "paused_all",
});

export const DEFAULT_REFERRAL_PROGRAM_SETTINGS = Object.freeze({
  status: REFERRAL_PROGRAM_STATUS.ACTIVE,
  required_amount_minor: 15000,
  reward_minor: 1000,
});

const REFERRAL_SETTINGS_KEY = "referral_program_settings";

function normalizeSettings(raw) {
  const status = [
    REFERRAL_PROGRAM_STATUS.ACTIVE,
    REFERRAL_PROGRAM_STATUS.PAUSED_NEW,
    REFERRAL_PROGRAM_STATUS.PAUSED_ALL,
  ].includes(raw?.status)
    ? raw.status
    : DEFAULT_REFERRAL_PROGRAM_SETTINGS.status;
  const requiredAmountMinor =
    Number.isInteger(Number(raw?.required_amount_minor)) && Number(raw.required_amount_minor) > 0
      ? Number(raw.required_amount_minor)
      : DEFAULT_REFERRAL_PROGRAM_SETTINGS.required_amount_minor;
  const rewardMinor = Number.isInteger(Number(raw?.reward_minor)) && Number(raw.reward_minor) > 0
    ? Number(raw.reward_minor)
    : DEFAULT_REFERRAL_PROGRAM_SETTINGS.reward_minor;
  return {
    status,
    required_amount_minor: requiredAmountMinor,
    reward_minor: rewardMinor,
  };
}

export function getReferralProgramSettings() {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(REFERRAL_SETTINGS_KEY);
  if (!row?.value) return { ...DEFAULT_REFERRAL_PROGRAM_SETTINGS };
  try {
    return normalizeSettings(JSON.parse(row.value));
  } catch {
    return { ...DEFAULT_REFERRAL_PROGRAM_SETTINGS };
  }
}

export function isReferralProgramActive() {
  return getReferralProgramSettings().status === REFERRAL_PROGRAM_STATUS.ACTIVE;
}

function enqueueReferralNotification({ eventType, inviterCustomerId, inviteeCustomerId, payload }) {
  const id = `${eventType}:${inviteeCustomerId}`;
  db.prepare(`
    INSERT OR IGNORE INTO referral_notifications (
      id, event_type, inviter_customer_id, invitee_customer_id,
      payload_json, status, attempts, next_attempt_at
    ) VALUES (?, ?, ?, ?, ?, 'pending', 0, DATETIME('now'))
  `).run(id, eventType, inviterCustomerId, inviteeCustomerId, JSON.stringify(payload || {}));
}

function buildCustomerDisplayName(customer) {
  if (!customer) return "Друг";
  const full = [customer.first_name, customer.last_name].filter(Boolean).join(" ").trim();
  if (full) return full;
  if (customer.telegram_username) return `@${String(customer.telegram_username).replace(/^@+/, "")}`;
  return "Новый клиент";
}

function awardReferralIfEligible({ inviteeCustomerId, orderId = null, actor = "system.referral" }) {
  const ref = db
    .prepare("SELECT * FROM customer_referrals WHERE invitee_customer_id = ?")
    .get(inviteeCustomerId);
  if (!ref || ref.reward_status !== "pending") return null;

  const requiredAmountMinor = Number(ref.required_amount_minor || 0);
  const rewardMinor = Number(ref.reward_minor || 0);
  const completedAmountMinor = Number(ref.completed_amount_minor || 0);
  if (requiredAmountMinor <= 0 || rewardMinor <= 0 || completedAmountMinor < requiredAmountMinor) {
    return null;
  }

  const claim = db
    .prepare(`
      UPDATE customer_referrals
      SET reward_status = 'rewarded',
          rewarded_at = DATETIME('now')
      WHERE invitee_customer_id = ?
        AND reward_status = 'pending'
    `)
    .run(inviteeCustomerId);
  if (claim.changes !== 1) return null;

  const invitee = db.prepare("SELECT * FROM customers WHERE id = ?").get(inviteeCustomerId);
  const inviteeName = buildCustomerDisplayName(invitee);

  addCashbackMinor({
    customerId: ref.inviter_customer_id,
    deltaMinor: rewardMinor,
    reason: "referral_reward",
    orderId,
    actor,
    note: `Реферальный бонус за ${inviteeName} (${toByn(completedAmountMinor)}/${toByn(requiredAmountMinor)} BYN)`,
  });

  const ledgerRow = db
    .prepare(
      "SELECT id FROM cashback_ledger WHERE customer_id = ? AND reason = 'referral_reward' ORDER BY created_at DESC, rowid DESC LIMIT 1",
    )
    .get(ref.inviter_customer_id);
  if (ledgerRow?.id) {
    db.prepare("UPDATE customer_referrals SET reward_ledger_id = ? WHERE invitee_customer_id = ?").run(
      ledgerRow.id,
      inviteeCustomerId,
    );
  }

  enqueueReferralNotification({
    eventType: "reward_earned",
    inviterCustomerId: ref.inviter_customer_id,
    inviteeCustomerId,
    payload: {
      reward_minor: rewardMinor,
      reward_byn: toByn(rewardMinor),
      invitee_name: inviteeName,
      required_amount_minor: requiredAmountMinor,
    },
  });

  return {
    inviter_customer_id: ref.inviter_customer_id,
    invitee_customer_id: inviteeCustomerId,
    reward_minor: rewardMinor,
    ledger_id: ledgerRow?.id || null,
  };
}

export function updateReferralProgramSettings({ status, required_amount_minor, reward_minor, apply_to_existing = false }) {
  const current = getReferralProgramSettings();
  const nextStatus = status !== undefined ? String(status) : current.status;
  if (
    ![
      REFERRAL_PROGRAM_STATUS.ACTIVE,
      REFERRAL_PROGRAM_STATUS.PAUSED_NEW,
      REFERRAL_PROGRAM_STATUS.PAUSED_ALL,
    ].includes(nextStatus)
  ) {
    const err = new Error("Недопустимый статус реферальной программы");
    err.status = 400;
    err.code = "invalid_status";
    throw err;
  }

  const nextRequiredAmountMinor =
    required_amount_minor !== undefined ? Number(required_amount_minor) : current.required_amount_minor;
  if (!Number.isInteger(nextRequiredAmountMinor) || nextRequiredAmountMinor <= 0 || nextRequiredAmountMinor > 100000000) {
    const err = new Error("Необходимая сумма покупок должна быть положительным целым числом (в копейках)");
    err.status = 400;
    err.code = "invalid_required_amount_minor";
    throw err;
  }

  const nextRewardMinor =
    reward_minor !== undefined ? Number(reward_minor) : current.reward_minor;
  if (!Number.isInteger(nextRewardMinor) || nextRewardMinor <= 0 || nextRewardMinor > 10000000) {
    const err = new Error("Сумма вознаграждения должна быть положительным целым числом (в копейках)");
    err.status = 400;
    err.code = "invalid_reward_minor";
    throw err;
  }

  const next = {
    status: nextStatus,
    required_amount_minor: nextRequiredAmountMinor,
    reward_minor: nextRewardMinor,
  };

  const tx = db.transaction(() => {
    db.prepare(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run(REFERRAL_SETTINGS_KEY, JSON.stringify(next));

    let updatedExistingCount = 0;
    let rewardedCount = 0;

    if (apply_to_existing) {
      // Обновляем только незавершённые глобальные связи; custom и rewarded/legacy не трогаем.
      const res = db
        .prepare(`
          UPDATE customer_referrals
          SET required_amount_minor = ?,
              reward_minor = ?
          WHERE reward_status = 'pending'
            AND conditions_source = 'global'
        `)
        .run(nextRequiredAmountMinor, nextRewardMinor);
      updatedExistingCount = res.changes;

      if (nextStatus !== REFERRAL_PROGRAM_STATUS.PAUSED_ALL) {
        const eligibleRows = db
          .prepare(`
            SELECT invitee_customer_id
            FROM customer_referrals
            WHERE reward_status = 'pending'
              AND conditions_source = 'global'
              AND required_amount_minor IS NOT NULL
              AND completed_amount_minor >= required_amount_minor
          `)
          .all();
        for (const row of eligibleRows) {
          const awarded = awardReferralIfEligible({
            inviteeCustomerId: row.invitee_customer_id,
            actor: "crm.referral_settings_recalc",
          });
          if (awarded) rewardedCount += 1;
        }
      }
    }

    return { settings: next, updatedExistingCount, rewardedCount };
  });

  return tx.immediate();
}

export function getEffectiveReferralTermsForInviter(inviterCustomerId) {
  const global = getReferralProgramSettings();
  const customer = db
    .prepare(
      "SELECT referral_custom_required_amount_minor, referral_custom_reward_minor FROM customers WHERE id = ?",
    )
    .get(inviterCustomerId);

  const hasCustomAmount =
    customer?.referral_custom_required_amount_minor != null &&
    Number(customer.referral_custom_required_amount_minor) > 0;
  const hasCustomReward =
    customer?.referral_custom_reward_minor != null &&
    Number(customer.referral_custom_reward_minor) > 0;

  const isCustom = hasCustomAmount || hasCustomReward;
  return {
    required_amount_minor: hasCustomAmount
      ? Number(customer.referral_custom_required_amount_minor)
      : global.required_amount_minor,
    reward_minor: hasCustomReward
      ? Number(customer.referral_custom_reward_minor)
      : global.reward_minor,
    conditions_source: isCustom ? "custom" : "global",
    custom_required_amount_minor: hasCustomAmount ? Number(customer.referral_custom_required_amount_minor) : null,
    custom_reward_minor: hasCustomReward ? Number(customer.referral_custom_reward_minor) : null,
  };
}

export function setCustomerCustomReferralTerms(customerId, { required_amount_minor, reward_minor }) {
  const customer = db.prepare("SELECT id FROM customers WHERE id = ?").get(customerId);
  if (!customer) {
    const err = new Error("Клиент не найден");
    err.status = 404;
    err.code = "customer_not_found";
    throw err;
  }

  let customAmountMinor = null;
  if (required_amount_minor !== null && required_amount_minor !== undefined && required_amount_minor !== "") {
    const num = Number(required_amount_minor);
    if (!Number.isInteger(num) || num <= 0 || num > 100000000) {
      const err = new Error("Необходимая сумма покупок должна быть положительной");
      err.status = 400;
      err.code = "invalid_required_amount_minor";
      throw err;
    }
    customAmountMinor = num;
  }

  let customRewardMinor = null;
  if (reward_minor !== null && reward_minor !== undefined && reward_minor !== "") {
    const num = Number(reward_minor);
    if (!Number.isInteger(num) || num <= 0 || num > 10000000) {
      const err = new Error("Сумма вознаграждения должна быть положительной");
      err.status = 400;
      err.code = "invalid_reward_minor";
      throw err;
    }
    customRewardMinor = num;
  }

  db.prepare(`
    UPDATE customers
    SET referral_custom_required_amount_minor = ?,
        referral_custom_reward_minor = ?,
        updated_at = DATETIME('now')
    WHERE id = ?
  `).run(customAmountMinor, customRewardMinor, customerId);

  return getEffectiveReferralTermsForInviter(customerId);
}

function hasCustomerIssuedOrderOrLegacy(customer) {
  if (!customer) return false;
  if (customer.access_authorization_source === "legacy") return true;
  const issued = db
    .prepare("SELECT 1 FROM orders WHERE customer_id = ? AND status IN ('completed', 'delivered') LIMIT 1")
    .get(customer.id);
  return Boolean(issued);
}

function isCustomerBlockedOrInviteBanned(customerId) {
  const activeBlock = db
    .prepare(`
      SELECT 1 FROM customer_blocks
      WHERE customer_id = ?
        AND ${ACTIVE_BLOCK_PREDICATE}
      LIMIT 1
    `)
    .get(customerId);
  if (activeBlock) return "customer_blocked";

  const inviteBan = db
    .prepare("SELECT 1 FROM customer_invite_bans WHERE customer_id = ? AND active = 1 LIMIT 1")
    .get(customerId);
  if (inviteBan) return "invite_banned";

  return null;
}

export function canCustomerInvite(customerId) {
  if (!customerId) return { ok: false, reason: "customer_not_found" };
  const program = getReferralProgramSettings();
  if (program.status !== REFERRAL_PROGRAM_STATUS.ACTIVE) {
    return { ok: false, reason: "program_disabled" };
  }
  const customer = db
    .prepare("SELECT * FROM customers WHERE id = ? AND deleted_at IS NULL")
    .get(customerId);
  if (!customer) return { ok: false, reason: "customer_not_found" };

  const blockReason = isCustomerBlockedOrInviteBanned(customerId);
  if (blockReason) return { ok: false, reason: blockReason };

  if (!hasCustomerIssuedOrderOrLegacy(customer)) {
    return { ok: false, reason: "no_issued_order" };
  }
  return { ok: true, customer };
}

export function createReferralInviteLink(customerId) {
  const check = canCustomerInvite(customerId);
  if (!check.ok) {
    const err = new Error("Создание реферальной ссылки недоступно");
    err.status = check.reason === "program_disabled" ? 403 : 400;
    err.code = check.reason;
    throw err;
  }

  const id = `ril_${randomUUID()}`;
  const token = randomBytes(16).toString("base64url");
  db.prepare(`
    INSERT INTO referral_invite_links (id, token, inviter_customer_id, status)
    VALUES (?, ?, ?, 'active')
  `).run(id, token, customerId);

  return {
    id,
    token,
    start_param: `ref_${token}`,
  };
}

export function attachReferralProgramTerms({ inviteeCustomerId, inviterCustomerId, inviteLinkId = null }) {
  const terms = getEffectiveReferralTermsForInviter(inviterCustomerId);
  db.prepare(`
    UPDATE customer_referrals
    SET invite_link_id = COALESCE(invite_link_id, ?),
        required_amount_minor = COALESCE(required_amount_minor, ?),
        reward_minor = COALESCE(reward_minor, ?),
        conditions_source = CASE WHEN reward_status = 'legacy' THEN 'legacy' ELSE ? END,
        reward_status = CASE WHEN reward_status = 'legacy' THEN 'pending' ELSE reward_status END
    WHERE invitee_customer_id = ?
  `).run(inviteLinkId, terms.required_amount_minor, terms.reward_minor, terms.conditions_source, inviteeCustomerId);

  const invitee = db.prepare("SELECT * FROM customers WHERE id = ?").get(inviteeCustomerId);
  enqueueReferralNotification({
    eventType: "new_referral",
    inviterCustomerId,
    inviteeCustomerId,
    payload: {
      invitee_name: buildCustomerDisplayName(invitee),
      required_amount_minor: terms.required_amount_minor,
      reward_minor: terms.reward_minor,
      reward_byn: toByn(terms.reward_minor),
    },
  });

  return terms;
}

export function parseReferralStartParam(startParam) {
  const raw = String(startParam || "").trim();
  if (!raw.startsWith("ref_")) return null;
  const token = raw.slice(4).trim();
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(token)) return { invalid: true, token: "" };
  return { invalid: false, token };
}

/**
 * Атомарная обработка перехода по реферальной ссылке startapp=ref_<token>.
 * Возвращает null, если startParam не является реферальной ссылкой.
 */
export function redeemReferralInviteLink({ startParam, identity, upsertCustomer }) {
  const parsed = parseReferralStartParam(startParam);
  if (!parsed) return null;
  if (parsed.invalid) return { outcome: "invalid_link" };
  if (!identity?.telegramId) return { outcome: "invalid_identity" };

  const tx = db.transaction(() => {
    const link = db
      .prepare("SELECT * FROM referral_invite_links WHERE token = ?")
      .get(parsed.token);
    if (!link) return { outcome: "invalid_link" };

    const existingCustomer = db
      .prepare("SELECT * FROM customers WHERE telegram_id = ?")
      .get(String(identity.telegramId));

    // Существующий клиент (или сам владелец ссылки, или повторно зашедший по своей ссылке приглашённый):
    // ссылку НЕ расходуем, связи НЕ меняем.
    if (existingCustomer) {
      if (existingCustomer.deleted_at) {
        return { outcome: "invalid_link" };
      }
      if (
        isCustomerAccessAuthorized(existingCustomer) ||
        link.used_by_customer_id === existingCustomer.id ||
        link.inviter_customer_id === existingCustomer.id
      ) {
        return { outcome: "existing_customer", customer: existingCustomer };
      }
    }

    const program = getReferralProgramSettings();
    if (program.status !== REFERRAL_PROGRAM_STATUS.ACTIVE) {
      return { outcome: "program_disabled" };
    }

    if (link.status !== "active") {
      return { outcome: "link_exhausted" };
    }

    const inviter = db
      .prepare("SELECT * FROM customers WHERE id = ? AND deleted_at IS NULL")
      .get(link.inviter_customer_id);
    if (!inviter) return { outcome: "invalid_link" };

    if (
      isCustomerBlockedOrInviteBanned(inviter.id) ||
      isDisallowedInviterUsername(inviter.telegram_username) ||
      !hasCustomerIssuedOrderOrLegacy(inviter)
    ) {
      return { outcome: "invalid_link" };
    }

    const customer = upsertCustomer(identity);
    if (!customer) {
      throw new Error("customer_upsert_failed");
    }

    // Двойная защита от самоприглашения и гонки при параллельном запросе.
    if (customer.id === inviter.id) {
      return { outcome: "existing_customer", customer };
    }

    const existingRef = db
      .prepare("SELECT 1 FROM customer_referrals WHERE invitee_customer_id = ?")
      .get(customer.id);
    if (existingRef) {
      return { outcome: "existing_customer", customer };
    }

    const claim = db
      .prepare(`
        UPDATE referral_invite_links
        SET status = 'used',
            used_by_customer_id = ?,
            used_at = DATETIME('now')
        WHERE id = ?
          AND status = 'active'
      `)
      .run(customer.id, link.id);
    if (claim.changes !== 1) {
      return { outcome: "link_exhausted" };
    }

    markReferralAuthorized({
      customerId: customer.id,
      telegramId: identity.telegramId,
      inviter,
      submittedUsername: inviter.telegram_username || "",
      orderId: null,
    });

    const terms = attachReferralProgramTerms({
      inviteeCustomerId: customer.id,
      inviterCustomerId: inviter.id,
      inviteLinkId: link.id,
    });

    return {
      outcome: "auto_authorized",
      customer,
      inviter,
      terms,
    };
  });

  return tx.immediate();
}

export function handleOrderDeliveredForReferral({ orderId, customerId, actor = "crm.issue" }) {
  if (!orderId || !customerId) return null;
  const program = getReferralProgramSettings();
  // Режим 2: полная приостановка — заказы не учитываются даже после повторного включения.
  if (program.status === REFERRAL_PROGRAM_STATUS.PAUSED_ALL) {
    return null;
  }

  const ref = db
    .prepare("SELECT * FROM customer_referrals WHERE invitee_customer_id = ?")
    .get(customerId);
  if (!ref || ref.reward_status === "legacy") return null;

  const orderRow = db.prepare("SELECT final_amount FROM orders WHERE id = ?").get(orderId);
  const orderAmountMinor = Math.max(0, Math.round(Number(orderRow?.final_amount || 0) * 100));

  const credit = db
    .prepare(`
      INSERT OR IGNORE INTO referral_order_credits (
        order_id, invitee_customer_id, inviter_customer_id, status, order_amount_minor
      ) VALUES (?, ?, ?, 'counted', ?)
    `)
    .run(orderId, customerId, ref.inviter_customer_id, orderAmountMinor);
  if (credit.changes !== 1) return null;

  const counted = db
    .prepare(
      "SELECT COUNT(*) AS c, COALESCE(SUM(order_amount_minor), 0) AS total_minor FROM referral_order_credits WHERE invitee_customer_id = ? AND status = 'counted'",
    )
    .get(customerId);
  const completedOrdersCount = Number(counted?.c || 0);
  const completedAmountMinor = Number(counted?.total_minor || 0);

  db.prepare(`
    UPDATE customer_referrals
    SET completed_orders_count = ?,
        completed_amount_minor = ?
    WHERE invitee_customer_id = ?
  `).run(completedOrdersCount, completedAmountMinor, customerId);

  return awardReferralIfEligible({ inviteeCustomerId: customerId, orderId, actor });
}

export function handleOrderRevertedForReferral({ orderId }) {
  if (!orderId) return null;
  const row = db
    .prepare("SELECT * FROM referral_order_credits WHERE order_id = ? AND status = 'counted'")
    .get(orderId);
  if (!row) return null;

  const ref = db
    .prepare("SELECT * FROM customer_referrals WHERE invitee_customer_id = ?")
    .get(row.invitee_customer_id);
  if (!ref || ref.reward_status === "legacy") return null;

  db.prepare(`
    UPDATE referral_order_credits
    SET status = 'reverted',
        reverted_at = DATETIME('now')
    WHERE order_id = ?
  `).run(orderId);

  const counted = db
    .prepare(
      "SELECT COUNT(*) AS c, COALESCE(SUM(order_amount_minor), 0) AS total_minor FROM referral_order_credits WHERE invitee_customer_id = ? AND status = 'counted'",
    )
    .get(row.invitee_customer_id);
  const completedOrdersCount = Number(counted?.c || 0);
  const completedAmountMinor = Number(counted?.total_minor || 0);

  db.prepare(`
    UPDATE customer_referrals
    SET completed_orders_count = ?,
        completed_amount_minor = ?
    WHERE invitee_customer_id = ?
  `).run(completedOrdersCount, completedAmountMinor, row.invitee_customer_id);

  return {
    invitee_customer_id: row.invitee_customer_id,
    completed_orders_count: completedOrdersCount,
    completed_amount_minor: completedAmountMinor,
  };
}

export function getCustomerReferralOverview(customerId) {
  const program = getReferralProgramSettings();
  const inviteCheck = canCustomerInvite(customerId);
  const effectiveTerms = getEffectiveReferralTermsForInviter(customerId);

  const invitedByRow = db
    .prepare(`
      SELECT
        cr.authorized_at,
        inv.id AS inviter_id,
        inv.first_name AS inviter_first_name,
        inv.last_name AS inviter_last_name,
        inv.telegram_username AS inviter_username
      FROM customer_referrals cr
      JOIN customers inv ON inv.id = cr.inviter_customer_id
      WHERE cr.invitee_customer_id = ?
    `)
    .get(customerId);

  const referralRows = db
    .prepare(`
      SELECT
        cr.invitee_customer_id,
        cr.required_amount_minor,
        cr.reward_minor,
        cr.completed_orders_count,
        cr.completed_amount_minor,
        cr.reward_status,
        cr.rewarded_at,
        cr.authorized_at,
        c.first_name,
        c.last_name,
        c.telegram_username
      FROM customer_referrals cr
      JOIN customers c ON c.id = cr.invitee_customer_id
      WHERE cr.inviter_customer_id = ?
      ORDER BY cr.authorized_at DESC
    `)
    .all(customerId);

  const referrals = referralRows.map((row) => ({
    customer_id: row.invitee_customer_id,
    name: buildCustomerDisplayName(row),
    username: row.telegram_username ? String(row.telegram_username).replace(/^@+/, "") : null,
    completed_orders: Number(row.completed_orders_count || 0),
    completed_amount_minor: Number(row.completed_amount_minor || 0),
    required_amount_minor: row.required_amount_minor != null ? Number(row.required_amount_minor) : null,
    reward_minor: row.reward_minor != null ? Number(row.reward_minor) : null,
    reward_status: row.reward_status || "legacy",
    rewarded_at: row.rewarded_at || null,
    joined_at: row.authorized_at || null,
  }));

  const payoutRows = db
    .prepare(`
      SELECT id, order_id, delta_minor, note, created_at
      FROM cashback_ledger
      WHERE customer_id = ?
        AND reason = 'referral_reward'
      ORDER BY created_at DESC, rowid DESC
      LIMIT 50
    `)
    .all(customerId);

  const totalEarnedMinor = payoutRows.reduce(
    (sum, row) => sum + Math.max(0, Number(row.delta_minor || 0)),
    0,
  );

  return {
    program_status: program.status,
    can_invite: inviteCheck.ok,
    cannot_invite_reason: inviteCheck.ok ? null : inviteCheck.reason,
    terms: {
      required_amount_minor: effectiveTerms.required_amount_minor,
      reward_minor: effectiveTerms.reward_minor,
      conditions_source: effectiveTerms.conditions_source,
    },
    invited_by: invitedByRow
      ? {
          customer_id: invitedByRow.inviter_id,
          name: buildCustomerDisplayName({
            first_name: invitedByRow.inviter_first_name,
            last_name: invitedByRow.inviter_last_name,
            telegram_username: invitedByRow.inviter_username,
          }),
          username: invitedByRow.inviter_username
            ? String(invitedByRow.inviter_username).replace(/^@+/, "")
            : null,
          joined_at: invitedByRow.authorized_at,
        }
      : null,
    referrals,
    total_earned_minor: totalEarnedMinor,
    payout_history: payoutRows.map((row) => ({
      id: row.id,
      amount_minor: Number(row.delta_minor || 0),
      note: row.note || "",
      created_at: row.created_at,
    })),
  };
}

export function getCrmCustomerReferralDetails(customerId) {
  const effectiveTerms = getEffectiveReferralTermsForInviter(customerId);
  const referralRows = db
    .prepare(`
      SELECT
        cr.invitee_customer_id,
        cr.required_amount_minor,
        cr.reward_minor,
        cr.completed_orders_count,
        cr.completed_amount_minor,
        cr.reward_status,
        cr.rewarded_at,
        cr.authorized_at,
        cr.conditions_source,
        c.first_name,
        c.last_name,
        c.telegram_username,
        c.telegram_id
      FROM customer_referrals cr
      JOIN customers c ON c.id = cr.invitee_customer_id
      WHERE cr.inviter_customer_id = ?
      ORDER BY cr.authorized_at DESC
    `)
    .all(customerId);

  return {
    custom_terms: {
      required_amount_minor: effectiveTerms.custom_required_amount_minor,
      reward_minor: effectiveTerms.custom_reward_minor,
    },
    effective_terms: {
      required_amount_minor: effectiveTerms.required_amount_minor,
      reward_minor: effectiveTerms.reward_minor,
      conditions_source: effectiveTerms.conditions_source,
    },
    referrals: referralRows.map((row) => ({
      customer_id: row.invitee_customer_id,
      telegram_id: row.telegram_id || null,
      telegram_username: row.telegram_username ? String(row.telegram_username).replace(/^@+/, "") : null,
      name: buildCustomerDisplayName(row),
      completed_orders: Number(row.completed_orders_count || 0),
      completed_amount_minor: Number(row.completed_amount_minor || 0),
      required_amount_minor: row.required_amount_minor != null ? Number(row.required_amount_minor) : null,
      reward_minor: row.reward_minor != null ? Number(row.reward_minor) : null,
      reward_status: row.reward_status || "legacy",
      conditions_source: row.conditions_source || "legacy",
      rewarded_at: row.rewarded_at || null,
      joined_at: row.authorized_at || null,
    })),
  };
}
