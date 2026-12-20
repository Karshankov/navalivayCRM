import {
  BUSINESS_TIME_ZONE,
  getBusinessPeriodRange,
  getTimeZoneDateParts,
  shiftBusinessCalendarDate,
  toSqliteUtcString,
} from './business-time.js';
import { queryCrmFinancialStats } from './crm-financial-stats.js';
import { roundMoney } from './money.js';

const MONTH_SHORT_RU = [
  'Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн',
  'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек',
];

function parseSqliteUtcDate(value) {
  if (!value) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatCustomerDisplayName(row) {
  const full = [row?.first_name, row?.last_name].filter(Boolean).join(' ').trim();
  if (full) return full;
  if (row?.telegram_username) return `@${String(row.telegram_username).replace(/^@+/, '')}`;
  if (row?.telegram_id) return `ID ${row.telegram_id}`;
  return 'Клиент';
}

function normalizeUsername(value) {
  const clean = String(value || '').trim().replace(/^@+/, '');
  return clean || null;
}

function resolveCustomerSource(row) {
  if (row.has_referral_row || row.access_authorization_source === 'referral') {
    return row.invite_link_id ? 'referral_link' : 'referral_username';
  }
  if (row.access_authorization_source === 'staff') return 'staff';
  return 'direct';
}

function getTableColumns(db, tableName) {
  try {
    return new Set(db.prepare(`PRAGMA table_info(${tableName})`).all().map((c) => c.name));
  } catch {
    return new Set();
  }
}

function queryCohortSnapshot(db, { start, end }) {
  const from = toSqliteUtcString(start);
  const until = toSqliteUtcString(end);

  const crCols = getTableColumns(db, 'customer_referrals');
  const hasInviteLinkId = crCols.has('invite_link_id');
  const hasRewardStatus = crCols.has('reward_status');
  const hasRewardMinor = crCols.has('reward_minor');
  const hasRewardedAt = crCols.has('rewarded_at');

  const cohortRows = db.prepare(`
    SELECT
      c.id,
      c.telegram_id,
      c.telegram_username,
      c.first_name,
      c.last_name,
      c.access_authorization_source,
      COALESCE(c.access_authorized_at, c.created_at) AS joined_at,
      CASE WHEN cr.invitee_customer_id IS NOT NULL THEN 1 ELSE 0 END AS has_referral_row,
      cr.inviter_customer_id,
      cr.inviter_username_snapshot,
      ${hasInviteLinkId ? 'cr.invite_link_id' : 'NULL'} AS invite_link_id,
      ${hasRewardStatus ? 'cr.reward_status' : 'NULL'} AS reward_status,
      ${hasRewardMinor ? 'COALESCE(cr.reward_minor, 0)' : '0'} AS reward_minor,
      ${hasRewardedAt ? 'cr.rewarded_at' : 'NULL'} AS rewarded_at,
      inv.telegram_username AS inviter_live_username,
      inv.first_name AS inviter_first_name,
      inv.last_name AS inviter_last_name
    FROM customers c
    LEFT JOIN customer_referrals cr ON cr.invitee_customer_id = c.id
    LEFT JOIN customers inv ON inv.id = cr.inviter_customer_id
    WHERE c.deleted_at IS NULL
      AND COALESCE(c.access_authorized_at, c.created_at) >= ?
      AND COALESCE(c.access_authorized_at, c.created_at) < ?
    ORDER BY COALESCE(c.access_authorized_at, c.created_at) DESC
  `).all(from, until);

  const cohortById = new Map();
  for (const row of cohortRows) {
    cohortById.set(row.id, {
      ...row,
      isReferral: Boolean(row.has_referral_row || row.access_authorization_source === 'referral'),
      source: resolveCustomerSource(row),
      ordersCount: 0,
      revenue: 0,
      profit: 0,
    });
  }

  // Оплаченные заказы и кассовые продажи за выбранный период
  const orderSales = db.prepare(`
    SELECT
      o.customer_id,
      COALESCE(o.final_amount, o.total_amount, 0) AS revenue,
      COALESCE(o.profit, 0) AS profit,
      o.paid_at AS sold_at
    FROM orders o
    WHERE o.status IN ('completed', 'delivered')
      AND o.paid_at IS NOT NULL
      AND o.paid_at >= ? AND o.paid_at < ?
      AND o.customer_id IS NOT NULL
  `).all(from, until);

  const posSales = db.prepare(`
    SELECT
      ps.customer_id,
      COALESCE(ps.price, 0) AS revenue,
      COALESCE(ps.profit, 0) AS profit,
      ps.completed_at AS sold_at
    FROM pos_sales ps
    WHERE ps.status = 'completed'
      AND ps.customer_id IS NOT NULL
      AND datetime(ps.completed_at) >= ? AND datetime(ps.completed_at) < ?
  `).all(from, until);

  const cohortSalesEvents = [];
  for (const sale of [...orderSales, ...posSales]) {
    const member = cohortById.get(sale.customer_id);
    if (!member) continue;
    const rev = Number(sale.revenue || 0);
    const prof = Number(sale.profit || 0);
    member.ordersCount += 1;
    member.revenue = roundMoney(member.revenue + rev);
    member.profit = roundMoney(member.profit + prof);
    cohortSalesEvents.push({
      customerId: member.id,
      isReferral: member.isReferral,
      revenue: rev,
      profit: prof,
      soldAt: sale.sold_at,
    });
  }

  // Накопительная выручка/прибыль за период от ВСЕХ когда-либо привлечённых рефералов
  const allReferralsOrders = db.prepare(`
    SELECT
      COALESCE(SUM(COALESCE(o.final_amount, o.total_amount, 0)), 0) AS revenue,
      COALESCE(SUM(COALESCE(o.profit, 0)), 0) AS profit,
      COUNT(o.id) AS orders_count
    FROM orders o
    JOIN customers c ON c.id = o.customer_id AND c.deleted_at IS NULL
    LEFT JOIN customer_referrals cr ON cr.invitee_customer_id = c.id
    WHERE o.status IN ('completed', 'delivered')
      AND o.paid_at IS NOT NULL
      AND o.paid_at >= ? AND o.paid_at < ?
      AND (cr.invitee_customer_id IS NOT NULL OR c.access_authorization_source = 'referral')
  `).get(from, until);

  const allReferralsPos = db.prepare(`
    SELECT
      COALESCE(SUM(COALESCE(ps.price, 0)), 0) AS revenue,
      COALESCE(SUM(COALESCE(ps.profit, 0)), 0) AS profit,
      COUNT(ps.id) AS orders_count
    FROM pos_sales ps
    JOIN customers c ON c.id = ps.customer_id AND c.deleted_at IS NULL
    LEFT JOIN customer_referrals cr ON cr.invitee_customer_id = c.id
    WHERE ps.status = 'completed'
      AND datetime(ps.completed_at) >= ? AND datetime(ps.completed_at) < ?
      AND (cr.invitee_customer_id IS NOT NULL OR c.access_authorization_source = 'referral')
  `).get(from, until);

  // Бонусы, начисленные пригласителям за период
  const rewardsRow = hasRewardStatus && hasRewardMinor && hasRewardedAt
    ? db.prepare(`
        SELECT COALESCE(SUM(COALESCE(reward_minor, 0)), 0) AS total_minor
        FROM customer_referrals
        WHERE reward_status = 'rewarded'
          AND rewarded_at IS NOT NULL
          AND rewarded_at >= ? AND rewarded_at < ?
      `).get(from, until)
    : { total_minor: 0 };
  const rewardsPaidByn = roundMoney(Number(rewardsRow?.total_minor || 0) / 100);

  let newCustomers = 0;
  let directCustomers = 0;
  let referralCustomers = 0;
  let referralByLink = 0;
  let referralByUsername = 0;
  let buyers = 0;
  let repeatBuyers = 0;
  let ordersCount = 0;
  let revenue = 0;
  let profit = 0;

  let refBuyers = 0;
  let refOrdersCount = 0;
  let refRevenue = 0;
  let refProfit = 0;

  for (const member of cohortById.values()) {
    newCustomers += 1;
    if (member.isReferral) {
      referralCustomers += 1;
      if (member.source === 'referral_link') referralByLink += 1;
      else referralByUsername += 1;
    } else {
      directCustomers += 1;
    }

    if (member.ordersCount > 0) {
      buyers += 1;
      if (member.ordersCount >= 2) repeatBuyers += 1;
    }
    ordersCount += member.ordersCount;
    revenue = roundMoney(revenue + member.revenue);
    profit = roundMoney(profit + member.profit);

    if (member.isReferral) {
      if (member.ordersCount > 0) refBuyers += 1;
      refOrdersCount += member.ordersCount;
      refRevenue = roundMoney(refRevenue + member.revenue);
      refProfit = roundMoney(refProfit + member.profit);
    }
  }

  return {
    cohortById,
    cohortSalesEvents,
    counts: {
      newCustomers,
      directCustomers,
      referralCustomers,
      referralByLink,
      referralByUsername,
      buyers,
      repeatBuyers,
      ordersCount,
      revenue,
      profit,
    },
    referrals: {
      count: referralCustomers,
      byLink: referralByLink,
      byUsername: referralByUsername,
      buyers: refBuyers,
      conversionRate: referralCustomers > 0 ? Math.round((refBuyers / referralCustomers) * 1000) / 10 : 0,
      ordersCount: refOrdersCount,
      revenue: refRevenue,
      profit: refProfit,
      rewardsPaidByn,
      netProfitAfterRewards: roundMoney(refProfit - rewardsPaidByn),
      allReferralsRevenue: roundMoney(
        Number(allReferralsOrders?.revenue || 0) + Number(allReferralsPos?.revenue || 0),
      ),
      allReferralsProfit: roundMoney(
        Number(allReferralsOrders?.profit || 0) + Number(allReferralsPos?.profit || 0),
      ),
      allReferralsOrdersCount:
        Number(allReferralsOrders?.orders_count || 0) + Number(allReferralsPos?.orders_count || 0),
    },
  };
}

function buildTimeseries({ period, start, end, cohortById, cohortSalesEvents }) {
  const durationDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)));
  let mode = 'day';
  if (period === 'today') mode = 'hour';
  else if (period === 'year' || durationDays > 62) mode = 'month';

  const buckets = [];
  const bucketMap = new Map();

  if (mode === 'hour') {
    for (let h = 0; h < 24; h += 1) {
      const key = String(h).padStart(2, '0');
      const item = { key, label: `${key}:00`, newCustomers: 0, referrals: 0, revenue: 0, profit: 0 };
      buckets.push(item);
      bucketMap.set(key, item);
    }
  } else if (mode === 'day') {
    const startParts = getTimeZoneDateParts(start, BUSINESS_TIME_ZONE);
    const endMinusOne = new Date(end.getTime() - 1000);
    const endParts = getTimeZoneDateParts(endMinusOne, BUSINESS_TIME_ZONE);
    const endKey = `${endParts.year}-${String(endParts.month).padStart(2, '0')}-${String(endParts.day).padStart(2, '0')}`;
    let cursor = { year: startParts.year, month: startParts.month, day: startParts.day };
    for (let guard = 0; guard < 65; guard += 1) {
      const key = `${cursor.year}-${String(cursor.month).padStart(2, '0')}-${String(cursor.day).padStart(2, '0')}`;
      const label = period === 'month'
        ? String(cursor.day)
        : `${String(cursor.day).padStart(2, '0')}.${String(cursor.month).padStart(2, '0')}`;
      const item = { key, label, newCustomers: 0, referrals: 0, revenue: 0, profit: 0 };
      buckets.push(item);
      bucketMap.set(key, item);
      if (key === endKey) break;
      cursor = shiftBusinessCalendarDate(cursor, 1);
    }
  } else {
    const startParts = getTimeZoneDateParts(start, BUSINESS_TIME_ZONE);
    const endMinusOne = new Date(end.getTime() - 1000);
    const endParts = getTimeZoneDateParts(endMinusOne, BUSINESS_TIME_ZONE);
    let y = startParts.year;
    let m = startParts.month;
    for (let guard = 0; guard < 36; guard += 1) {
      const key = `${y}-${String(m).padStart(2, '0')}`;
      const label = period === 'year'
        ? MONTH_SHORT_RU[m - 1]
        : `${MONTH_SHORT_RU[m - 1]} ${String(y).slice(-2)}`;
      const item = { key, label, newCustomers: 0, referrals: 0, revenue: 0, profit: 0 };
      buckets.push(item);
      bucketMap.set(key, item);
      if (y === endParts.year && m === endParts.month) break;
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
  }

  function resolveBucketKey(dateValue) {
    const date = parseSqliteUtcDate(dateValue);
    if (!date) return null;
    const p = getTimeZoneDateParts(date, BUSINESS_TIME_ZONE);
    if (mode === 'hour') return String(p.hour).padStart(2, '0');
    if (mode === 'day') {
      return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
    }
    return `${p.year}-${String(p.month).padStart(2, '0')}`;
  }

  for (const member of cohortById.values()) {
    const key = resolveBucketKey(member.joined_at);
    const bucket = key ? bucketMap.get(key) : null;
    if (!bucket) continue;
    bucket.newCustomers += 1;
    if (member.isReferral) bucket.referrals += 1;
  }

  for (const sale of cohortSalesEvents) {
    const key = resolveBucketKey(sale.soldAt);
    const bucket = key ? bucketMap.get(key) : null;
    if (!bucket) continue;
    bucket.revenue = roundMoney(bucket.revenue + sale.revenue);
    bucket.profit = roundMoney(bucket.profit + sale.profit);
  }

  return buckets;
}

