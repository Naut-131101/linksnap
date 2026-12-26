#!/usr/bin/env bash
# Chuẩn bị một VPS Ubuntu 24.04 trắng. Chạy lại nhiều lần vẫn an toàn.
# Dùng: sudo bash ops/scripts/setup-vps.sh
set -euo pipefail
. "$(dirname "$0")/lib.sh"
export DEBIAN_FRONTEND=noninteractive

[[ ${SSH_PORT:-} =~ ^[0-9]+$ ]] || die "SSH_PORT trong config.env chưa đúng"
[[ ${DEPLOY_PUBLIC_KEY:-} == ssh-* && $DEPLOY_PUBLIC_KEY != *AAAA...* ]] || die "DEPLOY_PUBLIC_KEY chưa đúng"

step "1/8 Cập nhật hệ thống, cài gói cần thiết"
apt-get update -q
apt-get upgrade -yq
apt-get install -yq curl ca-certificates openssl ufw fail2ban nginx postgresql certbot python3-certbot-nginx

step "2/8 Swap 2GB (phòng hết RAM khi chạy thêm bộ giám sát)"
if [ -z "$(swapon --show --noheadings)" ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

step "3/8 Node.js 24 LTS (chỉ để chạy, không build trên VPS)"
if ! node -v 2>/dev/null | grep -q '^v24\.'; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -yq nodejs
fi

step "4/8 Tường lửa: chỉ mở SSH, 80, 443"
# Mở mọi cổng SSH đang dùng thật TRƯỚC khi bật ufw để không tự khóa mình ở ngoài
ssh_ports=$( { echo "$SSH_PORT"; sshd -T 2>/dev/null | awk '$1 == "port" {print $2}'
               awk '{print $4}' <<< "${SSH_CONNECTION:-}"; } | grep -E '^[0-9]+$' | sort -un)
for port in $ssh_ports; do ufw allow "$port/tcp" comment SSH; done
ufw allow 80/tcp comment HTTP
ufw allow 443/tcp comment HTTPS
ufw default deny incoming
ufw --force enable

# fail2ban: sai mật khẩu SSH 5 lần thì chặn IP 1 giờ
cat > /etc/fail2ban/jail.d/linksnap.conf <<EOF
[sshd]
enabled = true
backend = systemd
port = $(paste -sd, <<< "$ssh_ports")
maxretry = 5
bantime = 1h
EOF
systemctl enable fail2ban
systemctl restart fail2ban

step "5/8 User hệ thống"
id linksnap &>/dev/null || useradd --system --no-create-home --shell /usr/sbin/nologin linksnap
id deploy &>/dev/null || useradd --create-home --shell /bin/bash deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
echo "$DEPLOY_PUBLIC_KEY" > /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys
# User deploy chỉ được đúng 2 lệnh sudo này, không hơn
cat > /etc/sudoers.d/linksnap <<'EOF'
deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart linksnap@4001, /usr/bin/systemctl restart linksnap@4002
EOF
chmod 440 /etc/sudoers.d/linksnap
visudo -cqf /etc/sudoers.d/linksnap
install -d -o deploy -g deploy /opt/linksnap /opt/linksnap/releases

step "6/8 PostgreSQL: user riêng, mật khẩu ngẫu nhiên, chỉ nghe localhost"
install -d -m 700 /etc/linksnap
if [ ! -f /etc/linksnap/app.env ]; then
  db_password=$(openssl rand -hex 24)
  (cd /tmp && sudo -u postgres psql -q -v ON_ERROR_STOP=1) <<EOF
DROP ROLE IF EXISTS linksnap;
CREATE ROLE linksnap LOGIN PASSWORD '$db_password';
CREATE DATABASE linksnap OWNER linksnap;
REVOKE CONNECT ON DATABASE linksnap FROM PUBLIC;
EOF
  (umask 077 && cat > /etc/linksnap/app.env <<EOF
DATABASE_URL=postgres://linksnap:$db_password@127.0.0.1:5432/linksnap
PUBLIC_URL=https://$DOMAIN
ACCESS_KEY=$(openssl rand -hex 12)
EOF
  )
fi
systemctl enable --now postgresql

step "7/8 systemd: 2 instance app + backup hằng ngày"
install -m 644 "$ROOT"/ops/systemd/* /etc/systemd/system/
install -m 755 "$ROOT/ops/scripts/backup-db.sh" /usr/local/bin/linksnap-backup
install -d -m 700 -o postgres -g postgres /var/backups/linksnap
timedatectl set-timezone Asia/Ho_Chi_Minh
systemctl daemon-reload
systemctl enable linksnap@4001 linksnap@4002
systemctl enable --now linksnap-backup.timer

step "8/8 Nginx"
sed "s/__DOMAIN__/$DOMAIN/g" "$ROOT/ops/nginx/linksnap.conf" > /etc/nginx/sites-available/linksnap
ln -sfn /etc/nginx/sites-available/linksnap /etc/nginx/sites-enabled/linksnap
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable nginx
systemctl reload-or-restart nginx
# Chạy lại script sau khi đã có chứng chỉ: gắn lại HTTPS vào file vừa ghi đè
if [ -d "/etc/letsencrypt/live/$DOMAIN" ]; then bash "$ROOT/ops/scripts/enable-https.sh"; fi

step "Xong. Khóa truy cập để tạo/sửa/xóa link:"
grep '^ACCESS_KEY=' /etc/linksnap/app.env
ufw status
