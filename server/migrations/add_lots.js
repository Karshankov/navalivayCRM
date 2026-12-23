import { db } from '../db.js';

/**
 * Migration: adds tables for promo lots (combo builder) and links order_items to lot instances.
 *
 * Tables:
 * - lots: card metadata, pricing mode ('fixed' | 'dynamic'), cashback flags, display order.
 * - lot_steps: ordered selection steps per lot (short_label, title, subtitle, required_qty, pricing).
 * - lot_step_targets: polymorphic targets ('category' | 'group' | 'product') participating in a step.
 *
 * Additive columns on order_items:
 * - lot_id, lot_instance_id, lot_title, lot_step_id
 * - lot_cashback_accrual, lot_cashback_redemption, lot_cashback_level_progress
 */
export function migrateLots() {
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS lots (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        kicker TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        image_url TEXT,
        theme TEXT NOT NULL DEFAULT 'red',
        cta_label TEXT NOT NULL DEFAULT 'Собрать',
        pricing_mode TEXT NOT NULL DEFAULT 'fixed',
        fixed_price REAL,
        old_price REAL,
        cashback_accrual_enabled INTEGER NOT NULL DEFAULT 0,
        cashback_redemption_enabled INTEGER NOT NULL DEFAULT 1,
        cashback_level_progress_enabled INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1,
        display_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT DEFAULT (DATETIME('now')),
        updated_at TEXT DEFAULT (DATETIME('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_lots_active_order
        ON lots(is_active, display_order);

      CREATE TABLE IF NOT EXISTS lot_steps (
        id TEXT PRIMARY KEY,
        lot_id TEXT NOT NULL,
        step_order INTEGER NOT NULL DEFAULT 0,
        short_label TEXT NOT NULL,
        title TEXT NOT NULL,
        subtitle TEXT NOT NULL DEFAULT '',
        required_qty INTEGER NOT NULL DEFAULT 1,
        step_pricing_mode TEXT NOT NULL DEFAULT 'included',
        step_price_value REAL NOT NULL DEFAULT 0,
        badge_label TEXT NOT NULL DEFAULT '',
        FOREIGN KEY (lot_id) REFERENCES lots(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_lot_steps_lot_order
        ON lot_steps(lot_id, step_order);

      CREATE TABLE IF NOT EXISTS lot_step_targets (
        id TEXT PRIMARY KEY,
        step_id TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        display_order INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (step_id) REFERENCES lot_steps(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_lot_step_targets_step
        ON lot_step_targets(step_id, display_order);
    `);

    const lotCols = db.prepare('PRAGMA table_info(lots)').all();
    const lotColNames = new Set(lotCols.map((c) => c.name));
    const addLotColIfMissing = (name, ddl) => {
      if (!lotColNames.has(name)) {
        db.prepare(`ALTER TABLE lots ADD COLUMN ${ddl}`).run();
        lotColNames.add(name);
      }
    };
    addLotColIfMissing('discount_rub', 'discount_rub REAL');
    addLotColIfMissing('image_scale', 'image_scale REAL NOT NULL DEFAULT 1');
    addLotColIfMissing('image_offset_x', 'image_offset_x REAL NOT NULL DEFAULT 0');
    addLotColIfMissing('image_offset_y', 'image_offset_y REAL NOT NULL DEFAULT 0');

    const orderItemCols = db.prepare('PRAGMA table_info(order_items)').all();
    const colNames = new Set(orderItemCols.map((c) => c.name));

    const addColumnIfMissing = (name, ddl) => {
      if (!colNames.has(name)) {
        db.prepare(`ALTER TABLE order_items ADD COLUMN ${ddl}`).run();
        colNames.add(name);
      }
    };

    addColumnIfMissing('lot_id', 'lot_id TEXT');
    addColumnIfMissing('lot_instance_id', 'lot_instance_id TEXT');
    addColumnIfMissing('lot_title', 'lot_title TEXT');
    addColumnIfMissing('lot_step_id', 'lot_step_id TEXT');
    addColumnIfMissing('lot_cashback_accrual', 'lot_cashback_accrual INTEGER NOT NULL DEFAULT 1');
    addColumnIfMissing('lot_cashback_redemption', 'lot_cashback_redemption INTEGER NOT NULL DEFAULT 1');
    addColumnIfMissing('lot_cashback_level_progress', 'lot_cashback_level_progress INTEGER NOT NULL DEFAULT 1');

    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_order_items_lot_instance
        ON order_items(order_id, lot_instance_id);
    `);
  } catch (error) {
    console.error('[migration] Error in migrateLots:', error);
  }
}
