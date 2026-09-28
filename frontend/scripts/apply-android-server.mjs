#!/usr/bin/env node
/**
 * 把 CAPACITOR_SERVER_URL 或 android-server.json 写入 capacitor.config.json 的 server.url
 * 用法：node scripts/apply-android-server.mjs
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const configPath = resolve(root, 'capacitor.config.json')

function resolveServerUrl() {
  const fromEnv = (process.env.CAPACITOR_SERVER_URL || '').trim()
  if (fromEnv) return fromEnv
  const cfgPath = resolve(root, 'android-server.json')
  if (existsSync(cfgPath)) {
    try {
      const j = JSON.parse(readFileSync(cfgPath, 'utf8'))
      if (j?.url && String(j.url).trim()) return String(j.url).trim()
    } catch {
      /* ignore */
    }
  }
  return ''
}

const url = resolveServerUrl()
const config = JSON.parse(readFileSync(configPath, 'utf8'))

if (!url || url.includes('REPLACE') || url.includes('你的ECS')) {
  delete config.server?.url
  config.server = { ...(config.server || {}), cleartext: true }
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`)
  console.warn('[android-server] 未配置有效 URL，APK 将使用本地 dist')
  process.exit(0)
}

config.server = {
  url,
  cleartext: url.startsWith('http://'),
}
writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`)
console.log(`[android-server] WebView → ${url}`)
