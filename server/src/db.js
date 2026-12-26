import pg from 'pg'

// COUNT/BIGINT mặc định về dạng chuỗi; số click ở đây luôn an toàn với Number
pg.types.setTypeParser(20, Number)

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS links (
    id SERIAL PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    url TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    clicks BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS link_daily_clicks (
    link_id INTEGER NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    clicks BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (link_id, day)
  );
`

export function createPool(connectionString) {
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 3000,
    query_timeout: 5000
  })
  // Kết nối rảnh bị đứt (vd. restart PostgreSQL) không được làm sập app
  pool.on('error', (err) => console.error('Kết nối DB rảnh bị lỗi:', err.message))
  return pool
}

export async function migrate(pool) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    // 2 instance khởi động cùng lúc: khóa này bắt chúng tạo bảng lần lượt
    await client.query('SELECT pg_advisory_xact_lock(4242)')
    await client.query(SCHEMA)
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}

const COLUMNS = `id, code, url, title, clicks,
  created_at AS "createdAt", updated_at AS "updatedAt"`

// Mọi giá trị đều đi qua placeholder $1, $2... để chống SQL injection
export function createLinksRepo(pool) {
  const one = async (sql, params) => (await pool.query(sql, params)).rows[0] ?? null

  return {
    ping: () => pool.query('SELECT 1'),

    list: async () =>
      (await pool.query(`SELECT ${COLUMNS} FROM links ORDER BY id DESC LIMIT 200`)).rows,

    count: async () => (await one('SELECT count(*) AS n FROM links')).n,

    get: (id) => one(`SELECT ${COLUMNS} FROM links WHERE id = $1`, [id]),

    // 7 ngày gần nhất theo giờ Việt Nam, ngày không có click vẫn trả về 0
    dailyClicks: async (id) =>
      (
        await pool.query(
          `SELECT to_char(d, 'YYYY-MM-DD') AS day, COALESCE(c.clicks, 0) AS clicks
           FROM generate_series(
             (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 6,
             (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, interval '1 day') AS d
           LEFT JOIN link_daily_clicks c ON c.link_id = $1 AND c.day = d::date
           ORDER BY d`,
          [id]
        )
      ).rows,

    create: ({ code, url, title }) =>
      one(`INSERT INTO links (code, url, title) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`, [
        code, url, title
      ]),

    update: (id, { code, url, title }) =>
      one(
        `UPDATE links SET code = COALESCE(NULLIF($2, ''), code), url = $3, title = $4,
           updated_at = now() WHERE id = $1 RETURNING ${COLUMNS}`,
        [id, code, url, title]
      ),

    remove: (id) => one('DELETE FROM links WHERE id = $1 RETURNING id', [id]),

    // Tăng tổng click + click theo ngày trong MỘT câu lệnh (cùng thành công hoặc cùng hủy)
    hit: (code) =>
      one(
        `WITH hit AS (
           UPDATE links SET clicks = clicks + 1 WHERE code = $1 RETURNING id, url
         ), daily AS (
           INSERT INTO link_daily_clicks (link_id, day, clicks)
           SELECT id, (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 1 FROM hit
           ON CONFLICT (link_id, day) DO UPDATE SET clicks = link_daily_clicks.clicks + 1
         )
         SELECT url FROM hit`,
        [code]
      )
  }
}
