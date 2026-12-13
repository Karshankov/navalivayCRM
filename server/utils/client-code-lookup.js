import { normalizePickupBarcode, scannedCustomer } from "./pickup-barcode.js";
/**
 * Поиск заказа клиента по постоянному номеру (штрихкод).
 *
 * Продавец сканирует штрихкод клиента на кассе → по номеру находим клиента
 * и его заказ, готовый к выдаче.
 *
 * Правила (из ТЗ):
 *   - у клиента максимум один активный заказ;
 *   - заказ считается найденным только в статусе `in_progress` (собран) —
 *     в этом статусе заказ ждёт в ячейке и его можно выдать;
 *   - если заказа нет или он ещё не собран — ответ `order_not_found`,
 *     продавец озвучивает «Заказ не найден».
 */
import { getCustomerByClientNumber } from './client-number.js';
import { getActivePickupCellAssignment } from './pickup-cells.js';

export const CLIENT_CODE_LOOKUP_RESULT = Object.freeze({
  /** Заказ собран и ждёт выдачи — открываем модалку выдачи. */
  READY: 'ready',
  /** Клиент найден, но заказа нет либо он ещё не собран. */
  ORDER_NOT_FOUND: 'order_not_found',
  /** Клиента с таким номером нет. */
  CLIENT_NOT_FOUND: 'client_not_found',
  /** Номер не похож на номер клиента. */
  INVALID_CODE: 'invalid_code',
});

function loadOrderItems(database, orderId) {
  return database
    .prepare(
      `SELECT
         id,
         product_id,
         product_title,
         variant_id,
         variant_name,
         quantity,
         price_per_unit,
         total_price
       FROM order_items
       WHERE order_id = ?
       ORDER BY rowid ASC`,
    )
    .all(String(orderId));
}

/**
 * Ищет клиента по номеру и его заказ, готовый к выдаче.
 *
 * @param {string} rawCode  Введённый или отсканированный код.
 * @param {import('better-sqlite3').Database} database
 * @returns {{result: string, customer?: object, order?: object, reason?: string}}
 */
export function lookupClientCode(rawCode, database) {
  const normalizedBarcode = normalizePickupBarcode(rawCode);
  const barcode = Boolean(normalizedBarcode);
  const customer = barcode
    ? database.prepare("SELECT * FROM customers WHERE id = ?").get(scannedCustomer(database, normalizedBarcode))
    : getCustomerByClientNumber(rawCode, database);
  if (!customer) {
    // Различаем «не наш формат» и «клиента нет» — для подсказки продавцу.
    const digits = String(rawCode ?? '').replace(/\D+/g, '');
    const invalid = !digits || Number(digits) < 1 || Number(digits) > 9999;
    return {
      result: invalid
        ? CLIENT_CODE_LOOKUP_RESULT.INVALID_CODE
        : CLIENT_CODE_LOOKUP_RESULT.CLIENT_NOT_FOUND,
      reason: invalid ? 'invalid_code' : 'client_not_found',
    };
  }

  // Активный заказ клиента: новый или собранный. Если собрано несколько
  // (исторически возможно) — берём самый свежий.
  const order = database
    .prepare(
      `SELECT
         o.*,
         c.first_name AS customer_first_name,
         c.last_name AS customer_last_name,
         c.client_number AS customer_client_number,
         COALESCE(o.telegram_username, c.telegram_username) AS resolved_telegram_username
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       WHERE o.customer_id = ?
         AND COALESCE(o.archived, 0) = 0
         AND o.status IN ('new', 'in_progress')
         AND (? = 0 OR COALESCE(o.delivery_type, 'pickup') = 'pickup')
       ORDER BY o.updated_at DESC, o.created_at DESC
       LIMIT 1`,
    )
    .get(String(customer.id), Number(barcode));

  if (!order) {
    return {
      result: CLIENT_CODE_LOOKUP_RESULT.ORDER_NOT_FOUND,
      reason: 'no_active_order',
      customer: serializeLookupCustomer(customer),
    };
  }

  if (order.status !== 'in_progress') {
    // Заказ есть, но ещё не собран — по ТЗ это тоже «Заказ не найден».
    return {
      result: CLIENT_CODE_LOOKUP_RESULT.ORDER_NOT_FOUND,
      reason: 'order_not_assembled',
      customer: serializeLookupCustomer(customer),
      order: serializeLookupOrder(order, null, []),
    };
  }

  const pickupCell = getActivePickupCellAssignment(order.id);
  const items = loadOrderItems(database, order.id);

  return {
    result: CLIENT_CODE_LOOKUP_RESULT.READY,
    customer: serializeLookupCustomer(customer),
    order: serializeLookupOrder(order, pickupCell, items),
  };
}

function serializeLookupCustomer(customer) {
  return {
    id: customer.id,
    client_number: customer.client_number || null,
    first_name: customer.first_name || null,
    last_name: customer.last_name || null,
    telegram_username: customer.telegram_username || null,
    phone: customer.phone || null,
  };
}

function serializeLookupOrder(order, pickupCell, items) {
  const total = Number(order.final_amount ?? order.total_amount ?? 0);
  return {
    id: order.id,
    order_number: order.order_number,
    status: order.status,
    delivery_type: order.delivery_type,
    pickup_cell_number: pickupCell?.cell_number ?? null,
    total_amount: Number(order.total_amount || 0),
    final_amount: total,
    amount_due: total,
    payment_type: order.payment_type || null,
    card_amount_minor: Number(order.card_amount_minor || 0),
    cash_due_minor: Number(order.cash_due_minor || 0),
    created_at: order.created_at,
    items: items.map((item) => ({
      id: item.id,
      product_id: item.product_id || null,
      product_title: item.product_title || '',
      variant_id: item.variant_id || null,
      variant_name: item.variant_name || null,
      quantity: Number(item.quantity || 0),
      price_per_unit: Number(item.price_per_unit || 0),
      total_price: Number(item.total_price || 0),
    })),
  };
}
