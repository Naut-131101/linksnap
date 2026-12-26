const KEY_NAME = 'linksnap-access-key'

export const accessKey = {
  get: () => {
    try { return localStorage.getItem(KEY_NAME) ?? '' } catch { return '' }
  },
  set: (value) => {
    try { localStorage.setItem(KEY_NAME, value) } catch { /* trình duyệt chặn lưu trữ */ }
  }
}

export class ApiError extends Error {
  constructor(message, status = 0, errors = {}) {
    super(message)
    this.status = status
    this.errors = errors
  }
}

// Mọi tình huống xấu (mất mạng, quá giờ, server lỗi, Nginx trả HTML 502)
// đều quy về ApiError có câu thông báo đọc được.
export async function api(method, path, body) {
  let res
  try {
    res = await fetch('/api' + path, {
      method,
      signal: AbortSignal.timeout(10_000),
      headers: { 'Content-Type': 'application/json', 'X-Access-Key': accessKey.get().replace(/[^\x21-\x7e]/g, '') },
      body: body && JSON.stringify(body)
    })
  } catch {
    throw new ApiError('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.')
  }
  const data = await res.json().catch(() => null)
  if (res.ok && data !== null) return data
  if (res.status === 429) throw new ApiError('Bạn thao tác hơi nhanh, chờ vài giây rồi thử lại.', 429)
  throw new ApiError(data?.message ?? 'Máy chủ đang gặp sự cố, thử lại sau ít phút.', res.status, data?.errors)
}
