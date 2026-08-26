import { Router } from 'express'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { TEMP_REF } from '../lib/reference.js'

const THRESHOLDS = {
  breast_milk: 3.5,
  formula: 4,
  pumped_milk: 4,
  hydrolyzed_formula: 4,
}

const router = Router()
router.use(authMiddleware)

router.get('/alerts', (req, res) => {
  const familyId = req.family.id
  const alerts = []
  const now = dayjs()

  const lastFeed = db
    .prepare(
      `SELECT * FROM feeding_records WHERE family_id = ? ORDER BY timestamp DESC LIMIT 1`
    )
    .get(familyId)

  if (lastFeed) {
    const deltaHours = now.diff(dayjs(lastFeed.timestamp), 'minute') / 60
    const threshold = THRESHOLDS[lastFeed.type] ?? 4
    if (deltaHours > threshold) {
      alerts.push({
        id: 'feeding_overdue',
        level: deltaHours > threshold + 1 ? 'alert' : 'warn',
        title: '喂奶间隔偏长',
        message: `距上次喂奶约 ${deltaHours.toFixed(1)} 小时（参考 ${threshold} 小时内），留意宝宝是否需要吃奶。`,
      })
    }
  }

  const since = now.subtract(24, 'hour').format('YYYY-MM-DD HH:mm:ss')
  const highTemp = db
    .prepare(
      `SELECT * FROM temperature_records
       WHERE family_id = ? AND timestamp >= ? AND value >= ?
       ORDER BY timestamp DESC LIMIT 1`
    )
    .get(familyId, since, TEMP_REF.fever)

  if (highTemp) {
    alerts.push({
      id: 'fever',
      level: 'alert',
      title: '体温偏高',
      message: `近 24 小时测到 ${highTemp.value}°C（≥${TEMP_REF.fever}°C 为发热参考），请结合精神状态留意。`,
    })
  }

  const day0 = now.format('YYYY-MM-DD')
  const day1 = now.subtract(1, 'day').format('YYYY-MM-DD')
  const poop2d = db
    .prepare(
      `SELECT COUNT(*) AS c FROM diaper_records
       WHERE family_id = ? AND date(timestamp) IN (?, ?)
         AND type IN ('poop', 'both')`
    )
    .get(familyId, day0, day1)

  if ((poop2d?.c || 0) === 0) {
    alerts.push({
      id: 'poop_sparse',
      level: 'warn',
      title: '近两天少有大便记录',
      message: '若确实未排便且宝宝精神不好，建议留意并咨询医生；也可能是漏记。',
    })
  }

  res.json({ alerts, generatedAt: now.toISOString() })
})

export default router
