#!/usr/bin/env bash
# Cài Docker và bật bộ giám sát. Chạy lại sau mỗi lần sửa thư mục monitoring/.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
[[ ${TELEGRAM_BOT_TOKEN:-} =~ ^[0-9]+:.+$ ]] || die "TELEGRAM_BOT_TOKEN trong config.env chưa đúng"
[[ ${TELEGRAM_CHAT_ID:-} =~ ^-?[0-9]+$ ]] || die "TELEGRAM_CHAT_ID phải là số"

if ! docker compose version &>/dev/null; then
  step "Cài Docker"
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker

step "Chép cấu hình vào /opt/monitoring"
DEST=/opt/monitoring
install -d "$DEST" "$DEST/secrets"
cp -r "$ROOT"/monitoring/. "$DEST/"
sed -i "s/__CHAT_ID__/$TELEGRAM_CHAT_ID/" "$DEST/alertmanager/alertmanager.yml"
sed -i "s/__DOMAIN__/$DOMAIN/" "$DEST/prometheus/prometheus.yml"
# Token nằm trong file riêng, chỉ user của container (nobody = 65534) đọc được
printf %s "$TELEGRAM_BOT_TOKEN" > "$DEST/secrets/telegram_token"
chown 65534:65534 "$DEST/secrets/telegram_token"
chmod 400 "$DEST/secrets/telegram_token"

if [ ! -f "$DEST/.env" ]; then
  (umask 077 && printf 'DOMAIN=%s\nGRAFANA_ADMIN_PASSWORD=%s\n' "$DOMAIN" "$(openssl rand -hex 12)" > "$DEST/.env")
fi

chmod -R a+rX "$DEST/prometheus" "$DEST/alertmanager" "$DEST/grafana"

step "Khởi động"
cd "$DEST"
docker compose up -d --force-recreate --remove-orphans

for _ in $(seq 60); do
  curl -fs -m 2 http://127.0.0.1:3001/grafana/api/health > /dev/null && break
  sleep 2
done
docker compose ps
echo
echo "Grafana:  https://$DOMAIN/grafana/   user: admin"
grep GRAFANA_ADMIN_PASSWORD .env