function buildTopInviters(cohortById) {
  const byInviter = new Map();
  for (const member of cohortById.values()) {
    if (!member.isReferral) continue;
    const inviterKey = member.inviter_customer_id
      ? `id:${member.inviter_customer_id}`
      : (member.inviter_username_snapshot ? `u:${member.inviter_username_snapshot.toLowerCase()}` : null);
    if (!inviterKey) continue;

    let entry = byInviter.get(inviterKey);
    if (!entry) {
      const username = normalizeUsername(member.inviter_live_username || member.inviter_username_snapshot);
      const fullName = [member.inviter_first_name, member.inviter_last_name].filter(Boolean).join(' ').trim();
      entry = {
        inviterId: member.inviter_customer_id || null,
        username,
        name: fullName || (username ? `@${username}` : 'Пригласитель'),
        invitedCount: 0,
        buyersCount: 0,
        revenue: 0,
        profit: 0,
        rewardsByn: 0,
      };
      byInviter.set(inviterKey, entry);
    }

    entry.invitedCount += 1;
    if (member.ordersCount > 0) entry.buyersCount += 1;
    entry.revenue = roundMoney(entry.revenue + member.revenue);
    entry.profit = roundMoney(entry.profit + member.profit);
    if (member.reward_status === 'rewarded') {
      entry.rewardsByn = roundMoney(entry.rewardsByn + Number(member.reward_minor || 0) / 100);
    }
  }

  return [...byInviter.values()]
    .sort((a, b) =>
      (b.profit - a.profit)
      || (b.revenue - a.revenue)
      || (b.invitedCount - a.invitedCount),
    )
    .slice(0, 10);
}

