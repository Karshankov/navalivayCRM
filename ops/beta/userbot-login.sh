#!/usr/bin/env bash
set -euo pipefail

BETA_ROOT="/var/www/NAVALIVAY-BETA"
ENV_FILE="${BETA_ROOT}/shared/secrets/.env.beta"
PROXY_CONF="${BETA_ROOT}/shared/secrets/proxychains-beta.conf"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "[userbot-login] Ошибка: не найден $ENV_FILE" >&2
  exit 1
fi
if [[ ! -f "$PROXY_CONF" ]]; then
  echo "[userbot-login] Ошибка: не найден $PROXY_CONF" >&2
  exit 1
fi

set -a
source "$ENV_FILE"
set +a

cd "${BETA_ROOT}/current/server"
exec sudo -u navalivay-beta \
  --preserve-env=TELEGRAM_API_ID,TELEGRAM_API_HASH,USERBOT_SESSION_FILE \
  proxychains4 -q -f "$PROXY_CONF" \
  node "${BETA_ROOT}/current/server/userbot/login-interactive.js"
