import express from 'express'
import { createHash, timingSafeEqual } from 'node:crypto'
import { createMetrics } from './metrics.js'
import { generateCode, parseId, validateLink } from './links-logic.js'

const UNIQUE_VIOLATION = '23505' // mã lỗi "trùng khóa" của PostgreSQL
const sha256 = (s) => createHash('sha256').update(s).digest()

export function createApp({ repo, publicUrl, accessKey = '', version = 'dev', instance = '' }) {
  const app = express()
  const metrics = createMetrics(repo)
  app.disable('x-powered-by')

  // Khai báo TRƯỚC middleware đo để không tự đếm request của Prometheus.
  // Nginx không proxy /metrics nên endpoint này chỉ gọi được từ trong VPS.
  app.get('/metrics', metrics.handler)
  app.use(metrics.middleware)
  app.use(express.json({ limit: '16kb' }))

  // Ai cũng xem được danh sách, nhưng tạo/sửa/xóa phải có khóa. Nếu bỏ ngỏ,
  // kẻ xấu sẽ dùng domain của bạn để rút gọn link lừa đảo.
  function requireKey(req, res, next) {
    if (!accessKey) return next()
    if (timingSafeEqual(sha256(req.get('x-access-key') ?? ''), sha256(accessKey))) return next()
    res.status(401).json({ message: 'Cần khóa truy cập để tạo, sửa hoặc xóa link' })
  }

  function readId(req, res, next) {
    req.linkId = parseId(req.params.id)
    if (!req.linkId) return res.status(400).json({ message: 'ID không hợp lệ' })
    next()
  }

  function readBody(req, res, next) {
    const { value, errors } = validateLink(req.body, publicUrl)
    if (Object.keys(errors).length) {
      return res.status(400).json({ message: 'Dữ liệu chưa hợp lệ', errors })
    }
    req.link = value
    next()
  }

  const notFound = (res) => res.status(404).json({ message: 'Không tìm thấy link' })

  // Pipeline gọi sau deploy. DB hỏng cũng tính là không khỏe → trả 503
  app.get('/api/health', async (req, res) => {
    const info = { version, instance, uptime: Math.round(process.uptime()) }
    try {
      await repo.ping()
      res.json({ status: 'ok', database: 'ok', ...info })
    } catch {
      res.status(503).json({ status: 'error', database: 'error', ...info })
    }
  })

  app.get('/api/links', async (req, res) => res.json(await repo.list()))

  app.get('/api/links/:id', readId, async (req, res) => {
    const link = await repo.get(req.linkId)
    if (!link) return notFound(res)
    res.json({ ...link, daily: await repo.dailyClicks(link.id) })
  })

  app.post('/api/links', requireKey, readBody, async (req, res) => {
    // Người dùng tự đặt mã: thử 1 lần. Mã ngẫu nhiên: trùng thì sinh lại.
    const attempts = req.link.code ? 1 : 5
    for (let i = 1; ; i++) {
      try {
        const link = await repo.create({ ...req.link, code: req.link.code || generateCode() })
        metrics.linksCreated.inc()
        return res.status(201).json(link)
      } catch (err) {
        if (err.code !== UNIQUE_VIOLATION || i >= attempts) throw err
      }
    }
  })

  app.put('/api/links/:id', requireKey, readId, readBody, async (req, res) => {
    const link = await repo.update(req.linkId, req.link)
    link ? res.json(link) : notFound(res)
  })

  app.delete('/api/links/:id', requireKey, readId, async (req, res) => {
    const removed = await repo.remove(req.linkId)
    removed ? res.json({ id: removed.id }) : notFound(res)
  })

  app.get('/s/:code', async (req, res) => {
    const link = await repo.hit(req.params.code)
    metrics.redirects.inc({ result: link ? 'ok' : 'not_found' })
    if (!link) return res.status(404).type('text').send('Link không tồn tại hoặc đã bị xóa')
    // 302 + no-store: trình duyệt không nhớ, nên lượt sau vẫn được đếm
    res.set('Cache-Control', 'no-store').redirect(302, link.url)
  })

  app.use((req, res) => res.status(404).json({ message: 'Không có endpoint này' }))

  // Express 5 tự chuyển lỗi của hàm async về đây
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    if (err.code === UNIQUE_VIOLATION) {
      const message = 'Mã này đã có người dùng'
      return res.status(409).json({ message, errors: { code: message } })
    }
    if (err.status >= 400 && err.status < 500) {
      return res.status(err.status).json({ message: 'Request không hợp lệ' })
    }
    console.error(`${req.method} ${req.path}:`, err)
    res.status(500).json({ message: 'Lỗi máy chủ, vui lòng thử lại sau' })
  })

  return app
}
