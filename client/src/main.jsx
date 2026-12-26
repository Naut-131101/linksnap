import { Component, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './styles.css'

// Lưới an toàn cuối: component nào lỗi cũng hiện thông báo thay vì trắng trang
class ErrorBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="page">
        <div className="notice error" role="alert">
          <p>Trang gặp lỗi ngoài dự kiến.</p>
          <button onClick={() => location.reload()}>Tải lại trang</button>
        </div>
      </main>
    )
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
)
