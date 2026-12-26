#!/usr/bin/env bash
# Dump database ra file nén có ngày giờ, giữ 7 bản mới nhất.
set -euo pipefail

DIR=/var/backups/linksnap
KEEP=7
file="$DIR/linksnap-$(date +%Y%m%d-%H%M%S).sql.gz"

umask 077
# Ghi ra .tmp trước: dump lỗi giữa chừng thì không để lại bản backup hỏng
trap 'rm -f "$file.tmp"' EXIT
pg_dump --clean --if-exists linksnap | gzip > "$file.tmp"
mv "$file.tmp" "$file"

find "$DIR" -name 'linksnap-*.sql.gz' | sort -r | tail -n +$((KEEP + 1)) | xargs -r rm --
echo "Đã backup: $file ($(du -h "$file" | cut -f1))"
