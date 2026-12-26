#!/usr/bin/env bash
# Tắt đăng nhập SSH bằng mật khẩu, chỉ còn SSH key.
# CHỈ chạy sau khi đã tự đăng nhập root bằng key thành công ở một cửa sổ khác.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Hãy chạy bằng root."; exit 1; }
grep -qE '^(ssh|ecdsa)-' /root/.ssh/authorized_keys 2>/dev/null ||
  { echo "root chưa có SSH key nào. Dừng lại để bạn không bị khóa ngoài."; exit 1; }

read -rp "Bạn đã thử đăng nhập root bằng key thành công chưa? (yes/no) " answer
[ "$answer" = yes ] || exit 1

# sshd lấy giá trị ĐẦU TIÊN đọc được, nên tên file bắt đầu bằng 00
cat > /etc/ssh/sshd_config.d/00-linksnap.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
sshd -t
systemctl reload ssh
echo "Xong. GIỮ cửa sổ này, mở cửa sổ mới thử đăng nhập lại. Nếu lỗi:"
echo "  rm /etc/ssh/sshd_config.d/00-linksnap.conf && systemctl reload ssh"
