#!/usr/bin/env bash
set -euo pipefail

PROD_HOST="${PROD_SSH_HOST:-root@89.191.229.34}"
BETA_HOST="${BETA_SSH_HOST:-root@62.192.137.167}"
BETA_KEY="${BETA_SSH_KEY:-$HOME/.ssh/navalivay-beta}"
PROD_KEY="${PROD_SSH_KEY:-$HOME/.ssh/id_ed25519}"
BETA_ROOT="/var/www/NAVALIVAY-BETA"

echo "=================================================================="
echo "ВНИМАНИЕ! Операция sync:beta-db:"
echo "1. Выполнит read-only Online Backup базы PRODUCTION (${PROD_HOST})."
echo "2. Перенесёт копию на BETA (${BETA_HOST}), очистит очереди/сессии."
echo "3. ЗАМЕНИТ текущую тестовую базу BETA (предварительно сделав её бэкап)."
echo "=================================================================="
read -r -p "Введите YES для подтверждения: " CONFIRM
if [[ "$CONFIRM" != "YES" ]]; then
  echo "[sync:beta-db] Отменено владельцем."
  exit 0
fi

TS="$(date -u +%Y%m%d_%H%M%S)"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

PROD_SSH=(-i "$PROD_KEY" -o ConnectTimeout=10)
BETA_SSH=(-i "$BETA_KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10)

echo "[sync:beta-db] Шаг 1/5: Online Backup на PRODUCTION..."
ssh "${PROD_SSH[@]}" "$PROD_HOST" "sqlite3 /var/www/NAVALIVAY/server/data/navalivay.db \".backup '/tmp/prod-beta-sync-${TS}.db'\" && sha256sum '/tmp/prod-beta-sync-${TS}.db'" | tee "${TMP_DIR}/prod.sha256"

echo "[sync:beta-db] Шаг 2/5: Перенос копии через локальную машину и удаление временного файла на PROD..."
scp "${PROD_SSH[@]}" "${PROD_HOST}:/tmp/prod-beta-sync-${TS}.db" "${TMP_DIR}/navalivay.db"
ssh "${PROD_SSH[@]}" "$PROD_HOST" "rm -f '/tmp/prod-beta-sync-${TS}.db'"

LOCAL_HASH="$(shasum -a 256 "${TMP_DIR}/navalivay.db" | awk '{print $1}')"
PROD_HASH="$(tail -n 1 "${TMP_DIR}/prod.sha256" | awk '{print $1}')"
if [[ "$LOCAL_HASH" != "$PROD_HASH" ]]; then
  echo "[sync:beta-db] ОШИБКА: Контрольные суммы не совпадают!"
  exit 1
fi
echo "[sync:beta-db] Контрольная сумма подтверждена: $LOCAL_HASH"

echo "[sync:beta-db] Шаг 3/5: Загрузка на BETA во временную директорию..."
scp "${BETA_SSH[@]}" "${TMP_DIR}/navalivay.db" "${BETA_HOST}:/tmp/beta-sync-source-${TS}.db"

echo "[sync:beta-db] Шаг 4/5: Санитизация, миграции и переключение на BETA..."
ssh "${BETA_SSH[@]}" "$BETA_HOST" "bash -s" <<EOF
set -euo pipefail
systemctl stop navalivay-beta-bot.service 2>/dev/null || true
systemctl stop navalivay-beta-userbot.service 2>/dev/null || true
systemctl stop navalivay-beta-server.service 2>/dev/null || true

if [[ -f "${BETA_ROOT}/shared/data/navalivay.db" ]]; then
  cp "${BETA_ROOT}/shared/data/navalivay.db" "${BETA_ROOT}/shared/backups/pre-sync_${TS}.db"
fi

set -a
source "${BETA_ROOT}/shared/secrets/.env.beta"
set +a

node "${BETA_ROOT}/current/ops/beta/prepare-beta-db.mjs" \
  --source "/tmp/beta-sync-source-${TS}.db" \
  --target "${BETA_ROOT}/shared/data/navalivay.db"

chown navalivay-beta:navalivay-beta "${BETA_ROOT}/shared/data/navalivay.db"
chmod 640 "${BETA_ROOT}/shared/data/navalivay.db"

cd "${BETA_ROOT}/current/server"
sudo -u navalivay-beta --preserve-env=APP_ENV,NODE_ENV,BASE_URL,DATABASE_FILE,UPLOADS_DIR,ADMIN_CONFIG,SESSION_SECRET,STAFF_PIN_PEPPER,BETA_ALLOWED_TELEGRAM_IDS,BETA_ALLOWED_OUTGOING_IDS,BETA_OUTGOING_ENABLED,TELEGRAM_BOT_USERNAME,BOT_TOKEN \
  node -e "import('./db.js').then(m => m.initDb())"

systemctl start navalivay-beta-server.service
sleep 2
curl -fsS http://127.0.0.1:8082/api/health
echo ""

rm -f "/tmp/beta-sync-source-${TS}.db"
EOF

echo "[sync:beta-db] Шаг 5/5: Завершено успешно!"
