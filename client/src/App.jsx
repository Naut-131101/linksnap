import { useCallback, useEffect, useRef, useState } from 'react'
import { accessKey, api } from './api.js'

const EMPTY = { url: '', title: '', code: '' }
const shortUrl = (code) => `${location.origin}/s/${code}`
const number = (n) => n.toLocaleString('vi-VN')

// Kiểm tra nhanh ở client để báo lỗi tức thì; server vẫn kiểm tra lại toàn bộ
function validate({ url, code }) {
  const errors = {}
  if (!url.trim()) errors.url = 'Vui lòng nhập URL đích'
  else if (!/^https?:\/\/\S+$/i.test(url.trim())) errors.url = 'URL phải bắt đầu bằng http:// hoặc https://'
  if (code.trim() && !/^[a-zA-Z0-9_-]{3,32}$/.test(code.trim())) {
    errors.code = 'Mã gồm 3-32 ký tự: chữ không dấu, số, gạch ngang, gạch dưới'
  }
  return errors
}

function Field({ label, error, hint, id, ...props }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={!!error} aria-describedby={`${id}-note`} {...props} />
      <small id={`${id}-note`} className={error ? 'bad' : ''}>{error || hint}</small>
    </div>
  )
}

function LinkForm({ editing, onSaved, onCancel }) {
  const [form, setForm] = useState(editing ?? EMPTY)
  const [errors, setErrors] = useState({})
  const [failure, setFailure] = useState('')
  const [needKey, setNeedKey] = useState(false)
  const [key, setKey] = useState(accessKey.get)
  const [saving, setSaving] = useState(false)

  const bind = (name) => ({
    id: name,
    value: form[name],
    error: errors[name],
    onChange: (e) => setForm({ ...form, [name]: e.target.value })
  })

  async function submit(e) {
    e.preventDefault()
    const found = validate(form)
    setErrors(found)
    setFailure('')
    if (Object.keys(found).length) return

    setSaving(true)
    if (needKey) accessKey.set(key.trim())
    const { url, title, code } = form
    try {
      const saved = editing
        ? await api('PUT', `/links/${editing.id}`, { url, title, code })
        : await api('POST', '/links', { url, title, code })
      setForm(EMPTY)
      setNeedKey(false)
      onSaved(saved, !!editing)
    } catch (err) {
      setErrors(err.errors ?? {})
      setFailure(err.message)
      if (err.status === 401) setNeedKey(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="panel">
      <h2>{editing ? `Sửa /s/${editing.code}` : 'Tạo link ngắn'}</h2>
      <Field label="URL đích" placeholder="https://…" type="url" inputMode="url" autoFocus={!!editing} {...bind('url')} />
      <div className="row">
        <Field label="Tiêu đề" hint="Tùy chọn" maxLength={120} {...bind('title')} />
        <Field label="Mã tùy chỉnh" hint={editing ? 'Để trống để giữ mã cũ' : 'Để trống để tạo ngẫu nhiên'}
          autoCapitalize="none" spellCheck={false} {...bind('code')} />
      </div>
      {needKey && (
        <Field label="Khóa truy cập" id="key" type="password" autoComplete="off" value={key}
          hint="Biến ACCESS_KEY trên máy chủ. Trình duyệt này sẽ nhớ khóa."
          onChange={(e) => setKey(e.target.value)} />
      )}
      {failure && <p className="bad" role="alert">{failure}</p>}
      <div className="actions">
        <button className="primary" disabled={saving}>
          {saving ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Rút gọn'}
        </button>
        {editing && <button type="button" onClick={onCancel}>Hủy</button>}
      </div>
    </form>
  )
}

function DailyChart({ id }) {
  const [daily, setDaily] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api('GET', `/links/${id}`).then(
      (link) => active && setDaily(link.daily),
      (err) => active && setError(err.message)
    )
    return () => { active = false }
  }, [id])

  if (error) return <p className="bad" role="alert">{error}</p>
  if (!daily) return <p className="muted">Đang tải thống kê…</p>
  const max = Math.max(1, ...daily.map((d) => d.clicks))
  return (
    <ol className="chart" aria-label="Lượt mở 7 ngày gần nhất">
      {daily.map(({ day, clicks }) => (
        <li key={day}>
          <span>{number(clicks)}</span>
          <i style={{ height: `${(clicks / max) * 64 + 2}px` }} />
          <small>{day.slice(8)}/{day.slice(5, 7)}</small>
        </li>
      ))}
    </ol>
  )
}

function LinkRow({ link, onEdit, onDelete }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(shortUrl(link.code))
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      prompt('Sao chép link này:', shortUrl(link.code))
    }
  }

  return (
    <li className="link">
      <div className="link-main">
        <a className="code" href={`/s/${link.code}`} target="_blank" rel="noreferrer">/s/{link.code}</a>
        {link.title && <strong>{link.title}</strong>}
        <span className="target" title={link.url}>{link.url}</span>
      </div>
      <button className="clicks" onClick={() => setOpen(!open)} aria-expanded={open}>
        <b>{number(link.clicks)}</b> lượt mở
      </button>
      <div className="actions">
        <button onClick={copy}>{copied ? 'Đã chép' : 'Sao chép'}</button>
        <button onClick={() => onEdit(link)}>Sửa</button>
        <button className="danger" onClick={() => onDelete(link)}>Xóa</button>
      </div>
      {open && <DailyChart key={link.clicks} id={link.id} />}
    </li>
  )
}

