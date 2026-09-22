import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function emitVersionPlugin() {
  return {
    name: 'emit-version-json',
    apply: 'build',
    generateBundle() {
      const buildId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      let whatsNew = {}
      try {
        const raw = fs.readFileSync(path.join(__dirname, 'whats-new.json'), 'utf8')
        whatsNew = JSON.parse(raw)
      } catch {
        /* optional */
      }
      const payload = {
        buildId,
        version: whatsNew.version || '',
        title: whatsNew.title || '更新说明',
        items: Array.isArray(whatsNew.items) ? whatsNew.items : [],
      }
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: `${JSON.stringify(payload)}\n`,
      })
    },
  }
}

export default defineConfig({
  plugins: [vue(), tailwindcss(), emitVersionPlugin()],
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
