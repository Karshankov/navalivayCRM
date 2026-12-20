import { randomInt } from "node:crypto";

const BARCODE_PREFIX = "Q";

export function normalizePickupBarcode(code) {
  if (typeof code !== "string") return "";
  const trimmed = code.trim();
  if (/^[qQ]\d{12}$/.test(trimmed)) return `${BARCODE_PREFIX}${trimmed.slice(1)}`;
  if (/^\d{12}$/.test(trimmed)) return trimmed;
  return "";
}

// Один код на клиента, независимо от заказа и срока действия сессии.
// В БД хранятся 12 цифр (CHECK в pickup_barcodes), наружу отдаём с префиксом Q.
export function pickupBarcode(db, customerId) {
  if (!customerId) return null;
  const read = db.prepare("SELECT code FROM pickup_barcodes WHERE customer_id = ?");
  const existing = read.get(customerId);
  if (existing) return `${BARCODE_PREFIX}${existing.code}`;
  const insert = db.prepare("INSERT OR IGNORE INTO pickup_barcodes(customer_id, code) SELECT id, ? FROM customers WHERE id = ?");
  for (let i = 0; i < 5; i++) {
    insert.run(String(randomInt(100000000000, 1000000000000)), customerId);
    const assigned = read.get(customerId);
    if (assigned) return `${BARCODE_PREFIX}${assigned.code}`;
  }
  throw new Error("barcode_allocation_failed");
}

export function scannedCustomer(db, code) {
  const normalized = normalizePickupBarcode(code);
  if (!normalized) return null;
  const digits = normalized.startsWith(BARCODE_PREFIX) ? normalized.slice(1) : normalized;
  return (
    db
      .prepare("SELECT customer_id FROM pickup_barcodes WHERE code = ?")
      .get(digits)?.customer_id ?? null
  );
}
