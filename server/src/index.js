import { createApp } from './app.js'
import { createLinksRepo, createPool, migrate } from './db.js'

const { DATABASE_URL, PUBLIC_URL, ACCESS_KEY, HOST = '127.0.0.1', PORT = '4001' } = process.env

if (!DATABASE_URL) {
  console.error('Thiếu biến môi trường DATABASE_URL')
  process.exit(1)
}

async function main() {
  const pool = createPool(DATABASE_URL)
  try {
    await migrate(pool)
  } catch (err) {
    console.error('Không khởi tạo được database:', err.message)
    process.exit(1) // systemd sẽ tự chạy lại sau vài giây
  }

  const app = createApp({
    repo: createLinksRepo(pool),
    publicUrl: PUBLIC_URL,
    accessKey: ACCESS_KEY,
    version: process.env.APP_VERSION || 'dev',
    instance: PORT
  })

  // Chỉ nghe 127.0.0.1: bên ngoài bắt buộc phải đi qua Nginx
  const server = app.listen(Number(PORT), HOST, (err) => {
    if (err) {
      console.error('Không mở được cổng:', err.message)
      process.exit(1)
    }
    console.log(`LinkSnap chạy tại http://${HOST}:${PORT}`)
  })

  // systemd gửi SIGTERM khi restart: xử lý nốt request dở rồi mới tắt,
  // nhờ vậy deploy không làm rớt request
  function shutdown() {
    setTimeout(() => process.exit(1), 10_000).unref()
    server.close(async () => {
      await pool.end()
      process.exit(0)
    })
    server.closeIdleConnections()
  }
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

main()
