/**
 * Интеграционный тест постоянного номера клиента (штрихкод).
 *
 * Проверяет:
 *   - миграцию add_client_number (колонка + уникальный индекс + бэкфилл);
 *   - выдачу номера новому клиенту при первом заказе;
 *   - поиск заказа по номеру клиента (lookupClientCode) во всех ветках:
 *     собран / не собран / нет заказа / клиента нет / невалидный код.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TMP_DB = path.resolve(__dirname, `.tmp-client-number-${Date.now()}.db`);
process.env.DATABASE_FILE = TMP_DB;
process.env.BOT_TOKEN = '*********************';

const { db, initDb } = await import('../db.js');
initDb();

const {
  ensureCustomerClientNumber,
  formatClientNumber,
  getCustomerByClientNumber,
  normalizeClientNumberInput,
} = await import('../utils/client-number.js');
const { lookupClientCode, CLIENT_CODE_LOOKUP_RESULT } = await import(
  '../utils/client-code-lookup.js'
);
const { migrateClientNumber } = await import('../migrations/add_client_number.js');

let passed = 0;
let failed = 0;
function assert(condition, message) {
  if (condition) {
    passed += 1;
    console.log(`  OK: ${message}`);
  } else {
    failed += 1;
    console.log(`  FAIL: ${message}`);
  }
}

console.log('\n=== format / normalize ===');
assert(formatClientNumber(1) === '0001', '1 → 0001');
assert(formatClientNumber(42) === '0042', '42 → 0042');
assert(formatClientNumber(9999) === '9999', '9999 → 9999');
assert(normalizeClientNumberInput('42') === '0042', 'ввод 42 нормализуется в 0042');
assert(normalizeClientNumberInput(' 0007 ') === '0007', 'пробелы и нули отбрасываются');
assert(normalizeClientNumberInput('NV-0012') === '0012', 'нецифровые символы вырезаются');
assert(normalizeClientNumberInput('') === null, 'пустой ввод → null');
assert(normalizeClientNumberInput('abc') === null, 'без цифр → null');
assert(normalizeClientNumberInput('10000') === null, '5 цифр (>9999) → null');

console.log('\n=== migration: column + unique index + backfill ===');
const cols = db.prepare('PRAGMA table_info(customers)').all();
assert(
  cols.some((col) => col.name === 'client_number'),
  'customers.client_number exists after initDb',
);
const idx = db
  .prepare(`SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_customers_client_number'`)
  .get();
assert(!!idx, 'unique index idx_customers_client_number exists');
// Повторный запуск миграции идемпотентен.
migrateClientNumber();
assert(true, 'migrateClientNumber is idempotent (second run does not throw)');

console.log('\n=== backfill assigns numbers to customers with orders ===');
// Клиенты: A и B с заказами, C без заказов.
db.prepare(
  `INSERT INTO customers (id, telegram_id, telegram_username, first_name, first_visit_at, created_at)
   VALUES
     ('cn_a', '90001', 'cn_a', 'Анна', DATETIME('2026-01-02 10:00'), DATETIME('2026-01-02 10:00')),
     ('cn_b', '90002', 'cn_b', 'Борис', DATETIME('2026-01-01 10:00'), DATETIME('2026-01-01 10:00')),
     ('cn_c', '90003', 'cn_c', 'Вера', DATETIME('2026-01-03 10:00'), DATETIME('2026-01-03 10:00'))`,
).run();
db.prepare(
  `INSERT INTO orders (id, order_number, customer_id, status, total_amount, final_amount, created_at, updated_at)
   VALUES
     ('cn_o1', 8001, 'cn_a', 'completed', 10, 10, DATETIME('2026-02-01'), DATETIME('2026-02-01')),
     ('cn_o2', 8002, 'cn_b', 'completed', 10, 10, DATETIME('2026-02-02'), DATETIME('2026-02-02'))`,
).run();

migrateClientNumber();

const rowA = db.prepare(`SELECT client_number FROM customers WHERE id='cn_a'`).get();
const rowB = db.prepare(`SELECT client_number FROM customers WHERE id='cn_b'`).get();
const rowC = db.prepare(`SELECT client_number FROM customers WHERE id='cn_c'`).get();
assert(rowA.client_number === '0002', 'Анна (позже first_visit_at) получает 0002');
assert(rowB.client_number === '0001', 'Борис (раньше first_visit_at) получает 0001');
assert(rowC.client_number === null, 'клиент без заказов не получает номер');

console.log('\n=== ensureCustomerClientNumber: first order allocation ===');
// Вера делает первый заказ → ей выдаётся следующий номер (0003).
db.prepare(
  `INSERT INTO orders (id, order_number, customer_id, status, total_amount, final_amount, created_at, updated_at)
   VALUES ('cn_o3', 8003, 'cn_c', 'new', 10, 10, DATETIME('2026-03-01'), DATETIME('2026-03-01'))`,
).run();
const veraNumber = ensureCustomerClientNumber('cn_c', db);
assert(veraNumber === '0003', 'первый заказ Веры выдаёт ей 0003');
assert(
  ensureCustomerClientNumber('cn_c', db) === '0003',
  'повторный вызов идемпотентен (0003 остаётся)',
);
assert(ensureCustomerClientNumber('missing_id', db) === null, 'несуществующий клиент → null');

console.log('\n=== lookupClientCode ===');
// Верин заказ ещё `new` (не собран) → ORDER_NOT_FOUND / order_not_assembled.
let lookup = lookupClientCode('0003', db);
assert(
  lookup.result === CLIENT_CODE_LOOKUP_RESULT.ORDER_NOT_FOUND,
  'несобранный заказ → order_not_found',
);
assert(lookup.reason === 'order_not_assembled', 'reason = order_not_assembled');
assert(lookup.customer?.client_number === '0003', 'customer в ответе несёт client_number');

// Собираем заказ Веры → READY + состав заказа.
db.prepare(`UPDATE orders SET status='in_progress', updated_at=DATETIME('now') WHERE id='cn_o3'`).run();
db.prepare(
  `INSERT INTO order_items (id, order_id, product_id, product_title, variant_id, variant_name, quantity, price_per_unit, total_price)
   VALUES ('cn_i1', 'cn_o3', NULL, 'Девайс', NULL, 'Чёрный', 1, 1500, 1500)`,
).run();
lookup = lookupClientCode('0003', db);
assert(lookup.result === CLIENT_CODE_LOOKUP_RESULT.READY, 'собранный заказ → ready');
assert(lookup.order?.id === 'cn_o3', 'lookup возвращает заказ клиента');
assert(lookup.order?.items?.length === 1, 'состав заказа передаётся в ответе');
assert(lookup.order?.items?.[0]?.product_title === 'Девайс', 'позиция состава читается');
assert(lookup.order?.final_amount === 10, 'final_amount сериализуется числом');

console.log('\n=== lookupClientCode: no order / unknown / invalid ===');
// У Анны все заказы завершены → активного нет → ORDER_NOT_FOUND.
lookup = lookupClientCode('0002', db);
assert(
  lookup.result === CLIENT_CODE_LOOKUP_RESULT.ORDER_NOT_FOUND &&
    lookup.reason === 'no_active_order',
  'нет активного заказа → order_not_found / no_active_order',
);

// Клиента с номером 9998 нет.
lookup = lookupClientCode('9998', db);
assert(
  lookup.result === CLIENT_CODE_LOOKUP_RESULT.CLIENT_NOT_FOUND,
  'неизвестный номер → client_not_found',
);

// Невалидный ввод.
lookup = lookupClientCode('abc', db);
assert(
  lookup.result === CLIENT_CODE_LOOKUP_RESULT.INVALID_CODE,
  'мусорный ввод → invalid_code',
);

console.log('\n=== getCustomerByClientNumber ===');
assert(
  getCustomerByClientNumber('0042', db)?.id === undefined,
  'несуществующий номер → null',
);
assert(
  getCustomerByClientNumber('3', db)?.id === 'cn_c',
  'ввод без ведущих нулей тоже находит клиента',
);

try {
  db.close();
} catch {
  // noop
}
for (const file of [TMP_DB, `${TMP_DB}-shm`, `${TMP_DB}-wal`]) {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    // noop
  }
}

console.log(`\n=== client-number.test.js: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
