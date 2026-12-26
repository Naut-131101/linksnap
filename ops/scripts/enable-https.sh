#!/usr/bin/env bash
# Cấp chứng chỉ Let's Encrypt và bật redirect HTTP sang HTTPS.
# Chạy sau khi bản ghi A của subdomain đã trỏ về VPS.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
[[ ${EMAIL:-} == *@* && $EMAIL != *example.com ]] || die "EMAIL trong config.env chưa đúng"

server_ip=$(curl -4fsS -m 10 https://api.ipify.org)
domain_ip=$(getent ahostsv4 "$DOMAIN" | awk 'NR == 1 {print $1}' || true)
[ "$server_ip" = "$domain_ip" ] ||
  die "$DOMAIN đang trỏ về '${domain_ip:-chưa có}', cần trỏ về $server_ip. Kiểm tra bản ghi A rồi đợi DNS cập nhật."

certbot --nginx -d "$DOMAIN" -m "$EMAIL" --agree-tos --no-eff-email --redirect --keep-until-expiring -n
step "Thử cơ chế tự gia hạn"
certbot renew --dry-run
systemctl list-timers certbot.timer --no-pager
