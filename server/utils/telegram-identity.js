/**
 * Единая нормализация Telegram username.
 *
 * Раньше функция жила в `loyalty.js` вместе со старой системой штампов.
 * Систему удалили, а нормализация осталась нужна колесу фортуны и другим
 * модулям — поэтому вынесена в отдельный утилит.
 */
export function normalizeTelegramUsername(value) {
  return typeof value === "string" ? value.trim().replace(/^@+/, "") : "";
}
