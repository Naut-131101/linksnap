#!/usr/bin/env bash
# Khôi phục database từ một bản backup.
# Dùng: sudo bash restore-db.sh /var/backups/linksnap/linksnap-....sql.gz
set -euo pipefail

file=${1:?Thiếu đường dẫn file backup. Xem danh sách: ls /var/backups/linksnap}
gzip -t "$file"

read -rp "Dữ liệu hiện tại sẽ bị thay bằng $file. Gõ 'yes' để tiếp tục: " answer
[ "$answer" = yes ] || { echo "Đã hủy."; exit 1; }

echo "Backup dữ liệu hiện tại trước cho chắc..."
systemctl start linksnap-backup.service

systemctl stop linksnap@4001 linksnap@4002
trap 'systemctl start linksnap@4001 linksnap@4002' EXIT
# --single-transaction: lỗi ở bất kỳ dòng nào thì hủy hết, dữ liệu cũ còn nguyên
gunzip -c "$file" | sudo -u postgres psql -q -v ON_ERROR_STOP=1 --single-transaction linksnap > /dev/null
echo "Khôi phục xong."
