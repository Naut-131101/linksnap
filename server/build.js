// Gộp server + toàn bộ thư viện thành MỘT file dist/server.cjs.
// Nhờ vậy VPS chỉ nhận thành phẩm, không phải chạy npm install.
import { build } from 'esbuild'

await build({
  entryPoints: ['src/index.js'],
  outfile: 'dist/server.cjs',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['pg-native'],
  // Mã commit được "đóng dấu" vào bản build; /api/health trả lại giá trị này
  define: { 'process.env.APP_VERSION': JSON.stringify(process.env.APP_VERSION || 'dev') }
})