function DeleteDialog({ link, onClose, onDeleted }) {
  const ref = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { ref.current.showModal() }, [])

  async function confirm() {
    setBusy(true)
    try {
      await api('DELETE', `/links/${link.id}`)
      onDeleted(link)
    } catch (err) {
      if (err.status === 404) return onDeleted(link) // đã bị xóa ở nơi khác
      setError(err.status === 401 ? 'Cần khóa truy cập. Hãy tạo hoặc sửa một link để nhập khóa trước.' : err.message)
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="delete-title">
      <h2 id="delete-title">Xóa /s/{link.code}?</h2>
      <p>Link ngắn sẽ ngừng hoạt động và {number(link.clicks)} lượt mở đã đếm cũng mất. Không hoàn tác được.</p>
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="actions">
        <button className="danger solid" onClick={confirm} disabled={busy}>{busy ? 'Đang xóa…' : 'Xóa link'}</button>
        <button onClick={() => ref.current.close()}>Giữ lại</button>
      </div>
    </dialog>
  )
}

export default function App() {
  const [links, setLinks] = useState(null) // null = chưa tải được lần nào
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [message, setMessage] = useState('')
  const [version, setVersion] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setLinks(await api('GET', '/links'))
      setError('')
    } catch (err) {
      setError(err.message) // danh sách cũ (nếu có) vẫn được giữ trên màn hình
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    api('GET', '/health').then((h) => setVersion(h.version), () => {})
  }, [load])

  function saved(link, wasEdit) {
    setLinks((old) => wasEdit
      ? (old ?? []).map((l) => (l.id === link.id ? link : l))
      : [link, ...(old ?? [])])
    setEditing(null)
    setMessage(wasEdit ? `Đã lưu /s/${link.code}` : `Đã tạo ${shortUrl(link.code)}`)
  }

  function deleted(link) {
    setLinks((old) => old.filter((l) => l.id !== link.id))
    if (editing?.id === link.id) setEditing(null)
    setDeleting(null)
    setMessage(`Đã xóa /s/${link.code}`)
  }

  function edit(link) {
    setEditing(link)
    scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <main className="page">
      <header>
        <h1>LinkSnap</h1>
        <p>Rút gọn link và đếm lượt mở theo ngày.</p>
      </header>

      <LinkForm key={editing?.id ?? 'new'} editing={editing} onSaved={saved} onCancel={() => setEditing(null)} />
      <p className="status" role="status">{message}</p>

      <section aria-busy={loading}>
        <div className="heading">
          <h2>Link đã tạo{links ? ` (${links.length})` : ''}</h2>
          <button onClick={load} disabled={loading}>{loading ? 'Đang tải…' : 'Làm mới'}</button>
        </div>

        {error && (
          <div className="notice error" role="alert">
            <p>{error}{links && ' Danh sách dưới đây có thể đã cũ.'}</p>
            <button onClick={load} disabled={loading}>Thử lại</button>
          </div>
        )}
        {!links && loading && (
          <ul className="links" aria-label="Đang tải danh sách">
            {[1, 2, 3].map((i) => <li key={i} className="link skeleton" />)}
          </ul>
        )}
        {links?.length === 0 && <p className="notice">Chưa có link nào. Dán một URL vào ô phía trên để bắt đầu.</p>}
        {links?.length > 0 && (
          <ul className="links">
            {links.map((l) => <LinkRow key={l.id} link={l} onEdit={edit} onDelete={setDeleting} />)}
          </ul>
        )}
      </section>

      {version && <footer>Phiên bản {version.slice(0, 7)}</footer>}
      {deleting && <DeleteDialog link={deleting} onClose={() => setDeleting(null)} onDeleted={deleted} />}
    </main>
  )
}
