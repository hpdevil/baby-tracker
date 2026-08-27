import { Router } from 'express'
import dayjs from 'dayjs'
import { authMiddleware } from '../middleware/auth.js'
import db from '../db/database.js'
import { BACKFILL_FALLBACK_DAYS } from '../lib/recordTimestamp.js'
import { buildDayPayload } from '../lib/dayRecords.js'
import { buildInsightsAlerts } from '../lib/alerts.js'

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

router.get('/today', (req, res) => {
  const { day } = resolveViewDay(req)
  res.json(buildDayPayload(req.family, day))
})

router.get('/home', (req, res) => {
  const { day, today } = resolveViewDay(req)
  const familyId = req.family.id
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
