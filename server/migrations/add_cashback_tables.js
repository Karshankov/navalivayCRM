import { db } from "../db.js";

/**
 * Кэшбэк заменил штамповую лояльность (см. docs/cashback-rules.md).
 *
 * Уровни (сумма выданных заказов за календарный год):
 *   1: < 500 BYN      → 3%
 *   2: 500–1000 BYN   → 5%
 *   3: > 1000 BYN     → 7%
 *
 * Настройки хранятся одним JSON-блобом в settings.cashback_settings.
 * Балансы и история — свои таблицы; операции целочисленные копейки (int minor units),
 * чтобы не плодить денежные хвосты (см. финансовые правила проекта).
 */
export function migrateCashbackTables() {
  db.transaction(() => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS cashback_balances (
      customer_id TEXT PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
      balance_minor INTEGER NOT NULL DEFAULT 0,
      year_spent_minor INTEGER NOT NULL DEFAULT 0,
      manual_level_override INTEGER,
      updated_at TEXT NOT NULL DEFAULT (DATETIME('now'))
    );

    CREATE TABLE IF NOT EXISTS cashback_ledger (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
      reason TEXT NOT NULL,
      delta_minor INTEGER NOT NULL,
      balance_after_minor INTEGER NOT NULL,
      actor TEXT,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (DATETIME('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_cashback_ledger_customer ON cashback_ledger(customer_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_cashback_ledger_order ON cashback_ledger(order_id);

    CREATE TABLE IF NOT EXISTS order_cashback_redemptions (
      order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
      customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
      units_minor INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (DATETIME('now'))
    );

    CREATE TABLE IF NOT EXISTS cashback_meta (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at TEXT NOT NULL DEFAULT (DATETIME('now'))
    );
  `);

  // Маркер одноразового переноса штампов: NULL = ещё не переносили.
  db.prepare("INSERT OR IGNORE INTO cashback_meta (key, value) VALUES ('stamps_migrated_at', NULL)").run();

  const balanceCols = db.prepare("PRAGMA table_info(cashback_balances)").all().map((c) => c.name);
  if (!balanceCols.includes("level2_notified_at")) {
    db.exec("ALTER TABLE cashback_balances ADD COLUMN level2_notified_at TEXT");
  }

  const orderCols = db.prepare("PRAGMA table_info(orders)").all().map((c) => c.name);
  if (!orderCols.includes("no_cashback_accrual")) {
    db.exec("ALTER TABLE orders ADD COLUMN no_cashback_accrual INTEGER NOT NULL DEFAULT 0");
  }

  })();
  console.log("[migration] cashback tables ready");
}
