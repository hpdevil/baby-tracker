import { Router } from 'express'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { estimateSleepMinutes } from '../services/sleepEstimate.js'

const router = Router()
router.use(authMiddleware)

router.get('/today', (req, res) => {
  const today = dayjs().format('YYYY-MM-DD')
  const familyId = req.family.id

  const feedings = db
    .prepare(
      `SELECT id, timestamp, type, amount, duration, remark, 'feeding' as record_type
       FROM feeding_records WHERE family_id = ? AND date(timestamp) = ?`
    )
    .all(familyId, today)

  const diapers = db
    .prepare(
      `SELECT id, timestamp, type, color, texture, remark, 'diaper' as record_type
       FROM diaper_records WHERE family_id = ? AND date(timestamp) = ?`
    )
    .all(familyId, today)

  const sleeps = db
    .prepare(
      `SELECT id, start_time as timestamp, duration, position, 'sleep' as record_type
       FROM sleep_records WHERE family_id = ? AND date(start_time) = ?`
    )
    .all(familyId, today)

  const temperatures = db
    .prepare(
      `SELECT id, timestamp, value, method, remark, 'temperature' as record_type
       FROM temperature_records WHERE family_id = ? AND date(timestamp) = ?`
    )
    .all(familyId, today)

  const pumpings = db
    .prepare(
      `SELECT id, timestamp, amount_left, amount_right, amount_total, duration, remark, 'pumping' as record_type
       FROM pumping_records WHERE family_id = ? AND date(timestamp) = ?`
    )
    .all(familyId, today)

  const medicines = db
    .prepare(
      `SELECT id, timestamp, name, category, dose, remark, 'medicine' as record_type
       FROM medicine_records WHERE family_id = ? AND date(timestamp) = ?`
    )
    .all(familyId, today)

  const awakes = db
    .prepare(
      `SELECT id, timestamp, remark, 'awake' as record_type
       FROM awake_records WHERE family_id = ? AND date(timestamp) = ?`
    )
    .all(familyId, today)

  const timeline = [
    ...feedings,
    ...diapers,
    ...sleeps,
    ...temperatures,
    ...pumpings,
    ...medicines,
    ...awakes,
  ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))

  const feedingTotalMl = feedings.reduce((s, r) => s + (r.amount || 0), 0)
  const pumpingTotalMl = pumpings.reduce((s, r) => s + (r.amount_total || 0), 0)
  const poopCount = diapers.filter((d) => d.type === 'poop' || d.type === 'both').length
  const sleepMinutes = sleeps.reduce((s, r) => s + (r.duration || 0), 0)
  const est = estimateSleepMinutes(familyId, today)
  const lastTemp = temperatures.length
    ? [...temperatures].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))[0]
    : null

  res.json({
    timeline,
    overview: {
      feedingTotalMl,
      pumpingTotalMl,
      poopCount,
      sleepMinutes,
      estimatedSleepMinutes: est.estimatedMinutes,
      awakeMinutes: est.awakeMinutes,
      feedingCount: feedings.length,
      lastTemp: lastTemp?.value ?? null,
      tempCount: temperatures.length,
      medicineCount: medicines.length,
      awakeCount: awakes.length,
    },
  })
})

export default router