function computeDeltaPct(current, previous) {
  const cur = Number(current || 0);
  const prev = Number(previous || 0);
  if (prev <= 0) {
    return cur > 0 ? 100 : null;
  }
  return Math.round(((cur - prev) / prev) * 1000) / 10;
}

function getPreviousPeriodRange({ period, offset = 0, start, end, referenceDate }) {
  if (period === 'today' || period === 'month' || period === 'year') {
    return getBusinessPeriodRange(period, offset - 1, referenceDate);
  }
  const durationMs = Math.max(24 * 60 * 60 * 1000, end.getTime() - start.getTime());
  return {
    start: new Date(start.getTime() - durationMs),
    end: new Date(start.getTime()),
  };
}

function comparisonLabelForPeriod(period) {
  if (period === 'today') return 'к вчера';
  if (period === 'month') return 'к прошлому месяцу';
  if (period === 'year') return 'к прошлому году';
  return 'к прошлому периоду';
}

export function queryCrmCustomersAnalytics(db, { period = 'today', offset = 0, start, end, referenceDate = new Date() }) {
  const main = queryCohortSnapshot(db, { start, end });
  const prevRange = getPreviousPeriodRange({ period, offset, start, end, referenceDate });
  const prevMain = queryCohortSnapshot(db, prevRange);
  const shopFinancials = queryCrmFinancialStats(db, { start, end });

  const todayRange = getBusinessPeriodRange('today', 0, referenceDate);
  const yesterdayRange = getBusinessPeriodRange('today', -1, referenceDate);
  const monthRange = getBusinessPeriodRange('month', 0, referenceDate);
  const prevMonthRange = getBusinessPeriodRange('month', -1, referenceDate);
  const todayQuick = queryCohortSnapshot(db, todayRange);
  const yesterdayQuick = queryCohortSnapshot(db, yesterdayRange);
  const monthQuick = queryCohortSnapshot(db, monthRange);
  const prevMonthQuick = queryCohortSnapshot(db, prevMonthRange);

  const { counts } = main;
  const totalShopRevenue = roundMoney(shopFinancials.revenue || 0);
  const totalShopProfit = roundMoney(shopFinancials.profit || 0);

  const summary = {
    newCustomers: counts.newCustomers,
    directCustomers: counts.directCustomers,
    referralCustomers: counts.referralCustomers,
    referralByLink: counts.referralByLink,
    referralByUsername: counts.referralByUsername,
    buyers: counts.buyers,
    conversionRate: counts.newCustomers > 0
      ? Math.round((counts.buyers / counts.newCustomers) * 1000) / 10
      : 0,
    repeatBuyers: counts.repeatBuyers,
    repeatRate: counts.buyers > 0
      ? Math.round((counts.repeatBuyers / counts.buyers) * 1000) / 10
      : 0,
    ordersCount: counts.ordersCount,
    revenue: counts.revenue,
    profit: counts.profit,
    averageCheck: counts.ordersCount > 0
      ? roundMoney(counts.revenue / counts.ordersCount)
      : 0,
    marginPercent: counts.revenue > 0
      ? Math.round((counts.profit / counts.revenue) * 1000) / 10
      : 0,
    totalShopRevenue,
    totalShopProfit,
    revenueSharePercent: totalShopRevenue > 0
      ? Math.round((counts.revenue / totalShopRevenue) * 1000) / 10
      : 0,
  };

  const timeseries = buildTimeseries({
    period,
    start,
    end,
    cohortById: main.cohortById,
    cohortSalesEvents: main.cohortSalesEvents,
  });

  const topInviters = buildTopInviters(main.cohortById);

  const recentCustomers = [...main.cohortById.values()]
    .slice(0, 50)
    .map((m) => ({
      id: m.id,
      telegramId: m.telegram_id ? String(m.telegram_id) : null,
      username: normalizeUsername(m.telegram_username),
      name: formatCustomerDisplayName(m),
      joinedAt: m.joined_at,
      source: m.source,
      inviterUsername: normalizeUsername(m.inviter_live_username || m.inviter_username_snapshot),
      ordersCount: m.ordersCount,
      revenue: m.revenue,
      profit: m.profit,
    }));

  return {
    period,
    quickSummary: {
      today: {
        newCustomers: todayQuick.counts.newCustomers,
        referrals: todayQuick.counts.referralCustomers,
        buyers: todayQuick.counts.buyers,
        revenue: todayQuick.counts.revenue,
        profit: todayQuick.counts.profit,
        deltaNewPct: computeDeltaPct(todayQuick.counts.newCustomers, yesterdayQuick.counts.newCustomers),
        deltaRevenuePct: computeDeltaPct(todayQuick.counts.revenue, yesterdayQuick.counts.revenue),
      },
      month: {
        newCustomers: monthQuick.counts.newCustomers,
        referrals: monthQuick.counts.referralCustomers,
        buyers: monthQuick.counts.buyers,
        revenue: monthQuick.counts.revenue,
        profit: monthQuick.counts.profit,
        deltaNewPct: computeDeltaPct(monthQuick.counts.newCustomers, prevMonthQuick.counts.newCustomers),
        deltaRevenuePct: computeDeltaPct(monthQuick.counts.revenue, prevMonthQuick.counts.revenue),
      },
    },
    comparison: {
      label: comparisonLabelForPeriod(period),
      previousNewCustomers: prevMain.counts.newCustomers,
      previousReferrals: prevMain.counts.referralCustomers,
      previousRevenue: prevMain.counts.revenue,
      previousProfit: prevMain.counts.profit,
      newCustomersDeltaPct: computeDeltaPct(counts.newCustomers, prevMain.counts.newCustomers),
      referralsDeltaPct: computeDeltaPct(counts.referralCustomers, prevMain.counts.referralCustomers),
      revenueDeltaPct: computeDeltaPct(counts.revenue, prevMain.counts.revenue),
      profitDeltaPct: computeDeltaPct(counts.profit, prevMain.counts.profit),
    },
    summary,
    referrals: main.referrals,
    timeseries,
    topInviters,
    recentCustomers,
  };
}
