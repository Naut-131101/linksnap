# Runbook

Mọi lệnh chạy trên VPS bằng root. Sau khi xử lý, đợi tin RESOLVED để xác nhận. **Leo thang** nghĩa là ngừng tự mò và báo người phụ trách kèm log.

| Cảnh báo | Kiểm tra | Xử lý | Leo thang khi |
|---|---|---|---|
| 🔴 **AppDown** | `systemctl status 'linksnap@*'`<br>`journalctl -u 'linksnap@*' -n 50` | `systemctl restart linksnap@4001 linksnap@4002`. Vừa deploy xong: chạy Rollback | 10 phút chưa lên lại |
| 🔴 **DatabaseDown** | `systemctl status postgresql@16-main`<br>`df -h /` (đầy đĩa là nguyên nhân hay gặp) | `systemctl restart postgresql` | Log báo hỏng dữ liệu: dừng lại, không tự sửa |
| 🔴 **NodeExporterDown** | `cd /opt/monitoring && docker compose ps` | `docker compose up -d` | 30 phút |
| 🟠 **InstanceDown** | `journalctl -u 'linksnap@*' -n 50` | Restart instance bị chết | Chết lại nhiều lần trong ngày |
| 🟠 **HighErrorRate** | `journalctl -u 'linksnap@*' --since '15 min ago'` | Vừa deploy xong: chạy Rollback | Rollback không hết |
| 🟠 **HighCPU** | `top -b -n 1 \| head -15` | Tìm process chiếm CPU, đối chiếu lượng request trên dashboard | Kéo dài 1 giờ |
| 🟠 **HighRAM** | `free -h`<br>`ps aux --sort=-%mem \| head` | Restart process tăng RAM bất thường | Tái diễn hằng ngày: cần nâng RAM |
| 🟠 **DiskAlmostFull** | `du -xh / --max-depth=2 \| sort -h \| tail` | `journalctl --vacuum-size=200M`<br>`docker image prune -a` | Vẫn trên 85% |

## Rollback

GitHub → **Actions → Rollback → Run workflow**. Hoặc trên VPS:

```bash
sudo -u deploy bash /opt/linksnap/current/release.sh rollback
```

Rollback chỉ đổi code, không đổi database.

## Backup và khôi phục

Tự chạy 02:30 mỗi ngày, giữ 7 bản tại `/var/backups/linksnap`.

```bash
systemctl start linksnap-backup                      # backup ngay
systemctl list-timers linksnap-backup.timer          # lần chạy kế tiếp
bash /root/linksnap/ops/scripts/restore-db.sh /var/backups/linksnap/<file>.sql.gz
```

Backup nằm cùng VPS nên không cứu được khi mất cả VPS. Thỉnh thoảng tải một bản về máy: `scp -P <SSH_PORT> root@<IP>:/var/backups/linksnap/<file> .`

## Diễn tập sự cố

```bash
systemctl stop linksnap@4001 linksnap@4002     # khoảng 1,5 phút sau: 🔴 FIRING AppDown
systemctl start linksnap@4001 linksnap@4002    # khoảng 1 phút sau: ✅ RESOLVED
```
