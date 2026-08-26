import 'dotenv/config'

// 中国用户场景：未显式设置时默认上海时区，避免 Docker UTC 导致「今日」错日
if (!process.env.TZ) process.env.TZ = 'Asia/Shanghai'

const nodeMajor = parseInt(process.versions.node.split('.')[0], 10)
if (nodeMajor < 22) {
  console.error(`\n❌ 需要 Node.js >= 22，当前版本: ${process.version}`)
  console.error('   请运行: nvm use 22\n')
  process.exit(1)
}

import express from 'express'
import cors from 'cors'
import cron from 'node-cron'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import authRoutes from './routes/auth.js'
import feedingRoutes from './routes/feeding.js'
import diaperRoutes from './routes/diaper.js'
import sleepRoutes from './routes/sleep.js'
import statsRoutes from './routes/stats.js'
import { buildWeeklySummary } from './routes/stats.js'
import recordsRoutes from './routes/records.js'
import temperatureRoutes from './routes/temperature.js'
import pumpingRoutes from './routes/pumping.js'
import medicineRoutes, { checkMedicinePlanReminders } from './routes/medicine.js'
import settingsRoutes from './routes/settings.js'
import quickRoutes from './routes/quick.js'
import familyRoutes from './routes/family.js'
import adminRoutes from './routes/admin.js'
import awakeRoutes from './routes/awake.js'
import insightsRoutes from './routes/insights.js'
import photosRoutes from './routes/photos.js'
import spitRoutes from './routes/spit.js'
import dietRoutes from './routes/diet.js'
import { checkAllFamiliesReminders } from './services/feedingReminder.js'
import { sendNotification } from './services/notification.js'
import { requestLogger, logRequestStart } from './middleware/logger.js'
import db from './db/database.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const publicDir = path.join(__dirname, 'public')
const hasFrontend = fs.existsSync(path.join(publicDir, 'index.html'))

const app = express()
const PORT = process.env.PORT || 5252

app.use(cors({
  origin: true,
  allowedHeaders: ['Content-Type', 'x-family-code', 'x-member-id', 'x-member-role', 'x-admin-token'],
}))
app.use(express.json({ limit: '4mb' }))
app.use(requestLogger)
app.use((req, _res, next) => {
  logRequestStart(req)
  next()
})

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() })
})

app.use('/api/auth', authRoutes)
app.use('/api/feeding', feedingRoutes)
app.use('/api/diaper', diaperRoutes)
app.use('/api/sleep', sleepRoutes)
app.use('/api/temperature', temperatureRoutes)
app.use('/api/pumping', pumpingRoutes)
app.use('/api/medicine', medicineRoutes)
app.use('/api/awake', awakeRoutes)
app.use('/api/insights', insightsRoutes)
app.use('/api/photos', photosRoutes)
app.use('/api/spit', spitRoutes)
app.use('/api/diet', dietRoutes)
app.use('/api/settings', settingsRoutes)
app.use('/api/quick', quickRoutes)
app.use('/api/family', familyRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api/stats', statsRoutes)
app.use('/api/records', recordsRoutes)

if (hasFrontend) {
  // hashed assets 可长期缓存；HTML 入口禁止缓存，避免部署后仍跑旧前端
  app.use(
    express.static(publicDir, {
      maxAge: '7d',
      index: false,
      setHeaders(res, filePath) {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate')
        }
      },
    })
  )
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate')
    res.sendFile(path.join(publicDir, 'index.html'))
  })
} else {
  app.get('/', (_req, res) => {
    res.type('html').send(`<!DOCTYPE html>
<html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>宝宝记录 API</title>
<style>body{font-family:-apple-system,sans-serif;max-width:420px;margin:4rem auto;padding:0 1.5rem;color:#3d2e22;line-height:1.6}
h1{font-size:1.25rem}code{background:#f5f0ea;padding:.15em .4em;border-radius:4px;font-size:.9em}
a{color:#1f6b5c}</style></head><body>
<h1>🍼 API 已启动</h1>
<p>本地开发时，<strong>请打开前端页面</strong>：</p>
<p><a href="http://localhost:5173">http://localhost:5173</a></p>
<p>另开终端运行：</p>
<pre><code>cd frontend && npm run dev</code></pre>
<p>接口健康检查：<a href="/api/health">/api/health</a></p>
<p style="font-size:.85em;color:#6b6560">Docker 部署会自动打包前端，届时直接访问本端口即可。</p>
</body></html>`)
  })
  app.use((req, res) => {
    if (!req.originalUrl.startsWith('/api')) {
      console.warn(`[404] ${req.method} ${req.originalUrl}（无前端构建，请用 :5173）`)
    } else {
      console.warn(`[404] ${req.method} ${req.originalUrl}`)
    }
    res.status(404).json({ error: `接口不存在: ${req.method} ${req.originalUrl}` })
  })
}

