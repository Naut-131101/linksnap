# Triển khai từ VPS trắng

Trong tài liệu này: thay `<IP>` bằng IP của VPS, `<SSH_PORT>` bằng cổng SSH trong trang quản trị, `link.tenmien.vn` bằng subdomain của bạn. Lệnh trên máy local chạy được trong Git Bash hoặc PowerShell.

## 1. Trỏ subdomain

Trong trang quản lý DNS, bấm **Tạo bản ghi**: Host `link`, loại `A`, giá trị `<IP>`.

> Chỉ **thêm** bản ghi mới. Không sửa hay xóa bản ghi có sẵn, vì website và email khác có thể đang dùng chúng.

Kiểm tra: `nslookup link.tenmien.vn` phải trả về đúng `<IP>`.

## 2. Tạo SSH key cho pipeline

Trên máy local, đứng **ngoài** thư mục dự án:

```bash
ssh-keygen -t ed25519 -f linksnap_deploy -C linksnap-deploy
```

Nhấn Enter 2 lần để bỏ trống passphrase. `linksnap_deploy` là khóa bí mật, `linksnap_deploy.pub` là khóa công khai.

## 3. Tạo bot Telegram

1. Nhắn `/newbot` cho **@BotFather**, đặt tên, nhận **token**.
2. Mở bot vừa tạo, bấm **Start**, gửi một tin bất kỳ.
3. Mở `https://api.telegram.org/bot<TOKEN>/getUpdates`, lấy số `chat.id`.

## 4. Dựng VPS

```bash
# Máy local, đứng ở thư mục chứa linksnap/ (chưa chạy npm ci để khỏi chép node_modules)
scp -P <SSH_PORT> -r linksnap root@<IP>:/root/
ssh -p <SSH_PORT> root@<IP>
```

```bash
# Trên VPS
cd /root/linksnap
cp ops/config.env.example ops/config.env
nano ops/config.env        # điền DOMAIN, EMAIL, SSH_PORT, khóa công khai, Telegram
bash ops/scripts/setup-vps.sh
```

Cuối script in ra `ACCESS_KEY`: lưu lại, đây là khóa để tạo/sửa/xóa link.

**Trước khi đóng cửa sổ SSH này**, mở cửa sổ thứ hai và thử SSH lại để chắc tường lửa không chặn bạn. Nếu bị chặn, dùng Console (VNC) của nhà cung cấp rồi chạy `ufw allow <SSH_PORT>/tcp`.

Khi subdomain đã trỏ đúng:

```bash
bash ops/scripts/enable-https.sh
```

Lúc này website báo lỗi 404/500 là bình thường vì chưa có bản nào được deploy.

## 5. Tạo repo GitHub và khai báo secrets

Tạo repo trống tên `linksnap`. Vào **Settings → Secrets and variables → Actions**.

Tab **Secrets**:

| Tên | Giá trị |
|---|---|
| `VPS_HOST` | `<IP>` |
| `VPS_PORT` | `<SSH_PORT>` |
| `VPS_USER` | `deploy` |
| `VPS_SSH_KEY` | Toàn bộ nội dung file `linksnap_deploy` |
| `VPS_KNOWN_HOSTS` | Chạy trên VPS: `echo "[<IP>]:<SSH_PORT> $(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"` rồi chép cả dòng in ra |
| `TELEGRAM_BOT_TOKEN` | Token của bot |
| `TELEGRAM_CHAT_ID` | Số chat id |

Tab **Variables**: `DOMAIN` = `link.tenmien.vn`

## 6. Deploy lần đầu

```bash
cd linksnap
git init -b main
git add .
git status        # không được thấy config.env, .env hay linksnap_deploy
git commit -m "LinkSnap: ứng dụng và hạ tầng"
git remote add origin https://github.com/<USER>/linksnap.git
git push -u origin main
```

Tab **Actions** chạy xanh, Telegram nhận ✅, mở `https://link.tenmien.vn` thấy trang web.

## 7. Bật giám sát

```bash
# Trên VPS
cd /root/linksnap && bash ops/scripts/setup-monitoring.sh
bash ops/scripts/create-grafana-viewer.sh    # tài khoản chỉ-xem cho giảng viên
```

Mở `https://link.tenmien.vn/grafana/`, thư mục **LinkSnap** có 2 dashboard: *Ứng dụng* và *Máy chủ*. Kiểm tra Prometheus thấy đủ 3 nguồn:

```bash
curl -s localhost:9090/api/v1/targets | grep -o '"health":"[a-z]*"'    # 3 dòng "up"
```

## 8. Tắt đăng nhập SSH bằng mật khẩu (điểm cộng)

1. Thêm khóa công khai **của riêng bạn** (không phải khóa deploy) vào `/root/.ssh/authorized_keys`.
2. Mở cửa sổ mới, đăng nhập bằng key thành công.
3. Chạy `bash ops/scripts/harden-ssh.sh`.

## 9. Nghiệm thu

- [ ] `http://` tự chuyển sang `https://`
- [ ] Thêm, sửa, xóa link được; mở link ngắn thì số lượt mở tăng
- [ ] `https://link.tenmien.vn/metrics` trả 404; `http://<IP>:4001` không vào được
- [ ] `ufw status` chỉ có cổng SSH, 80, 443
- [ ] `ss -tlnp`: 4001, 4002, 5432, 3001, 9090, 9093, 9100 đều là `127.0.0.1`
- [ ] Diễn tập sự cố nhận đủ FIRING và RESOLVED (xem RUNBOOK)
- [ ] `systemctl start linksnap-backup` rồi `ls /var/backups/linksnap` thấy file
- [ ] `reboot`, đợi 2 phút: web, Grafana sống lại, dữ liệu còn nguyên

Thêm một dịch vụ uptime bên ngoài (ví dụ UptimeRobot) theo dõi `/api/health`: khi cả VPS sập thì Alertmanager cũng sập theo, chỉ bên ngoài mới báo được.

## Khi gặp lỗi

| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Actions: `Permission denied (publickey)` | `VPS_SSH_KEY` dán thiếu dòng đầu/cuối, hoặc `DEPLOY_PUBLIC_KEY` sai |
| Actions: `Host key verification failed` | `VPS_KNOWN_HOSTS` trống hoặc lấy sai cổng |
| `✗ Cổng 4001 không khỏe` | Trên VPS: `journalctl -u linksnap@4001 -n 50` |
| Certbot `Challenge failed` | DNS chưa cập nhật, hoặc nhà cung cấp VPS có tường lửa riêng chặn cổng 80 |
| Grafana báo 502 | `cd /opt/monitoring && docker compose logs grafana` |
| Không nhận cảnh báo | `docker compose logs alertmanager`; kiểm tra đã bấm Start với bot |
