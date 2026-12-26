import assert from 'node:assert/strict'
import { test } from 'node:test'
import { generateCode, parseId, validateLink } from '../src/links-logic.js'

const SITE = 'https://link.example.com'

test('generateCode: đúng độ dài, không có ký tự dễ nhầm', () => {
  for (let i = 0; i < 200; i++) {
    const code = generateCode()
    assert.equal(code.length, 6)
    assert.doesNotMatch(code, /[01OlI]/)
  }
})

test('validateLink: nhận URL hợp lệ và cắt khoảng trắng', () => {
  const { value, errors } = validateLink(
    { url: '  https://example.com/a?b=1 ', title: ' Bài viết ', code: 'bai-viet' }, SITE)
  assert.deepEqual(errors, {})
  assert.deepEqual(value, { url: 'https://example.com/a?b=1', title: 'Bài viết', code: 'bai-viet' })
})

test('validateLink: chặn URL rỗng, sai định dạng và giao thức nguy hiểm', () => {
  for (const url of ['', 'abc', 'javascript:alert(1)', 'file:///etc/passwd', undefined, 42]) {
    assert.ok(validateLink({ url }, SITE).errors.url, `phải chặn: ${url}`)
  }
  assert.ok(validateLink(undefined, SITE).errors.url)
})

test('validateLink: chặn link trỏ về chính trang này', () => {
  assert.ok(validateLink({ url: SITE + '/s/abc' }, SITE).errors.url)
})

test('validateLink: kiểm tra mã tự đặt', () => {
  const codeError = (code) => validateLink({ url: 'https://a.vn', code }, SITE).errors.code
  assert.equal(codeError('khuyen-mai_2026'), undefined)
  assert.ok(codeError('ab'))
  assert.ok(codeError('có dấu'))
  assert.ok(codeError('a/../b'))
})

test('parseId: chỉ nhận số nguyên dương trong phạm vi INTEGER', () => {
  assert.equal(parseId('12'), 12)
  for (const bad of ['0', '-1', '1.5', 'abc', '99999999999']) assert.equal(parseId(bad), null)
})
