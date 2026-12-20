/**
 * Миграция: постоянный номер клиента (для штрихкода).
 *
 * Каждому клиенту, у которого уже есть заказы, присваивается номер
 * `0001`, `0002`, … строго по порядку `first_visit_at`.
 *
 * Колонка `client_number TEXT UNIQUE` хранит строку с ведущими нулями,
 * например `'0042'`. Уникальность защищает от выдачи одного номера дважды.
 *
 * Новым клиентам номер выдаётся при первом заказе через утилиту
 * `server/utils/client-number.js` (функция `ensureCustomerClientNumber`).
 */
import { db } from '../db.js';

export function migrateClientNumber() {
  const cols = db.prepare('PRAGMA table_info(customers)').all();
  const has = cols.some((col) => col.name === 'client_number');
  if (!has) {
    db.exec(`ALTER TABLE customers ADD COLUMN client_number TEXT`);
    console.log('[migration] Added customers.client_number');
  }

  // Уникальный индекс (колонка TEXT, значения без нулей в начале не должны
  // коллизировать с «0042» — индекс на TEXT хранит их как разные строки, это
  // ок, пишем единообразно через formatClientNumber).
  const idx = db
    .prepare(`SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_customers_client_number'`)
    .get();
  if (!idx) {
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_client_number ON customers(client_number) WHERE client_number IS NOT NULL AND client_number <> ''`);
    console.log('[migration] Created unique index customers.client_number');
  }

  // Бэкфилл: клиентам с заказами (по времени первого заказа) присваиваем
  // номера по порядку.
  const existingWithNumbers = db
    .prepare(`SELECT COUNT(*) AS c FROM customers WHERE client_number IS NOT NULL AND client_number <> ''`)
    .get().c;

  if (existingWithNumbers === 0) {
    const rows = db
      .prepare(
        `SELECT c.id FROM customers c
          WHERE c.id IN (SELECT DISTINCT customer_id FROM orders WHERE customer_id IS NOT NULL)
          ORDER BY c.first_visit_at ASC, c.created_at ASC`,
      )
      .all();

    const next = (n) => String(n).padStart(4, '0');

    const tx = db.transaction((customers) => {
      let n = 1;
      for (const row of customers) {
        db.prepare(
          `UPDATE customers SET client_number = ?, updated_at = DATETIME('now') WHERE id = ?`,
        ).run(next(n), row.id);
        n += 1;
      }
    });
    tx(rows);
    console.log(`[migration] Backfilled client_number for ${rows.length} customers`);
  }
}
