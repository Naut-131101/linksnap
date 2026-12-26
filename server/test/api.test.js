// Test API trên PostgreSQL thật. CI luôn có TEST_DATABASE_URL; ở máy local
// không đặt biến này thì các test dưới đây được bỏ qua.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import { createApp } from '../src/app.js'
import { createLinksRepo, createPool, migrate } from '../src/db.js'

const url = process.env.TEST_DATABASE_URL

describe('API', { skip: !url && 'chưa đặt TEST_DATABASE_URL' }, () => {
  let pool, server, base

  const call = (method, path, body, key = 'bi-mat') =>
    fetch(base + path, {
      method,
      redirect: 'manual',
      headers: { 'content-type': 'application/json', 'x-access-key': key },
      body: body && JSON.stringify(body)
    })

  before(async () => {
    pool = createPool(url)
    await Promise.all([migrate(pool), migrate(pool)]) // như 2 instance cùng khởi động
    const app = createApp({
      repo: createLinksRepo(pool), publicUrl: 'https://link.example.com',
      accessKey: 'bi-mat', version: 'test'
    })
    await new Promise((resolve) => (server = app.listen(0, '127.0.0.1', resolve)))
    base = `http://127.0.0.1:${server.address().port}`
  })
  beforeEach(() => pool.query('TRUNCATE links RESTART IDENTITY CASCADE'))
  after(async () => {
    server.closeAllConnections()
    server.close()
    await pool.end()
  })

  test('CRUD trọn vòng đời', async () => {
    let res = await call('POST', '/api/links', { url: 'https://example.com/', title: 'Mẫu' })
    assert.equal(res.status, 201)
    const link = await res.json()
    assert.equal(link.code.length, 6)

    assert.equal((await (await call('GET', '/api/links')).json()).length, 1)

    res = await call('PUT', `/api/links/${link.id}`, { url: 'https://example.org/', title: 'Mới' })
    const updated = await res.json()
    assert.equal(updated.url, 'https://example.org/')
    assert.equal(updated.code, link.code, 'không gửi code thì giữ mã cũ')

    assert.equal((await call('DELETE', `/api/links/${link.id}`)).status, 200)
    assert.equal((await call('GET', `/api/links/${link.id}`)).status, 404)
  })

  test('mở link ngắn: chuyển hướng và đếm click', async () => {
    const link = await (await call('POST', '/api/links', { url: 'https://example.com/', code: 'demo' })).json()
    for (let i = 0; i < 3; i++) {
      const res = await call('GET', '/s/demo')
      assert.equal(res.status, 302)
      assert.equal(res.headers.get('location'), 'https://example.com/')
    }
    const detail = await (await call('GET', `/api/links/${link.id}`)).json()
    assert.equal(detail.clicks, 3)
    assert.equal(detail.daily.length, 7)
    assert.equal(detail.daily.at(-1).clicks, 3)
    assert.equal((await call('GET', '/s/khong-co')).status, 404)
  })

  test('dữ liệu sai trả 4xx chứ không làm sập server', async () => {
    assert.equal((await call('POST', '/api/links', { url: 'javascript:1' })).status, 400)
    assert.equal((await call('GET', '/api/links/abc')).status, 400)
    await call('POST', '/api/links', { url: 'https://a.vn', code: 'trung' })
    assert.equal((await call('POST', '/api/links', { url: 'https://b.vn', code: 'trung' })).status, 409)
    assert.equal((await call('GET', '/api/health')).status, 200)
  })

  test('sai khóa thì không ghi được, nhưng vẫn đọc được', async () => {
    assert.equal((await call('POST', '/api/links', { url: 'https://a.vn' }, 'sai')).status, 401)
    assert.equal((await call('DELETE', '/api/links/1', undefined, '')).status, 401)
    assert.equal((await call('GET', '/api/links', undefined, '')).status, 200)
  })

  test('/metrics có số request, độ trễ và số liệu nghiệp vụ', async () => {
    await call('GET', '/api/links/123')
    const text = await (await call('GET', '/metrics')).text()
    assert.match(text, /http_request_duration_seconds_count\{method="GET",route="\/api\/links\/:id",status="404"\}/)
    assert.match(text, /linksnap_db_up 1/)
    assert.match(text, /linksnap_redirects_total/)
  })
})
