import { db } from '../db.js';

export function migrateDeliveryPaidStatus() {
  const columns = new Set(
    db.prepare('PRAGMA table_info(orders)').all().map((col) => col.name),
  );
  if (!columns.has('delivery_paid_at')) {
    db.exec('ALTER TABLE orders ADD COLUMN delivery_paid_at TEXT');
  }
}
