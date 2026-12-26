# shellcheck shell=bash
# Phần dùng chung cho các script cài đặt: kiểm tra quyền root + đọc config.env
[ "$(id -u)" -eq 0 ] || { echo "Hãy chạy bằng root (sudo)."; exit 1; }

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
CONFIG="$ROOT/ops/config.env"
[ -f "$CONFIG" ] || { echo "Thiếu $CONFIG. Hãy copy từ ops/config.env.example rồi điền."; exit 1; }
# shellcheck source=/dev/null
. "$CONFIG"

step() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
die() { printf '\033[1;31m%s\033[0m\n' "$*" >&2; exit 1; }

[[ ${DOMAIN:-} =~ ^[a-z0-9.-]+\.[a-z]+$ && $DOMAIN != *example.com ]] || die "DOMAIN trong config.env chưa đúng"
