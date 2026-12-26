import { db } from '../db.js';

function hasColumn(table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((row) => row.name === column);
}

/**
 * Поля и настройки для «Закупки 2.0»:
 *   - `category_groups.warning_stock_threshold` — жёлтый порог по общему остатку (Розница + Склад).
 *   - `category_groups.supply_status` — 'active' | 'discontinued' (ушла с рынка / не закупаем).
 *   - `category_groups.supply_status_note` — причина/заметка статуса снабжения.
 *   - `category_groups.supply_status_updated_at` — время последнего изменения статуса.
 *   - `category_groups.default_supplier` — закреплённый основной поставщик линейки.
 *   - Глобальные настройки зон в `settings`.
 */
export function migrateProcurementV2Fields() {
  const columns = [
    ['warning_stock_threshold', 'INTEGER DEFAULT NULL'],
    ['supply_status', "TEXT NOT NULL DEFAULT 'active'"],
    ['supply_status_note', 'TEXT DEFAULT NULL'],
    ['supply_status_updated_at', 'TEXT DEFAULT NULL'],
    ['default_supplier', 'TEXT DEFAULT NULL'],
  ];

  for (const [column, definition] of columns) {
    if (!hasColumn('category_groups', column)) {
      db.exec(`ALTER TABLE category_groups ADD COLUMN ${column} ${definition}`);
      console.log(`[migration] Added category_groups.${column}`);
    }
  }

  const defaultSettings = [
    ['procurement_v2_red_days', '5'],
    ['procurement_v2_yellow_days', '14'],
    ['procurement_v2_sales_window_days', '30'],
    ['procurement_v2_zone_mode', 'combined'],
    ['procurement_v2_dead_stock_days', '60'],
  ];
  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [key, value] of defaultSettings) {
    insertSetting.run(key, value);
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_category_groups_supply_status
      ON category_groups(supply_status);
  `);

  const hasPosSaleItems = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'pos_sale_items'")
    .get();
  if (hasPosSaleItems) {
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_pos_sale_items_product_variant
        ON pos_sale_items(product_id, variant_id);
    `);
  }
}
