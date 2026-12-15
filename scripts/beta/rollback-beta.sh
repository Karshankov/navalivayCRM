#!/usr/bin/env bash
set -euo pipefail

BETA_HOST="${BETA_SSH_HOST:-root@62.192.137.167}"
BETA_KEY="${BETA_SSH_KEY:-$HOME/.ssh/navalivay-beta}"
BETA_ROOT="/var/www/NAVALIVAY-BETA"
SSH_OPTS=(-i "$BETA_KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10)

echo "[rollback:beta] Поиск предыдущего релиза на ${BETA_HOST}..."
ssh "${SSH_OPTS[@]}" "$BETA_HOST" "bash -s" <<'EOF'
set -euo pipefail
BETA_ROOT="/var/www/NAVALIVAY-BETA"
CURRENT_TARGET="$(readlink -f "${BETA_ROOT}/current" || true)"
RELEASES=($(ls -1dt "${BETA_ROOT}"/releases/* 2>/dev/null || true))

if [[ ${#RELEASES[@]} -lt 2 ]]; then
  echo "[rollback:beta] ОШИБКА: Нет предыдущего релиза для отката."
  exit 1
fi

PREV_RELEASE=""
for r in "${RELEASES[@]}"; do
  if [[ "$r" != "$CURRENT_TARGET" ]]; then
    PREV_RELEASE="$r"
    break
  fi
done

if [[ -z "$PREV_RELEASE" ]]; then
  echo "[rollback:beta] ОШИБКА: Не удалось определить предыдущий релиз."
  exit 1
fi

echo "[rollback:beta] Текущий релиз: $CURRENT_TARGET"
echo "[rollback:beta] Откат на: $PREV_RELEASE"
ln -sfn "$PREV_RELEASE" "${BETA_ROOT}/current"

systemctl restart navalivay-beta-server.service
if systemctl is-enabled --quiet navalivay-beta-bot.service 2>/dev/null; then
  systemctl restart navalivay-beta-bot.service
fi
if systemctl is-enabled --quiet navalivay-beta-userbot.service 2>/dev/null; then
  systemctl restart navalivay-beta-userbot.service
fi

sleep 2
curl -fsS http://127.0.0.1:8082/api/health
echo ""
echo "[rollback:beta] ВНИМАНИЕ: Код откачен. Если откат связан с несовместимой миграцией БД,"
echo "доступные pre-deploy бэкапы находятся в ${BETA_ROOT}/shared/backups/:"
ls -lh "${BETA_ROOT}/shared/backups/" | tail -n 5
EOF
