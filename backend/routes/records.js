import { Router } from 'express'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import {
  estimateSleepMinutes,
  buildSleepOverviewFields,
} from '../services/sleepEstimate.js'
import { feedingVolumeMl, estimateBreastMl } from '../lib/breastMilkEstimate.js'
import { BACKFILL_FALLBACK_DAYS } from '../lib/recordTimestamp.js'

const router = Router()
router.use(authMiddleware)

/** Resolve view day: optional ?date=YYYY-MM-DD, clamped to birth/90d .. today */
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
  return { day, today, isToday: day === today }
}

router.get('/today', (req, res) => {
  const { day, today, isToday } = resolveViewDay(req)
  const familyId = req.family.id
  const ageDays = Math.max(0, dayjs(day).diff(dayjs(req.family.birth_date), 'day'))

  const feedings = db
    .prepare(
      `SELECT id, timestamp, type, amount, duration, remark, 'feeding' as record_type
       FROM feeding_records WHERE family_id = ? AND date(timestamp) = ?`
    )
    .all(familyId, day)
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
    .all(familyId, day)

  const sleeps = db
    .prepare(
      `SELECT id, start_time as timestamp, duration, position, 'sleep' as record_type
       FROM sleep_records WHERE family_id = ? AND date(start_time) = ?`
    )
    .all(familyId, day)

  const temperatures = db
    .prepare(
      `SELECT id, timestamp, value, method, remark, 'temperature' as record_type
       FROM temperature_records WHERE family_id = ? AND date(timestamp) = ?`
    )
    .all(familyId, day)

  const pumpings = db
    .prepare(
      `SELECT id, timestamp, amount_left, amount_right, amount_total, duration, remark, 'pumping' as record_type
       FROM pumping_records WHERE family_id = ? AND date(timestamp) = ?`
    )
    .all(familyId, day)

  const medicines = db
    .prepare(
      `SELECT id, timestamp, name, category, dose, remark, 'medicine' as record_type
       FROM medicine_records WHERE family_id = ? AND date(timestamp) = ?`
    )
    .all(familyId, day)

  const awakes = db
    .prepare(
      `SELECT id, timestamp, remark, 'awake' as record_type
       FROM awake_records WHERE family_id = ? AND date(timestamp) = ?`
    )
    .all(familyId, day)

  const spits = db
    .prepare(
      `SELECT id, timestamp, amount, overflow, projectile, nose, calm_after, material_normal, remark,
              'spit' as record_type
       FROM spit_records WHERE family_id = ? AND date(timestamp) = ?`
    )
    .all(familyId, day)
    .map((r) => ({
      ...r,
      overflow: !!r.overflow,
      projectile: !!r.projectile,
      nose: !!r.nose,
      calm_after: !!r.calm_after,
      material_normal: !!r.material_normal,
    }))

  const timeline = [
    ...feedings,
    ...diapers,
    ...sleeps,
    ...temperatures,
    ...pumpings,
    ...medicines,
    ...awakes,
    ...spits,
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
  // 「此刻」用截止目前的 so-far；过去日用当天结束
  const asOf = isToday ? dayjs() : dayjs(`${day} 23:59:59`)
  const est = estimateSleepMinutes(familyId, day, { asOf })
  const sleepCompare = buildSleepOverviewFields(est, ageDays)
  const lastTemp = temperatures.length
    ? [...temperatures].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))[0]
    : null

  const spitTotalMl = spits.reduce((s, r) => s + (Number(r.amount) || 0), 0)
  const spitCount = spits.length
  const lastSpit = spits.length
    ? [...spits].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))[0]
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
    date: day,
    isToday,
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
      spitCount,
      spitTotalMl,
      lastSpitAt: lastSpit?.timestamp ?? null,
      lastSpitAmount: lastSpit?.amount ?? null,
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
