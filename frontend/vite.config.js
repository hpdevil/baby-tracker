import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      '@baby-shared': path.resolve(__dirname, '../backend/shared'),
      // Docker 构建时 shared 在 frontend/node_modules 之外，需显式解析
      dayjs: path.resolve(__dirname, 'node_modules/dayjs'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5252',
        changeOrigin: true,
      },
    },
  },
})
