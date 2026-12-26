import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const api = 'http://127.0.0.1:4001'

export default defineConfig({
  plugins: [react()],
  // Khi dev, Vite đóng vai Nginx: chuyển /api và /s về server.
  // Code client chỉ gọi đường dẫn tương đối nên dev và production giống hệt nhau.
  server: { proxy: { '/api': api, '/s/': api } }
})
