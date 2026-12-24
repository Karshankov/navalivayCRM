import { getTimeZoneDateParts, toSqliteUtcString } from './business-time.js';

/** Shared authoritative financial totals for Overview and financial-day closing.
 * Preserve the existing paid_at and POS completed_at filters and stored profits.
 * Ledger corrections, owner distributions and account transfers are NOT sales.
 */
export function queryCrmFinancialStats(database, { start, end }) {
  const from = toSqliteUtcString(start);
  const until = toSqliteUtcString(end);
  const orders = database.prepare(`
    SELECT
      COALESCE(COUNT(o.id), 0) AS total_sales,
      COALESCE(SUM(COALESCE(o.final_amount, o.total_amount)), 0) AS revenue,
      COALESCE(SUM(COALESCE(o.profit, 0)), 0) AS profit,
      COALESCE(COUNT(DISTINCT o.customer_id), 0) AS unique_customers
    FROM orders o
    WHERE o.status IN ('completed', 'delivered')
      AND o.paid_at IS NOT NULL
      AND o.paid_at >= ? AND o.paid_at < ?
  `).get(from, until);
  const pos = database.prepare(`
    SELECT
      COALESCE(COUNT(*), 0) AS total_sales,
      COALESCE(SUM(price), 0) AS revenue,
      COALESCE(SUM(profit), 0) AS profit
    FROM pos_sales
    WHERE status = 'completed'
      AND datetime(completed_at) >= ? AND datetime(completed_at) < ?
  `).get(from, until);
  return {
    total_sales: (orders.total_sales || 0) + (pos.total_sales || 0),
    revenue: (orders.revenue || 0) + (pos.revenue || 0),
    profit: (orders.profit || 0) + (pos.profit || 0),
    unique_customers: orders.unique_customers || 0,
  };
}

/**
 * Рекорд дневной прибыли за всё время (orders + pos_sales, сгруппированные по бизнес-дню).
 * Возвращает лучший день, сумму прибыли, флаг isToday (если рекорд побит сегодня) и предыдущий рекорд.
 */
export function queryDailyProfitRecord(database) {
  const now = new Date();
  const todayParts = getTimeZoneDateParts(now);
  const tzAsUtcMs = Date.UTC(
    todayParts.year,
    todayParts.month - 1,
    todayParts.day,
    todayParts.hour,
    todayParts.minute,
    todayParts.second,
  );
  const offsetMinutes = Math.round((tzAsUtcMs - now.getTime()) / 60000);
  const modifier = `${offsetMinutes >= 0 ? '+' : ''}${offsetMinutes} minutes`;
  const todayKey = `${todayParts.year}-${String(todayParts.month).padStart(2, '0')}-${String(todayParts.day).padStart(2, '0')}`;

  const topDays = database.prepare(`
    SELECT day_key, ROUND(SUM(profit), 2) AS profit FROM (
      SELECT date(datetime(paid_at, ?)) AS day_key, COALESCE(profit, 0) AS profit
      FROM orders
      WHERE status IN ('completed', 'delivered') AND paid_at IS NOT NULL
      UNION ALL
      SELECT date(datetime(completed_at, ?)) AS day_key, COALESCE(profit, 0) AS profit
      FROM pos_sales
      WHERE status = 'completed' AND completed_at IS NOT NULL
    )
    WHERE day_key IS NOT NULL
    GROUP BY day_key
    HAVING SUM(profit) > 0
    ORDER BY profit DESC, day_key DESC
    LIMIT 2
  `).all(modifier, modifier);

  if (!topDays.length) return null;
  const best = topDays[0];
  const prev = topDays[1] || null;
  return {
    date: best.day_key,
    profit: Number(best.profit || 0),
    isToday: best.day_key === todayKey,
    previousRecord: prev
      ? { date: prev.day_key, profit: Number(prev.profit || 0) }
      : null,
  };
}
