import { Router } from 'express'
import dayjs from 'dayjs'
import { authMiddleware } from '../middleware/auth.js'
import db from '../db/database.js'
import { BACKFILL_FALLBACK_DAYS } from '../lib/recordTimestamp.js'
import { buildDayPayload } from '../lib/dayRecords.js'
import { buildInsightsAlerts } from '../lib/alerts.js'
import { RECORD_TABLES } from '../lib/familyData.js'
import { getFamilyDataRevision } from '../lib/familyRevision.js'

const router = Router()
router.use(authMiddleware)

function resolveViewDay(req) {
  const today = dayjs().format('YYYY-MM-DD')
  const raw = typeof req.query.date === 'string' ? req.query.date.trim() : ''
  let day = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : today

  let minDay = dayjs().subtract(BACKFILL_FALLBACK_DAYS, 'day').format('YYYY-MM-DD')
  if (req.family.birth_date) {
    const birth = dayjs(req.family.birth_date).format('YYYY-MM-DD')
    if (birth > minDay) minDay = birth
  }
  if (day < minDay) day = minDay
  if (day > today) day = today
  return { day, today }
}

/** 家庭数据修订戳：有新写入或睡眠状态变化时改变 */
function familyHomeRevision(familyId) {
  let max = ''
  for (const [key, table] of Object.entries(RECORD_TABLES)) {
    const col = key === 'vaccine' ? 'updated_at' : 'created_at'
    try {
      const row = db.prepare(`SELECT MAX(${col}) AS m FROM ${table} WHERE family_id = ?`).get(familyId)
      if (row?.m && row.m > max) max = row.m
    } catch {
      /* ignore */
    }
  }
  for (const table of ['photos', 'photo_day_likes', 'photo_day_comments', 'medicine_plans']) {
    try {
      const row = db.prepare(`SELECT MAX(created_at) AS m FROM ${table} WHERE family_id = ?`).get(familyId)
      if (row?.m && row.m > max) max = row.m
    } catch {
      /* ignore */
    }
  }
  try {
    const sleep = db
      .prepare(
        `SELECT MAX(COALESCE(end_time, start_time, created_at)) AS m FROM sleep_records WHERE family_id = ?`
      )
      .get(familyId)
    if (sleep?.m && sleep.m > max) max = sleep.m
  } catch {
    /* ignore */
  }
  const active = db
    .prepare(
      `SELECT id FROM sleep_records WHERE family_id = ? AND end_time IS NULL ORDER BY start_time DESC LIMIT 1`
    )
    .get(familyId)
  const dataRev = getFamilyDataRevision(familyId)
  return `${max || '0'}|${active ? 'S' : 'A'}|r${dataRev}`
}

router.get('/today', (req, res) => {
  const { day } = resolveViewDay(req)
  res.json(buildDayPayload(req.family, day))
})

router.get('/home', (req, res) => {
  const { day, today } = resolveViewDay(req)
  const familyId = req.family.id
  // 分钟桶：提醒类文案随时间变化，无新写入时最多每分钟失效一次 ETag
  const minuteBucket = Math.floor(Date.now() / 60000)
  const revision = familyHomeRevision(familyId)
  const etag = `W/"h-${familyId}-${day}-${revision}-${minuteBucket}"`

  if (req.headers['if-none-match'] === etag) {
    res.status(304).end()
    return
  }

  const viewDay = buildDayPayload(req.family, day)
  const todayDay = day === today ? viewDay : buildDayPayload(req.family, today)

  const activeSleep = db
    .prepare(
      `SELECT * FROM sleep_records
       WHERE family_id = ? AND end_time IS NULL
       ORDER BY start_time DESC LIMIT 1`
    )
    .get(familyId)

  const lastRow = db
    .prepare(
      `SELECT * FROM feeding_records
       WHERE family_id = ? ORDER BY timestamp DESC LIMIT 1`
    )
    .get(familyId)

  const lastFeeding = lastRow
    ? {
        id: lastRow.id,
        timestamp: lastRow.timestamp,
        type: lastRow.type,
        amount: lastRow.amount,
        duration: lastRow.duration,
        remark: lastRow.remark,
      }
    : null

  res.setHeader('ETag', etag)
  res.setHeader('Cache-Control', 'private, no-cache')
  res.json({
    viewDate: day,
    timeline: viewDay.timeline,
    overview: todayDay.overview,
    activeSleep: activeSleep || null,
    lastFeeding,
    alerts: buildInsightsAlerts(familyId),
  })
})

export default router
