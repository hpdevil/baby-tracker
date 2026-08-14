import { Router } from 'express'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import {
  estimateSleepMinutes,
  buildSleepOverviewFields,
} from '../services/sleepEstimate.js'
import { feedingVolumeMl, estimateBreastMl } from '../lib/breastMilkEstimate.js'

const router = Router()
router.use(authMiddleware)

router.get('/today', (req, res) => {
  const today = dayjs().format('YYYY-MM-DD')
  const familyId = req.family.id
  const ageDays = Math.max(0, dayjs().diff(dayjs(req.family.birth_date), 'day'))

  const feedings = db
    .prepare(
      `SELECT id, timestamp, type, amount, duration, remark, 'feeding' as record_type
       FROM feeding_records WHERE family_id = ? AND date(timestamp) = ?`
    )
    .all(familyId, today)
    .map((r) => {
      const vol = feedingVolumeMl(r, ageDays)
      const estimatedMl =
        r.type === 'breast_milk' && !(r.amount > 0) && r.duration
          ? estimateBreastMl(r.duration, ageDays)
          : null
      return { ...r, estimatedMl, volumeMl: vol.ml, volumeEstimated: vol.estimated }
    })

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

  let feedingMeasuredMl = 0
  let feedingEstimatedMl = 0
  for (const r of feedings) {
    const vol = feedingVolumeMl(r, ageDays)
    if (vol.estimated) feedingEstimatedMl += vol.ml
    else feedingMeasuredMl += vol.ml
  }
  const feedingTotalMl = feedingMeasuredMl + feedingEstimatedMl

  const pumpingTotalMl = pumpings.reduce((s, r) => s + (r.amount_total || 0), 0)
  const poopCount = diapers.filter((d) => d.type === 'poop' || d.type === 'both').length
  const sleepMinutes = sleeps.reduce((s, r) => s + (r.duration || 0), 0)
  // 「此刻」用截止目前的 so-far；full-day 仍保留在 est.estimatedMinutesFullDay
  const est = estimateSleepMinutes(familyId, today, { asOf: dayjs() })
  const sleepCompare = buildSleepOverviewFields(est, ageDays)
  const lastTemp = temperatures.length
    ? [...temperatures].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))[0]
    : null

  const lastFeeding = db
    .prepare(
      `SELECT timestamp FROM feeding_records
       WHERE family_id = ? ORDER BY timestamp DESC LIMIT 1`
    )
    .get(familyId)
  const lastDiaper = db
    .prepare(
      `SELECT timestamp FROM diaper_records
       WHERE family_id = ? ORDER BY timestamp DESC LIMIT 1`
    )
    .get(familyId)
  const lastAwake = db
    .prepare(
      `SELECT timestamp FROM awake_records
       WHERE family_id = ? ORDER BY timestamp DESC LIMIT 1`
    )
    .get(familyId)
  const latestGrowth = db
    .prepare(
      `SELECT weight, height, record_date FROM growth_records
       WHERE family_id = ? ORDER BY record_date DESC LIMIT 1`
    )
    .get(familyId)

  res.json({
    timeline,
    overview: {
      feedingTotalMl,
      feedingMeasuredMl,
      feedingEstimatedMl,
      pumpingTotalMl,
      poopCount,
      sleepMinutes,
      /** @deprecated prefer sleepSoFarMinutes for「此刻」; kept as so-far alias */
      estimatedSleepMinutes: est.estimatedSleepMinutesSoFar,
      estimatedSleepMinutesFullDay: est.estimatedMinutesFullDay,
      awakeMinutes: est.awakeMinutesSoFar,
      awakeMinutesFullDay: est.awakeMinutesFullDay,
      ...sleepCompare,
      feedingCount: feedings.length,
      lastTemp: lastTemp?.value ?? null,
      tempCount: temperatures.length,
      medicineCount: medicines.length,
      awakeCount: awakes.length,
      lastFeedingAt: lastFeeding?.timestamp ?? null,
      lastDiaperAt: lastDiaper?.timestamp ?? null,
      lastAwakeAt: lastAwake?.timestamp ?? null,
      latestWeight: latestGrowth?.weight ?? null,
      latestHeight: latestGrowth?.height ?? null,
      latestGrowthDate: latestGrowth?.record_date ?? null,
    },
  })
})

export default router
