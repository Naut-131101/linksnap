// Logic thuần (không đụng DB, không đụng HTTP) nên unit test được ngay.
import { randomInt } from 'node:crypto'

// Bỏ các ký tự dễ nhìn nhầm: 0/O, 1/l/I
const ALPHABET = '23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ'
const CODE_PATTERN = /^[a-zA-Z0-9_-]{3,32}$/

export function generateCode(length = 6) {
  let code = ''
  for (let i = 0; i < length; i++) code += ALPHABET[randomInt(ALPHABET.length)]
  return code
}

/**
 * Kiểm tra dữ liệu người dùng gửi lên.
 * Trả về { value, errors }; errors rỗng nghĩa là hợp lệ.
 */
export function validateLink(input, publicUrl) {
  const errors = {}
  const text = (v) => (typeof v === 'string' ? v.trim() : '')
  const rawUrl = text(input?.url)
  const title = text(input?.title)
  const code = text(input?.code)

  let url = null
  try {
    url = new URL(rawUrl)
  } catch {
    // Không parse được: xử lý chung ở dưới
  }

  if (!rawUrl) errors.url = 'Vui lòng nhập URL đích'
  else if (rawUrl.length > 2048) errors.url = 'URL tối đa 2048 ký tự'
  // Chỉ nhận http/https: chặn javascript:, data:, file:...
  else if (!url || !['http:', 'https:'].includes(url.protocol)) {
    errors.url = 'URL phải bắt đầu bằng http:// hoặc https://'
  }
  // Link trỏ về chính mình có thể tạo vòng lặp chuyển hướng vô tận
  else if (publicUrl && url.host === new URL(publicUrl).host) {
    errors.url = 'Không thể rút gọn link của chính trang này'
  }

  if (title.length > 120) errors.title = 'Tiêu đề tối đa 120 ký tự'
  if (code && !CODE_PATTERN.test(code)) {
    errors.code = 'Mã gồm 3-32 ký tự: chữ không dấu, số, gạch ngang, gạch dưới'
  }

  return { value: { url: url?.href ?? rawUrl, title, code }, errors }
}

export function parseId(raw) {
  const id = Number(raw)
  return Number.isInteger(id) && id > 0 && id <= 2147483647 ? id : null
}
