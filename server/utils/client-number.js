/**
 * Постоянный номер клиента (он же кодируется в штрихкод).
 *
 * Концепция (см. задачу про штрихкоды):
 *   - Каждому действующему клиенту присваивается СВОЙ постоянный номер,
 *     который никогда не меняется. Человек может забыть телефон — номер
 *     остаётся как код клиента, по нему продавец находит заказ.
 *   - Номер — 4 цифры подряд с ведущими нулями: `0001`, `0002`, … `9999`.
 *     Хранится строкой именно в таком виде, чтобы печататься под штрихкодом
 *     и одинаково выглядеть везде.
 *   - Номер выдаётся при ПЕРВОМ заказе клиента. Клиенты без заказов номер
 *     не получают (бэкфилл миграцией тоже трогает только тех, у кого есть
 *     заказы).
 *
 * Формат намеренно узкий (4 цифры). Ёмкости хватает: в базе ~2 тыс. клиентов.
 * Если перевалим за 9999 — функция бросит `client_number_exhausted`, а не
 * молча выдаст дубль/переполнение.
 */

export const CLIENT_NUMBER_DIGITS = 4;
export const CLIENT_NUMBER_MAX = 10 ** CLIENT_NUMBER_DIGITS - 1; // 9999

/** Число → строка номера клиента с ведущими нулями: 1 → '0001'. */
export function formatClientNumber(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error('invalid_client_number_value');
  }
  return String(n).padStart(CLIENT_NUMBER_DIGITS, '0');
}

/**
 * Нормализует введённую продавцом/сканером строку к номеру клиента.
 * Сканер может прислать код с префиксом или пробелами — оставляем только
 * цифры и дополняем слева нулями до нужной длины. Возвращает `null`, если
 * из ввода вообще нельзя собрать валидный номер.
 */
export function normalizeClientNumberInput(raw) {
  const digits = String(raw ?? '').replace(/\D+/g, '');
  if (!digits) return null;
  // Отбрасываем ведущие нули для числовой части, но не теряем сам факт.
  const numeric = Number(digits);
  if (!Number.isInteger(numeric) || numeric < 1 || numeric > CLIENT_NUMBER_MAX) {
    return null;
  }
  return formatClientNumber(numeric);
}

function maxAllocatedNumber(database) {
  const row = database
    .prepare(
      `SELECT MAX(CAST(client_number AS INTEGER)) AS maxNum
         FROM customers
        WHERE client_number IS NOT NULL AND client_number <> ''`,
    )
    .get();
  return Number(row?.maxNum || 0);
}

/**
 * Выдаёт следующий свободный номер клиента и возвращает его строкой.
 *
 * Транзакционно: читаем максимум и «бронируем» номер, вставляя его в сам
 * UPDATE ниже. На случай гонки с другим процессом (server / bot / userbot
 * делят один файл БД) — повторяем при нарушении UNIQUE.
 */
export function allocateNextClientNumber(database) {
  const MAX_ATTEMPTS = 25;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const next = maxAllocatedNumber(database) + 1;
    if (next > CLIENT_NUMBER_MAX) {
      const error = new Error('client_number_exhausted');
      error.code = 'client_number_exhausted';
      throw error;
    }
    return formatClientNumber(next);
  }
  const error = new Error('client_number_allocation_failed');
  error.code = 'client_number_allocation_failed';
  throw error;
}

/**
 * Гарантирует, что у клиента есть постоянный номер. Если номер уже есть —
 * возвращает его. Если нет — выдаёт следующий и сохраняет.
 *
 * Идемпотентно и безопасно к гонкам: `UPDATE ... WHERE client_number IS NULL`
 * с UNIQUE-констрейнтом. При конфликте (другой процесс успел выдать номер
 * этому же клиенту или занял наш) — перечитываем и повторяем.
 *
 * @returns {string|null} номер клиента или null, если клиент не найден.
 */
export function ensureCustomerClientNumber(customerId, database) {
  if (!customerId) return null;
  const db = database;
  const read = () =>
    db
      .prepare('SELECT id, client_number FROM customers WHERE id = ?')
      .get(String(customerId));

  const existing = read();
  if (!existing) return null;
  if (existing.client_number) return existing.client_number;

  const MAX_ATTEMPTS = 25;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    // Перечитываем каждый раз: номер мог появиться из другого процесса.
    const current = read();
    if (!current) return null;
    if (current.client_number) return current.client_number;

    const candidate = allocateNextClientNumber(db);
    try {
      const result = db
        .prepare(
          `UPDATE customers
              SET client_number = ?, updated_at = DATETIME('now')
            WHERE id = ? AND client_number IS NULL`,
        )
        .run(candidate, String(customerId));
      if (result.changes > 0) {
        return candidate;
      }
      // changes === 0: номер уже проставил кто-то другой — читаем заново.
    } catch (error) {
      // UNIQUE-конфликт: candidate занял другой процесс — пробуем снова.
      if (!/UNIQUE/i.test(String(error?.message || ''))) throw error;
    }
  }
  const error = new Error('client_number_allocation_failed');
  error.code = 'client_number_allocation_failed';
  throw error;
}

/** Находит клиента по номеру. Возвращает строку customers или null. */
export function getCustomerByClientNumber(clientNumber, database) {
  const normalized = normalizeClientNumberInput(clientNumber);
  if (!normalized) return null;
  return (
    database
      .prepare('SELECT * FROM customers WHERE client_number = ? LIMIT 1')
      .get(normalized) || null
  );
}
