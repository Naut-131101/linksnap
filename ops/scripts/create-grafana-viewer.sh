#!/usr/bin/env bash
# Tạo tài khoản Grafana chỉ-xem (role Viewer) để nộp cho giảng viên.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Hãy chạy bằng root (sudo)."; exit 1; }
# shellcheck source=/dev/null
. /opt/monitoring/.env

password=$(openssl rand -hex 8)
# User mới tạo qua API mặc định có role Viewer (cấu hình trong docker-compose.yml)
curl -fsS -u "admin:$GRAFANA_ADMIN_PASSWORD" -H 'Content-Type: application/json' \
  -d "{\"name\":\"Giảng viên\",\"login\":\"giangvien\",\"password\":\"$password\"}" \
  http://127.0.0.1:3001/grafana/api/admin/users
printf '\n\nhttps://%s/grafana/\nUser: giangvien\nMật khẩu: %s\n' "$DOMAIN" "$password"
