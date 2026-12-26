# LinkSnap

Rút gọn link và đếm lượt mở theo ngày, kèm đầy đủ phần vận hành: HTTPS, CI/CD, giám sát, cảnh báo Telegram, backup, rollback.

**Stack:** React (Vite) · Node.js/Express · PostgreSQL · Nginx · systemd · GitHub Actions · Prometheus, Grafana, Alertmanager

## Kiến trúc

```mermaid
flowchart LR
  user([Người dùng]) -->|HTTPS 443| nginx
  dev([Lập trình viên]) -->|git push main| gha[GitHub Actions<br>test → build → deploy → health check]
  gha -->|SSH key: gói đã build| rel
  gha -->|✅ / ❌| tg([Telegram])
  subgraph vps [VPS Ubuntu, ufw chỉ mở SSH, 80, 443]
    nginx[Nginx] -->|/| rel[(/opt/linksnap/current)]
    nginx -->|/api, /s| a1[linksnap@4001]
    nginx -->|/api, /s| a2[linksnap@4002]
    nginx -->|/grafana| graf[Grafana :3001]
    a1 & a2 --> pg[(PostgreSQL :5432)]
    prom[Prometheus :9090] -->|/metrics| a1 & a2
    prom --> ne[node-exporter :9100]
    graf --> prom
    prom -->|cảnh báo| am[Alertmanager :9093]
  end
  am -->|FIRING / RESOLVED| tg
```

Mọi cổng nội bộ chỉ nghe `127.0.0.1`.

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `server/` | REST API, metrics, unit test và API test |
| `client/` | Giao diện React |
| `ops/` | Script dựng VPS, cấu hình Nginx, systemd, phát hành/rollback, backup |
| `monitoring/` | Docker Compose, Prometheus, quy tắc cảnh báo và test của chúng, Alertmanager, dashboard Grafana |
| `.github/workflows/` | `ci.yml`, `deploy.yml`, `rollback.yml` |
| `docs/` | [Hướng dẫn triển khai](docs/TRIEN-KHAI.md) · [Runbook](docs/RUNBOOK.md) |

## API

| Method | Đường dẫn | Ghi chú |
|---|---|---|
| GET | `/api/links` | 200 link mới nhất |
| GET | `/api/links/:id` | Kèm lượt mở 7 ngày gần nhất |
| POST | `/api/links` | `{ url, title?, code? }`, cần khóa |
| PUT | `/api/links/:id` | `{ url, title?, code? }`, cần khóa |
| DELETE | `/api/links/:id` | Cần khóa |
| GET | `/api/health` | 200 khi app và database khỏe, 503 khi database lỗi |
| GET | `/s/:code` | Chuyển hướng 302 và đếm lượt mở |
| GET | `/metrics` | Chỉ gọi được từ trong VPS |

"Cần khóa" = gửi header `X-Access-Key`. Không có lớp này, bất kỳ ai cũng có thể dùng domain để rút gọn link lừa đảo.

## Chạy trên máy local

Cần Node.js 22 trở lên và Docker.

```bash
docker run -d --name linksnap-db -p 127.0.0.1:5432:5432 \
  -e POSTGRES_USER=linksnap -e POSTGRES_PASSWORD=linksnap -e POSTGRES_DB=linksnap postgres:16

# Terminal 1
cd server && cp .env.example .env && npm ci && npm run dev

# Terminal 2, rồi mở http://localhost:5173
cd client && npm ci && npm run dev
```

Chạy test: `cd server && npm test`. API test cần một database riêng (**dữ liệu trong đó bị xóa mỗi lần chạy**):

```bash
docker exec linksnap-db createdb -U linksnap linksnap_test
TEST_DATABASE_URL=postgres://linksnap:linksnap@127.0.0.1:5432/linksnap_test npm test
```

## Dựng lại toàn bộ hệ thống

Từ một VPS Ubuntu 24.04 trắng, làm theo [docs/TRIEN-KHAI.md](docs/TRIEN-KHAI.md).
