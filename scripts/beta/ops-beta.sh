#!/usr/bin/env bash
set -euo pipefail

CMD="${1:-status}"
BETA_HOST="${BETA_SSH_HOST:-root@62.192.137.167}"
BETA_KEY="${BETA_SSH_KEY:-$HOME/.ssh/navalivay-beta}"
SSH_OPTS=(-i "$BETA_KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10)

case "$CMD" in
  status)
    ssh "${SSH_OPTS[@]}" "$BETA_HOST" "systemctl status navalivay-beta-server navalivay-beta-bot navalivay-beta-userbot --no-pager || true; echo '--- RAM/SWAP ---'; free -h; echo '--- DISK ---'; df -h /var/www/NAVALIVAY-BETA"
    ;;
  logs)
    ssh "${SSH_OPTS[@]}" "$BETA_HOST" "journalctl -u navalivay-beta-server -u navalivay-beta-bot -u navalivay-beta-userbot -n 80 --no-pager"
    ;;
  restart)
    ssh "${SSH_OPTS[@]}" "$BETA_HOST" "systemctl restart navalivay-beta-server && (systemctl is-enabled --quiet navalivay-beta-bot && systemctl restart navalivay-beta-bot || true) && (systemctl is-enabled --quiet navalivay-beta-userbot && systemctl restart navalivay-beta-userbot || true) && sleep 2 && curl -fsS http://127.0.0.1:8082/api/health && echo ''"
    ;;
  *)
    echo "Usage: $0 {status|logs|restart}"
    exit 1
    ;;
esac