app.use((err, req, res, _next) => {
  console.error(`[ERR] ${req.method} ${req.originalUrl}`, err)
  res.status(500).json({ error: '服务器内部错误' })
})

function formatMinutes(min) {
  if (min == null) return '—'
  const h = Math.floor(min / 60)
  const m = min % 60
  return h ? `${h}小时${m ? m + '分' : ''}` : `${m}分钟`
}

async function pushWeeklySummaries() {
  const families = db
    .prepare('SELECT * FROM family WHERE weekly_summary_push = 1')
    .all()
  const today = new Date().toISOString().slice(0, 10)

  for (const family of families) {
    const already = db
      .prepare(
        `SELECT id FROM notification_log
         WHERE family_id = ? AND type = ? AND sent_date = ?`
      )
      .get(family.id, 'weekly_summary', today)
    if (already) continue

    const summary = buildWeeklySummary(family.id, family.birth_date)
    const body = [
      `${summary.from} ~ ${summary.to}`,
      `喂奶 ${summary.feeding.count} 次 / ${summary.feeding.totalMl}ml`,
      `泵奶 ${summary.pumping.totalMl}ml`,
      `小便 ${summary.diaper.pee} · 大便 ${summary.diaper.poop}`,
      `估算睡眠日均 ${formatMinutes(summary.sleep.avgEstimatedMinutes)}`,
      `体温最高 ${summary.temperature.max ?? '—'}°C · 发热次 ${summary.temperature.feverCount}`,
      `用药 ${summary.medicine.count} 次`,
    ].join('\n')

    db.prepare(
      `INSERT OR IGNORE INTO notification_log (family_id, type, threshold_hours, sent_date)
       VALUES (?, ?, ?, ?)`
    ).run(family.id, 'weekly_summary', 0, today)

    await sendNotification(`${family.baby_name} — 本周小结`, body)
  }
}

// 每 5 分钟检查一次喂奶超时提醒
cron.schedule('*/5 * * * *', () => {
  console.log('[Cron] 检查喂奶提醒...')
  checkAllFamiliesReminders()
})

// 每 20 分钟用药计划提醒
cron.schedule('*/20 * * * *', () => {
  console.log('[Cron] 检查用药计划提醒...')
  checkMedicinePlanReminders()
})

// 每周一 10:00 推送周报（可选）
cron.schedule('0 10 * * 1', () => {
  console.log('[Cron] 推送本周小结...')
  pushWeeklySummaries().catch(console.error)
})

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🍼 Baby Tracker running on http://0.0.0.0:${PORT}`)
  if (hasFrontend) {
    console.log('   前端: 已挂载 public/ — 浏览器直接访问本端口')
  } else {
    console.log('   前端: 未构建 — 本地请另开终端 cd frontend && npm run dev')
    console.log('         然后浏览器打开 http://localhost:5173')
  }
  console.log('   API: /api/auth /api/family /api/admin /api/feeding /api/diaper /api/sleep /api/temperature /api/pumping /api/medicine /api/awake /api/insights /api/settings /api/quick /api/stats /api/records')
})
