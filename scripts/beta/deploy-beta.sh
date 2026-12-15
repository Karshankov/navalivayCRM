#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
BETA_HOST="${BETA_SSH_HOST:-root@62.192.137.167}"
BETA_KEY="${BETA_SSH_KEY:-$HOME/.ssh/navalivay-beta}"
BETA_ROOT="/var/www/NAVALIVAY-BETA"
SSH_OPTS=(-i "$BETA_KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10)

if [[ ! -f "$BETA_KEY" ]]; then
  echo "[deploy:beta] Ошибка: SSH-ключ не найден: $BETA_KEY"
  exit 1
fi

BRANCH="$(git -C "$APP_DIR" rev-parse --abbrev-ref HEAD)"
SHA="$(git -C "$APP_DIR" rev-parse --short HEAD)"
TS="$(date -u +%Y%m%d_%H%M%S)"
RELEASE_NAME="${TS}_${SHA}"
RELEASE_DIR="${BETA_ROOT}/releases/${RELEASE_NAME}"

echo "[deploy:beta] Ветка: $BRANCH, коммит: $SHA, релиз: $RELEASE_NAME"

# 1. Локальная сборка frontend (чтобы не перегружать 2 ГБ RAM на BETA-сервере)
echo "[deploy:beta] Сборка frontend локально..."
npm --prefix "$APP_DIR/frontend" run build-only

BUILD_INFO_TMP="$(mktemp)"
trap 'rm -f "$BUILD_INFO_TMP"' EXIT
cat <<EOF > "$BUILD_INFO_TMP"
{
  "version": "${SHA}",
  "commit": "$(git -C "$APP_DIR" rev-parse HEAD)",
  "branch": "${BRANCH}",
  "builtAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "deployedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
}
EOF

# 2. Проверка целевого сервера и захват lock-файла
echo "[deploy:beta] Проверка BETA-сервера и блокировка параллельных деплоев..."
ssh "${SSH_OPTS[@]}" "$BETA_HOST" "bash -s" <<EOF
set -euo pipefail
if [[ ! -f "${BETA_ROOT}/shared/secrets/.env.beta" ]]; then
  echo "[deploy:beta] ОШИБКА: Отсутствует ${BETA_ROOT}/shared/secrets/.env.beta"
  exit 1
fi
if ! mkdir "${BETA_ROOT}/shared/deploy.lock" 2>/dev/null; then
  echo "[deploy:beta] ОШИБКА: Уже выполняется другой деплой (${BETA_ROOT}/shared/deploy.lock)"
  exit 1
fi
mkdir -p "${RELEASE_DIR}/frontend" "${RELEASE_DIR}/server" "${RELEASE_DIR}/shared" "${RELEASE_DIR}/ops/beta"
EOF

cleanup_remote_lock() {
  ssh "${SSH_OPTS[@]}" "$BETA_HOST" "rmdir '${BETA_ROOT}/shared/deploy.lock' 2>/dev/null || true" || true
}
trap 'rm -f "$BUILD_INFO_TMP"; cleanup_remote_lock' EXIT

# 3. Загрузка сборки и исходников backend/shared/ops
echo "[deploy:beta] Загрузка файлов на BETA..."
rsync -az --delete -e "ssh ${SSH_OPTS[*]}" \
  "$APP_DIR/frontend/dist/" "${BETA_HOST}:${RELEASE_DIR}/frontend/dist/"

rsync -az --delete -e "ssh ${SSH_OPTS[*]}" \
  --exclude 'node_modules' \
  --exclude '.env*' \
  --exclude 'data/' \
  --exclude 'logs/' \
  --exclude 'tests/.tmp-*' \
  "$APP_DIR/server/" "${BETA_HOST}:${RELEASE_DIR}/server/"

rsync -az --delete -e "ssh ${SSH_OPTS[*]}" \
  "$APP_DIR/shared/" "${BETA_HOST}:${RELEASE_DIR}/shared/"

rsync -az --delete -e "ssh ${SSH_OPTS[*]}" \
  "$APP_DIR/ops/beta/" "${BETA_HOST}:${RELEASE_DIR}/ops/beta/"

scp "${SSH_OPTS[@]}" "$APP_DIR/package.json" "${BETA_HOST}:${RELEASE_DIR}/package.json"
scp "${SSH_OPTS[@]}" "$BUILD_INFO_TMP" "${BETA_HOST}:${RELEASE_DIR}/build-info.json"

# 4. Установка Linux-зависимостей, бэкап БД, миграции, переключение и рестарт
echo "[deploy:beta] Установка зависимостей, бэкап БД и запуск миграций на сервере..."
ssh "${SSH_OPTS[@]}" "$BETA_HOST" "bash -s" <<EOF
set -euo pipefail
chown -R navalivay-beta:navalivay-beta "${RELEASE_DIR}"

cd "${RELEASE_DIR}/server"
sudo -u navalivay-beta env NODE_OPTIONS="--max-old-space-size=1024" npm install --omit=dev --no-audit --no-fund

# Согласованный online-бэкап текущей BETA-БД перед миграциями
if [[ -f "${BETA_ROOT}/shared/data/navalivay.db" ]]; then
  BACKUP_FILE="${BETA_ROOT}/shared/backups/pre-deploy_${RELEASE_NAME}.db"
  sudo -u navalivay-beta sqlite3 "${BETA_ROOT}/shared/data/navalivay.db" ".backup '\${BACKUP_FILE}'"
  echo "[deploy:beta] Создан pre-deploy бэкап: \${BACKUP_FILE}"
fi

# Запуск миграций с переменными окружения BETA
set -a
source "${BETA_ROOT}/shared/secrets/.env.beta"
set +a
sudo -u navalivay-beta --preserve-env=APP_ENV,NODE_ENV,BASE_URL,DATABASE_FILE,UPLOADS_DIR,ADMIN_CONFIG,SESSION_SECRET,STAFF_PIN_PEPPER,BETA_ALLOWED_TELEGRAM_IDS,BETA_ALLOWED_OUTGOING_IDS,BETA_OUTGOING_ENABLED,TELEGRAM_BOT_USERNAME,BOT_TOKEN \
  node -e "import('./db.js').then(m => { m.initDb(); console.log('[deploy:beta] Миграции БД применены'); })"

ln -sfn "${RELEASE_DIR}" "${BETA_ROOT}/current"

systemctl restart navalivay-beta-server.service
if systemctl is-enabled --quiet navalivay-beta-bot.service 2>/dev/null; then
  systemctl restart navalivay-beta-bot.service
fi
if systemctl is-enabled --quiet navalivay-beta-userbot.service 2>/dev/null; then
  systemctl restart navalivay-beta-userbot.service
fi

# Ожидание и проверка здоровья локально на сервере
sleep 2
curl -fsS http://127.0.0.1:8082/api/health
echo ""
curl -fsS http://127.0.0.1:8082/api/system/env
echo ""

# Оставляем только 5 последних релизов
cd "${BETA_ROOT}/releases"
ls -1t | tail -n +6 | xargs -r rm -rf
EOF

echo "[deploy:beta] Проверка внешней доступности https://beta.navalivay.store/api/system/env ..."
curl -fsS https://beta.navalivay.store/api/system/env
echo ""
echo "[deploy:beta] Готово! Релиз ${RELEASE_NAME} успешно развёрнут."
