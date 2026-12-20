import { db } from "../db.js";

/**
 * Промокоды и рулетка полностью удалены из проекта.
 *
 * Промокоды заменены кэшбэком (см. docs/cashback-rules.md), а рулетка больше
 * не нужна. Здесь сносим их таблицы и связанные колонки, чтобы база не тащила
 * мёртвую схему. Миграция идемпотентна: если таблиц/колонок уже нет — no-op.
 *
 * УЦЕНКА: удаление колонок безвозвратно стирает исторические значения
 * (старые коды промо у заказов, согласие на ленту рулетки). Код, который их
 * читал, уже удалён из приложения.
 */
export function migrateRemovePromoAndWheel() {
  const tableExists = (name) =>
    !!db
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name = ? LIMIT 1")
      .get(name);
  const columnExists = (table, column) =>
    db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);

  // 1) Таблицы рулетки. Индексы удаляются вместе с таблицами автоматически.
  for (const table of [
    'wheel_spin_audit',
    'wheel_balance_ledger',
    'wheel_epic_pools',
    'wheel_rarity_pools',
    'wheel_spins',
    'wheel_prizes',
    'wheel_rarities',
    'wheel_customer_balances',
    'wheel_settings',
    'wheel_live_feed',
  ]) {
    if (tableExists(table)) {
      db.exec(`DROP TABLE ${table}`);
      console.log(`[migration] Dropped table ${table}`);
    }
  }

  // 2) Таблицы промокодов.
  for (const table of ['promo_usage', 'promo_codes']) {
    if (tableExists(table)) {
      db.exec(`DROP TABLE ${table}`);
      console.log(`[migration] Dropped table ${table}`);
    }
  }

  // 3) Мёртвые колонки. SQLite 3.35+ умеет DROP COLUMN.
  const columnDrops = [
    ['orders', 'promo_code_id'],
    ['orders', 'promo_code_text'],
    ['customers', 'wheel_feed_consent'],
    ['customers', 'wheel_feed_consent_at'],
  ];
  for (const [table, column] of columnDrops) {
    if (columnExists(table, column)) {
      try {
        db.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`);
        console.log(`[migration] Dropped column ${table}.${column}`);
      } catch (error) {
        console.warn(
          `[migration] Could not drop column ${table}.${column}: ${error.message}`,
        );
      }
    }
  }
}
