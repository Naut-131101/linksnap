import client from 'prom-client'

export function createMetrics(repo) {
  const registry = new client.Registry()
  // CPU, RAM, event loop, GC... của process Node
  client.collectDefaultMetrics({ register: registry })

  const httpDuration = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'Thời gian xử lý HTTP request (giây)',
    labelNames: ['method', 'route', 'status'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [registry]
  })

  // ---- Số liệu nghiệp vụ ----
  const linksCreated = new client.Counter({
    name: 'linksnap_links_created_total',
    help: 'Số link được tạo',
    registers: [registry]
  })
  const redirects = new client.Counter({
    name: 'linksnap_redirects_total',
    help: 'Số lượt mở link ngắn',
    labelNames: ['result'], // ok | not_found
    registers: [registry]
  })
  redirects.inc({ result: 'ok' }, 0)
  redirects.inc({ result: 'not_found' }, 0)

  const dbUp = new client.Gauge({
    name: 'linksnap_db_up',
    help: '1 = app truy vấn được PostgreSQL, 0 = không',
    registers: [registry]
  })
  const linksTotal = new client.Gauge({
    name: 'linksnap_links',
    help: 'Số link đang có trong database',
    registers: [registry]
  })

  function middleware(req, res, next) {
    const end = httpDuration.startTimer()
    res.on('finish', () => {
      // Dùng MẪU route (/api/links/:id) chứ không dùng URL thật: mỗi giá trị
      // nhãn là một chuỗi dữ liệu mới, URL thật sẽ làm Prometheus phình bộ nhớ
      end({ method: req.method, route: req.route?.path ?? 'unmatched', status: res.statusCode })
    })
    next()
  }

  async function handler(req, res) {
    try {
      linksTotal.set(await repo.count())
      dbUp.set(1)
    } catch {
      dbUp.set(0)
    }
    res.set('Content-Type', registry.contentType)
    res.end(await registry.metrics())
  }

  return { middleware, handler, linksCreated, redirects }
}
