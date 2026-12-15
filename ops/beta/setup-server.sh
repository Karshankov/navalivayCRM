#!/usr/bin/env bash
set -euo pipefail

# Скрипт первичной настройки BETA-сервера (выполняется на 62.192.137.167 от root)
BETA_USER="navalivay-beta"
BETA_ROOT="/var/www/NAVALIVAY-BETA"

if ! id -u "$BETA_USER" >/dev/null 2>&1; then
  useradd --system --create-home --home-dir "$BETA_ROOT" --shell /usr/sbin/nologin "$BETA_USER"
fi

mkdir -p \
  "$BETA_ROOT/releases" \
  "$BETA_ROOT/shared/data" \
  "$BETA_ROOT/shared/uploads" \
  "$BETA_ROOT/shared/secrets" \
  "$BETA_ROOT/shared/backups"

chown -R "$BETA_USER:$BETA_USER" "$BETA_ROOT"
usermod -aG "$BETA_USER" www-data || true
chmod 750 "$BETA_ROOT" "$BETA_ROOT/shared" "$BETA_ROOT/shared/data" "$BETA_ROOT/shared/backups"
chmod 700 "$BETA_ROOT/shared/secrets"
chmod 755 "$BETA_ROOT/releases" "$BETA_ROOT/shared/uploads"
chmod -R g+rX "$BETA_ROOT/shared/uploads"

# Ограничение размера логов journald
mkdir -p /etc/systemd/journald.conf.d
cat <<'EOF' > /etc/systemd/journald.conf.d/navalivay-beta.conf
[Journal]
SystemMaxUse=200M
MaxRetentionSec=14day
EOF
systemctl restart systemd-journald || true

echo "[setup-server] Базовая структура $BETA_ROOT готова."
